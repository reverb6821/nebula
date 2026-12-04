//! Lettura dei contatori di sistema per le statistiche in tempo reale.
//!
//! Prima il frontend lanciava ogni secondo `sh -c "cat /proc/stat; ..."`:
//! una shell e quattro processi `cat` per campione. Qui gli stessi file
//! vengono letti direttamente, senza avviare processi. Il frontend riceve
//! il testo grezzo e lo interpreta come prima.
//!
//! L'elenco dei file e' fisso: il comando non accetta percorsi dal webview.

use serde::Serialize;

const RAPL_ENERGY: &str = "/sys/class/powercap/intel-rapl:0/energy_uj";

/// Contenuto grezzo dei file letti. Un file assente (es. su Windows, o
/// RAPL su CPU non Intel) e' una stringa vuota.
#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SystemStatsRaw {
    stat: String,
    meminfo: String,
    net_dev: String,
    diskstats: String,
    loadavg: String,
    uptime: String,
    rapl_energy_uj: String,
}

fn read(path: &str) -> String {
    std::fs::read_to_string(path).unwrap_or_default()
}

/// Legge i contatori di sistema. `async` perche' i comandi sincroni di
/// Tauri girano sul thread principale; le letture di /proc e /sys sono
/// in memoria e non bloccano in modo apprezzabile il runtime.
#[tauri::command]
pub async fn read_system_stats() -> SystemStatsRaw {
    SystemStatsRaw {
        stat: read("/proc/stat"),
        meminfo: read("/proc/meminfo"),
        net_dev: read("/proc/net/dev"),
        diskstats: read("/proc/diskstats"),
        loadavg: read("/proc/loadavg"),
        uptime: read("/proc/uptime"),
        rapl_energy_uj: read(RAPL_ENERGY),
    }
}

/// Una temperatura di un chip hwmon, in gradi Celsius.
#[derive(Serialize, Debug, PartialEq)]
pub struct HwmonTemp {
    label: String,
    celsius: f64,
}

/// Un chip di `/sys/class/hwmon` (coretemp, k10temp, amdgpu, nvme, ...).
#[derive(Serialize, Debug, PartialEq)]
pub struct HwmonChip {
    name: String,
    temps: Vec<HwmonTemp>,
}

const HWMON_DIR: &str = "/sys/class/hwmon";

/// Numero finale di un nome come `hwmon3` o `temp12_input`, per ordinare
/// i chip e i sensori come li elenca `sensors`.
fn trailing_index(name: &str) -> u32 {
    let digits: String = name
        .chars()
        .rev()
        .take_while(char::is_ascii_digit)
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
        .collect();
    digits.parse().unwrap_or(0)
}

/// `tempN_input` -> `Some(N)`.
fn temp_input_index(file: &str) -> Option<u32> {
    let n = file.strip_prefix("temp")?.strip_suffix("_input")?;
    if n.is_empty() || !n.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    n.parse().ok()
}

fn read_hwmon_chip(dir: &std::path::Path) -> Option<HwmonChip> {
    let name = read(&dir.join("name").to_string_lossy()).trim().to_string();
    if name.is_empty() {
        return None;
    }
    let mut indices: Vec<u32> = std::fs::read_dir(dir)
        .ok()?
        .filter_map(|e| e.ok())
        .filter_map(|e| temp_input_index(&e.file_name().to_string_lossy()))
        .collect();
    indices.sort_unstable();

    let temps = indices
        .into_iter()
        .filter_map(|n| {
            let raw = read(&dir.join(format!("temp{n}_input")).to_string_lossy());
            let millideg: i64 = raw.trim().parse().ok()?;
            let label = read(&dir.join(format!("temp{n}_label")).to_string_lossy());
            let label = match label.trim() {
                "" => format!("temp{n}"),
                l => l.to_string(),
            };
            Some(HwmonTemp {
                label,
                celsius: millideg as f64 / 1000.0,
            })
        })
        .collect();
    Some(HwmonChip { name, temps })
}

