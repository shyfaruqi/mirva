#[cfg(windows)]
mod cloud;
#[cfg(windows)]
mod folder;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(windows)]
    let builder = builder.invoke_handler(tauri::generate_handler![
        cloud::drive_login,
        cloud::drive_refresh,
        cloud::drive_request,
        cloud::drive_forget,
        cloud::drive_configured,
        folder::select_folder,
        folder::folder_io,
        folder::share_folder
    ]);
    builder
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
