//! Esecuzione di comandi di sistema per il frontend.
//!
//! Sostituisce `os.execCommand`, `os.spawnProcess` e
//! `os.updateSpawnedProcess` di Neutralino con lo stesso contratto: il
//! frontend passa una stringa shell completa (pipe, cicli, `pkexec`, ...)
//! che viene eseguita dalla shell di sistema (`sh -c` su Linux/macOS,
//! `cmd /S /C` su Windows).
//!
//! `run_program` invece esegue un programma con argomenti separati, senza
//! shell: i caratteri speciali (`;`, `|`, `$(...)`, ...) negli argomenti
//! restano testo. Da preferire ogni volta che un argomento viene da dati
//! esterni (nomi di container, immagini, input utente).
//!
//! Attenzione: `run_cmd` e `spawn_stream` eseguono qualsiasi stringa
//! ricevuta dal webview, come faceva `os.execCommand` nella
//! `nativeAllowList` di Neutralino. Non interpolare mai dati esterni nella
//! stringa: usare `run_program`.

use std::collections::HashMap;
use std::process::Stdio;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU32, Ordering};

use serde::Serialize;
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, State};
use tokio::io::{AsyncRead, AsyncReadExt};
use tokio::process::Command;

/// Su Windows evita che ogni comando apra una finestra di console.
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CmdResult {
    stdout: String,
    stderr: String,
    exit_code: i32,
}

/// Evento inviato al frontend per un processo avviato con `spawn_stream`.
/// Serializzato come `{ "event": "stdout" | "stderr" | "exit", "data": ... }`.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase", tag = "event", content = "data")]
pub enum StreamEvent {
    Stdout(String),
    Stderr(String),
    Exit(i32),
}

/// Processi avviati con `spawn_stream` ancora in esecuzione:
/// id assegnato al frontend -> pid del processo shell.
#[derive(Default)]
pub struct StreamRegistry {
    next_id: AtomicU32,
    running: Mutex<HashMap<u32, u32>>,
}

impl StreamRegistry {
    fn insert(&self, pid: u32) -> u32 {
        let id = self.next_id.fetch_add(1, Ordering::Relaxed) + 1;
        self.lock().insert(id, pid);
        id
    }

    fn remove(&self, id: u32) -> Option<u32> {
        self.lock().remove(&id)
    }