fn read_hwmon_in(root: &str) -> Vec<HwmonChip> {
    let Ok(entries) = std::fs::read_dir(root) else {
        return Vec::new();
    };
    let mut dirs: Vec<_> = entries.filter_map(|e| e.ok()).map(|e| e.path()).collect();
    dirs.sort_by_key(|p| trailing_index(&p.file_name().unwrap_or_default().to_string_lossy()));
    dirs.iter().filter_map(|d| read_hwmon_chip(d)).collect()
}

/// Temperature dei chip hwmon, lette dagli stessi file che usa `sensors`
/// (lm-sensors), senza avviare un processo a ogni campione. Il percorso e'
/// fisso: il comando non accetta argomenti dal webview. Su sistemi senza
/// hwmon (Windows, container) l'elenco e' vuoto.
#[tauri::command]
pub async fn read_hwmon_temps() -> Vec<HwmonChip> {
    // Alcuni driver (amdgpu, nvme) rispondono in qualche millisecondo:
    // fuori dal runtime async.
    tauri::async_runtime::spawn_blocking(|| read_hwmon_in(HWMON_DIR))
        .await
        .unwrap_or_default()
}

/// Spazio di un filesystem montato, come le colonne di
/// `df -B1 --output=source,target,fstype,size,avail,used`.
#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MountUsage {
    source: String,
    target: String,
    fs_type: String,
    total_bytes: u64,
    avail_bytes: u64,
    used_bytes: u64,
    /// `st_dev` del punto di montaggio: lo stesso filesystem montato piu'
    /// volte (bind mount) ha lo stesso valore, come fa `df` per deduplicare.
    dev: u64,
}

