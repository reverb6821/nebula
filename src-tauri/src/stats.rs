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
}
