use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    App, AppHandle, Manager,
};

const SHOW: &str = "tray-show";
const QUIT: &str = "tray-quit";

pub fn setup(app: &mut App) -> Result<(), Box<dyn std::error::Error>> {
    let icon = app.default_window_icon().ok_or("Missing application icon")?;
    let show = MenuItem::with_id(app, SHOW, "Asset Library tonen", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, QUIT, "Afsluiten", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show, &quit])?;

    TrayIconBuilder::with_id("asset-library")
        .icon(icon.clone())
        .tooltip("Asset Library")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            SHOW => show_main_window(app),
            QUIT => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        })
        .build(app)?;

    Ok(())
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}
