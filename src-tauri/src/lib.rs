mod cmd;
mod stats;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .manage(cmd::StreamRegistry::default())
        .invoke_handler(tauri::generate_handler![
            cmd::run_cmd,
            cmd::run_program,
            cmd::spawn_stream,
            cmd::spawn_program,
            cmd::stop_stream,
            stats::read_system_stats,
            stats::read_hwmon_temps,
            stats::read_filesystems
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            // Chiusura app: termina i processi di `spawn_stream` ancora vivi
            // (prima lo faceva `stopAutoRefresh()` + `app.exit()` in main.ts).
            if let tauri::RunEvent::Exit = event {
                app.state::<cmd::StreamRegistry>().stop_all();
            }
        });
}