/// In /proc/self/mounts spazi, tab, a capo e backslash nei percorsi sono
/// scritti in ottale (`\040`, ...).
fn unescape_mount_field(field: &str) -> String {
    let bytes = field.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'\\'
            && i + 3 < bytes.len()
            && bytes[i + 1..=i + 3]
                .iter()
                .all(|b| (b'0'..=b'7').contains(b))
        {
            let digit = |b: u8| u32::from(b - b'0');
            let code = digit(bytes[i + 1]) * 64 + digit(bytes[i + 2]) * 8 + digit(bytes[i + 3]);
            // Il kernel scrive solo byte (\000-\377).
            out.push(u8::try_from(code).unwrap_or(b'?'));
            i += 4;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Righe di /proc/self/mounts -> (source, target, fstype).
fn parse_mounts(raw: &str) -> Vec<(String, String, String)> {
    raw.lines()
        .filter_map(|line| {
            let mut cols = line.split(' ');
            let source = unescape_mount_field(cols.next()?);
            let target = unescape_mount_field(cols.next()?);
            let fs_type = cols.next()?.to_string();
            Some((source, target, fs_type))
        })
        .collect()
}

#[cfg(unix)]
fn mount_usage(source: String, target: String, fs_type: String) -> Option<MountUsage> {
    use std::ffi::CString;
    use std::os::unix::fs::MetadataExt;

    let path = CString::new(target.as_bytes()).ok()?;
    // SAFETY: `path` e' una stringa C valida terminata da NUL e `stat`
    // e' una struttura inizializzata a zero che statvfs riempie.
    let mut stat: libc::statvfs = unsafe { std::mem::zeroed() };
    if unsafe { libc::statvfs(path.as_ptr(), &mut stat) } != 0 {
        return None;
    }
    let frsize = stat.f_frsize as u64;
    let total = stat.f_blocks as u64 * frsize;
    let free = stat.f_bfree as u64 * frsize;
    let avail = stat.f_bavail as u64 * frsize;
    let dev = std::fs::metadata(&target).map(|m| m.dev()).unwrap_or(0);
    Some(MountUsage {
        source,
        target,
        fs_type,
        total_bytes: total,
        avail_bytes: avail,
        used_bytes: total.saturating_sub(free),
        dev,
    })
}

#[cfg(unix)]
fn read_filesystems_blocking() -> Result<Vec<MountUsage>, String> {
    let raw = std::fs::read_to_string("/proc/self/mounts").map_err(|e| e.to_string())?;
    Ok(parse_mounts(&raw)
        .into_iter()
        .filter_map(|(source, target, fs_type)| mount_usage(source, target, fs_type))
        .collect())
}

#[cfg(not(unix))]
fn read_filesystems_blocking() -> Result<Vec<MountUsage>, String> {
    Err("file systems are only read on Linux".into())
}

/// Filesystem montati con spazio totale/libero/usato, al posto di `df`:
/// /proc/self/mounts + statvfs, senza avviare processi. I filtri (tmpfs,
/// AppImage, ...) restano nel frontend.
#[tauri::command]
pub async fn read_filesystems() -> Result<Vec<MountUsage>, String> {
    // statvfs su un mount di rete non raggiungibile puo' bloccarsi (come df):
    // su un thread dedicato non ferma il runtime.
    tauri::async_runtime::spawn_blocking(read_filesystems_blocking)
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(all(test, target_os = "linux"))]
mod tests {
    use super::*;

    #[test]
    fn reads_proc_counters() {
        let stats = tauri::async_runtime::block_on(read_system_stats());
        assert!(stats.stat.starts_with("cpu "));
        assert!(stats.meminfo.contains("MemTotal:"));
        assert!(stats.net_dev.contains("lo:"));
        assert!(!stats.loadavg.is_empty());
        assert!(!stats.uptime.is_empty());
    }

    #[test]
    fn missing_file_is_empty() {
        assert_eq!(read("/proc/nebula-dock-missing"), "");
    }
    #[test]
    fn parses_hwmon_tree() {
        let root = std::env::temp_dir().join(format!("nebula-hwmon-{}", std::process::id()));
        let chip = root.join("hwmon10");
        let other = root.join("hwmon2");
        std::fs::create_dir_all(&chip).unwrap();
        std::fs::create_dir_all(&other).unwrap();
        std::fs::write(chip.join("name"), "coretemp\n").unwrap();
        std::fs::write(chip.join("temp1_input"), "58000\n").unwrap();
        std::fs::write(chip.join("temp1_label"), "Package id 0\n").unwrap();
        std::fs::write(chip.join("temp2_input"), "61500\n").unwrap();
        std::fs::write(chip.join("temp2_crit"), "100000\n").unwrap();
        std::fs::write(other.join("name"), "amdgpu\n").unwrap();
        std::fs::write(other.join("temp1_input"), "bad\n").unwrap();

        let chips = read_hwmon_in(&root.to_string_lossy());
        std::fs::remove_dir_all(&root).unwrap();

        assert_eq!(
            chips,
            vec![
                HwmonChip {
                    name: "amdgpu".into(),
                    temps: vec![]
                },
                HwmonChip {
                    name: "coretemp".into(),
                    temps: vec![
                        HwmonTemp {
                            label: "Package id 0".into(),
                            celsius: 58.0
                        },
                        HwmonTemp {
                            label: "temp2".into(),
                            celsius: 61.5
                        },
                    ],
                },
            ]
        );
    }

    #[test]
    fn missing_hwmon_is_empty() {
        assert!(read_hwmon_in("/proc/nebula-dock-missing").is_empty());
    }

    #[test]
    fn parses_escaped_mount_lines() {
        let raw = "/dev/sda1 / ext4 rw 0 0\n/dev/sdb1 /mnt/my\\040disk vfat rw 0 0\nbad\n";
        assert_eq!(
            parse_mounts(raw),
            vec![
                ("/dev/sda1".into(), "/".into(), "ext4".into()),
                ("/dev/sdb1".into(), "/mnt/my disk".into(), "vfat".into()),
            ]
        );
    }

    #[test]
    fn reads_root_filesystem() {
        let mounts = tauri::async_runtime::block_on(read_filesystems()).unwrap();
        let root = mounts.iter().find(|m| m.target == "/").expect("root mount");
        assert!(root.total_bytes > 0);
        assert!(root.used_bytes <= root.total_bytes);
    }
}