    /// Termina tutti i processi ancora attivi. Chiamato all'uscita
    /// dell'app, cosi' non restano cicli `while true` orfani.
    pub fn stop_all(&self) {
        let pids: Vec<u32> = self.lock().drain().map(|(_, pid)| pid).collect();
        for pid in pids {
            kill_tree(pid);
        }
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, HashMap<u32, u32>> {
        // Un panic mentre il lock e' tenuto non lascia la mappa in uno
        // stato incoerente (solo insert/remove): si puo' continuare.
        self.running.lock().unwrap_or_else(|e| e.into_inner())
    }
}

fn shell(cmd: &str) -> Command {
    #[cfg(windows)]
    {
        let mut command = Command::new("cmd");
        // /S + virgolette esterne: cmd rimuove esattamente quelle e lascia
        // intatte le virgolette interne (es. `powershell -Command "..."`).
        command.raw_arg(format!("/S /C \"{cmd}\""));
        command.creation_flags(CREATE_NO_WINDOW);
        command
    }
    #[cfg(not(windows))]
    {
        let mut command = Command::new("sh");
        command.arg("-c").arg(cmd);
        command
    }
}

/// Termina il processo e i suoi figli (es. `bash` e `sleep` del ciclo).
fn kill_tree(pid: u32) {
    #[cfg(unix)]
    {
        // Il processo e' stato avviato con `process_group(0)`: pgid == pid.
        // SAFETY: killpg non accede a memoria; un pid non valido restituisce
        // solo un errore (ESRCH), ignorato perche' il processo e' gia' uscito.
        unsafe {
            libc::killpg(pid as libc::pid_t, libc::SIGKILL);
        }
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let _ = std::process::Command::new("taskkill")
            .args(["/PID", &pid.to_string(), "/T", "/F"])
            .creation_flags(CREATE_NO_WINDOW)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
}

async fn collect(mut command: Command) -> Result<CmdResult, String> {
    let output = command
        .stdin(Stdio::null())
        .output()
        .await
        .map_err(|e| format!("failed to run command: {e}"))?;

    Ok(CmdResult {
        stdout: String::from_utf8_lossy(&output.stdout).into_owned(),
        stderr: String::from_utf8_lossy(&output.stderr).into_owned(),
        // `None` quando il processo e' stato terminato da un segnale.
        exit_code: output.status.code().unwrap_or(-1),
    })
}

/// Esegue un comando shell e attende la fine. Equivale a `os.execCommand`.
#[tauri::command]
pub async fn run_cmd(cmd: String) -> Result<CmdResult, String> {
    collect(shell(&cmd)).await
}

/// Esegue `program` con `args` passati cosi' come sono, senza shell.
/// Nessun argomento viene interpretato: niente injection di comandi.
#[tauri::command]
pub async fn run_program(program: String, args: Vec<String>) -> Result<CmdResult, String> {
    let mut command = Command::new(program);
    command.args(args);
    #[cfg(windows)]
    command.creation_flags(CREATE_NO_WINDOW);
    collect(command).await
}

/// Avvia un processo long-running e inoltra stdout/stderr sul `Channel`.
/// Equivale a `os.spawnProcess` + evento `spawnedProcess`.
/// Restituisce l'id da passare a `stop_stream`.
#[tauri::command]
pub async fn spawn_stream(
    app: AppHandle,
    registry: State<'_, StreamRegistry>,
    cmd: String,
    on_event: Channel<StreamEvent>,
) -> Result<u32, String> {
    spawn_tracked(app, &registry, shell(&cmd), on_event)
}

/// Come `spawn_stream`, ma esegue `program` con `args` separati, senza
/// shell (stesso contratto di `run_program`): per gli stream che ricevono
/// dati esterni, es. `docker logs --follow <id>`. Si ferma con `stop_stream`.
#[tauri::command]
pub async fn spawn_program(
    app: AppHandle,
    registry: State<'_, StreamRegistry>,
    program: String,
    args: Vec<String>,
    on_event: Channel<StreamEvent>,
) -> Result<u32, String> {
    let mut command = Command::new(program);
    command.args(args);
    #[cfg(windows)]
    command.creation_flags(CREATE_NO_WINDOW);
    spawn_tracked(app, &registry, command, on_event)
}

/// Avvia `command`, lo registra in `registry` e inoltra l'output.
fn spawn_tracked(
    app: AppHandle,
    registry: &StreamRegistry,
    mut command: Command,
    on_event: Channel<StreamEvent>,
) -> Result<u32, String> {
    command
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    // Gruppo di processi dedicato: `kill_tree` termina anche i figli.
    #[cfg(unix)]
    command.process_group(0);

    let mut child = command
        .spawn()
        .map_err(|e| format!("failed to spawn command: {e}"))?;
    let pid = child
        .id()
        .ok_or_else(|| "process exited before it could be tracked".to_string())?;
    let id = registry.insert(pid);

    let stdout = child.stdout.take().map(|out| {
        tauri::async_runtime::spawn(forward(out, on_event.clone(), StreamEvent::Stdout))
    });
    let stderr = child.stderr.take().map(|err| {
        tauri::async_runtime::spawn(forward(err, on_event.clone(), StreamEvent::Stderr))
    });

    tauri::async_runtime::spawn(async move {
        let code = match child.wait().await {
            Ok(status) => status.code().unwrap_or(-1),
            Err(_) => -1,
        };
        // Attende gli ultimi dati prima di segnalare la fine.
        for reader in [stdout, stderr].into_iter().flatten() {
            let _ = reader.await;
        }
        // Se l'id non c'e' piu', il processo e' stato fermato con
        // `stop_stream` (o all'uscita): nessun evento `exit`, come Neutralino
        // dopo `updateSpawnedProcess(id, 'exit')` con listener rimosso.
        if app.state::<StreamRegistry>().remove(id).is_some() {
            let _ = on_event.send(StreamEvent::Exit(code));
        }
    });

    Ok(id)
}

/// Termina un processo avviato con `spawn_stream` o `spawn_program`.
/// Equivale a `os.updateSpawnedProcess(id, 'exit')`. Un id sconosciuto
/// (processo gia' terminato) non e' un errore.
#[tauri::command]
pub fn stop_stream(registry: State<'_, StreamRegistry>, id: u32) {
    if let Some(pid) = registry.remove(id) {
        kill_tree(pid);
    }
}

/// Dimensione massima di un blocco letto dalla pipe e inviato al frontend.
const CHUNK_SIZE: usize = 64 * 1024;

/// Inoltra l'output a blocchi (quello che la pipe ha pronto, fino a
/// `CHUNK_SIZE`), non riga per riga: un `ps` di centinaia di righe diventa
/// pochi messaggi IPC invece di uno per riga. Il frontend accumula i dati
/// in un buffer e li divide con i propri marker, quindi i confini dei
/// blocchi non contano. Una sequenza UTF-8 spezzata a fine blocco resta in
/// attesa del blocco successivo.
async fn forward<R>(mut reader: R, channel: Channel<StreamEvent>, wrap: fn(String) -> StreamEvent)
where
    R: AsyncRead + Unpin,
{
    let mut buf = vec![0u8; CHUNK_SIZE];
    let mut pending: Vec<u8> = Vec::new();
    loop {
        let n = match reader.read(&mut buf).await {
            Ok(0) | Err(_) => break,
            Ok(n) => n,
        };
        pending.extend_from_slice(&buf[..n]);
        let cut = utf8_complete_len(&pending);
        if cut == 0 {
            continue;
        }
        let rest = pending.split_off(cut);
        let text = String::from_utf8_lossy(&pending).into_owned();
        pending = rest;
        // Webview chiusa o ricaricata: smette di leggere. La pipe si
        // chiude e il processo riceve SIGPIPE alla prossima scrittura.
        if channel.send(wrap(text)).is_err() {
            return;
        }
    }
    if !pending.is_empty() {
        let _ = channel.send(wrap(String::from_utf8_lossy(&pending).into_owned()));
    }
}

/// Lunghezza del prefisso di `bytes` che non termina con una sequenza
/// UTF-8 incompleta (al massimo 3 byte restano esclusi).
fn utf8_complete_len(bytes: &[u8]) -> usize {
    let len = bytes.len();
    for back in 1..=len.min(3) {
        let b = bytes[len - back];
        // Byte di continuazione (10xxxxxx): si risale fino al byte iniziale.
        if b & 0xC0 == 0x80 {
            continue;
        }
        let needed = match b {
            0xF0..=0xFF => 4,
            0xE0..=0xEF => 3,
            0xC0..=0xDF => 2,
            _ => 1,
        };
        return if needed > back { len - back } else { len };
    }
    len
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;

    #[test]
    fn run_cmd_returns_output_and_exit_code() {
        let result =
            tauri::async_runtime::block_on(run_cmd("echo out; echo err >&2; exit 3".to_string()))
                .unwrap();
        assert_eq!(result.stdout, "out\n");
        assert_eq!(result.stderr, "err\n");
        assert_eq!(result.exit_code, 3);
    }

    #[test]
    fn run_cmd_supports_pipes() {
        let result =
            tauri::async_runtime::block_on(run_cmd("printf 'b\\na\\n' | sort".to_string()))
                .unwrap();
        assert_eq!(result.stdout, "a\nb\n");
        assert_eq!(result.exit_code, 0);
    }

    #[test]
    fn run_program_does_not_interpret_shell_syntax() {
        let result = tauri::async_runtime::block_on(run_program(
            "echo".to_string(),
            vec!["a; echo injected".to_string(), "$(id)".to_string()],
        ))
        .unwrap();
        assert_eq!(result.stdout, "a; echo injected $(id)\n");
        assert_eq!(result.exit_code, 0);
    }

    #[test]
    fn run_program_reports_missing_program() {
        let result = tauri::async_runtime::block_on(run_program(
            "nebula-dock-missing-program".to_string(),
            vec![],
        ));
        assert!(result.is_err());
    }

    #[test]
    fn utf8_complete_len_keeps_split_sequences_pending() {
        assert_eq!(utf8_complete_len(b"abc"), 3);
        assert_eq!(utf8_complete_len(&[]), 0);
        // "e accentata" = C3 A9: completa, poi spezzata dopo il primo byte.
        assert_eq!(utf8_complete_len(&[b'a', 0xC3, 0xA9]), 3);
        assert_eq!(utf8_complete_len(&[b'a', 0xC3]), 1);
        // Carattere a 4 byte (F0 9F 9A 80) spezzato dopo 3 byte.
        assert_eq!(utf8_complete_len(&[b'a', 0xF0, 0x9F, 0x9A]), 1);
        assert_eq!(utf8_complete_len(&[0xF0, 0x9F, 0x9A, 0x80]), 4);
    }

    #[test]
    fn forward_sends_output_in_chunks() {
        use std::sync::Arc;
        use tauri::ipc::InvokeResponseBody;

        let received = Arc::new(Mutex::new(Vec::<String>::new()));
        let sink = received.clone();
        let channel = Channel::<StreamEvent>::new(move |body| {
            if let InvokeResponseBody::Json(json) = body {
                sink.lock().unwrap().push(json);
            }
            Ok(())
        });

        let input: String = (0..500).map(|i| format!("riga {i} \u{e8}\n")).collect();
        tauri::async_runtime::block_on(forward(input.as_bytes(), channel, StreamEvent::Stdout));

        let messages = received.lock().unwrap();
        assert!(
            messages.len() < 500,
            "expected chunks, got one message per line"
        );
        let joined: String = messages
            .iter()
            .map(|m| {
                let v: serde_json::Value = serde_json::from_str(m).unwrap();
                v["data"].as_str().unwrap().to_string()
            })
            .collect();
        assert_eq!(joined, input);
    }

    #[test]
    fn kill_tree_terminates_child_processes() {
        tauri::async_runtime::block_on(async {
            // Stessa forma dei cicli del frontend: la shell resta viva in
            // attesa di un figlio (`sleep`).
            let mut command = shell("while true; do sleep 30; done");
            command.stdout(Stdio::piped()).process_group(0);
            let mut child = command.spawn().unwrap();
            let pid = child.id().unwrap();

            kill_tree(pid);

            let status = tokio::time::timeout(std::time::Duration::from_secs(5), child.wait())
                .await
                .expect("process group still alive after kill_tree")
                .unwrap();
            assert_eq!(status.code(), None, "expected termination by signal");
            // Nessun processo rimasto nel gruppo (ESRCH).
            let alive = unsafe { libc::killpg(pid as libc::pid_t, 0) } == 0;
            assert!(!alive, "child processes survived kill_tree");
        });
    }
}
