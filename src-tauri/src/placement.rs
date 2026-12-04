//! Where the main window opens: as it was last closed (size, position and
//! maximized, kept by tauri-plugin-window-state in `.window-state.json` next
//! to `store.json`), but never partly off screen. Unless the restored window
//! lies wholly inside one monitor's work area (a monitor unplugged, a smaller
//! screen), it opens at the default size, centred. A minimized window is never
//! saved as such (the plugin skips it), so it opens as it was before.

use tauri::{LogicalSize, Runtime, WebviewWindow};
use tauri_plugin_window_state::{StateFlags, WindowExt};

/// What is kept. Not visibility: the window starts hidden (tauri.conf.json)
/// and is shown once placed, so a moved window does not flash.
pub const FLAGS: StateFlags = StateFlags::SIZE
    .union(StateFlags::POSITION)
    .union(StateFlags::MAXIMIZED);

/// The default size, as in tauri.conf.json (DESIGN.md「前提」).
const DEFAULT_SIZE: LogicalSize<f64> = LogicalSize::new(960.0, 720.0);

/// A rectangle in physical pixels: x, y, width, height.
pub type Rect = (i32, i32, u32, u32);

/// Whether `window` lies wholly inside one of `areas`.
pub fn fits_one(window: Rect, areas: &[Rect]) -> bool {
    let (x, y, w, h) = window;
    let (right, bottom) = (i64::from(x) + i64::from(w), i64::from(y) + i64::from(h));
    areas.iter().any(|&(ax, ay, aw, ah)| {
        x >= ax
            && y >= ay
            && right <= i64::from(ax) + i64::from(aw)
            && bottom <= i64::from(ay) + i64::from(ah)
    })
}

/// Restores the main window, falls back to the default when it does not fit
/// a screen, then shows it. It is shown even when placing fails: a window
/// left hidden would look like an app that did not start.
pub fn place<R: Runtime>(window: &WebviewWindow<R>) -> tauri::Result<()> {
    if let Err(err) = restore(window) {
        eprintln!("could not place the window ({err})");
    }
    window.show()
}

fn restore<R: Runtime>(window: &WebviewWindow<R>) -> tauri::Result<()> {
    if let Err(err) = window.restore_state(FLAGS) {
        eprintln!("could not restore the window ({err})");
    }
    // A maximized window fills its monitor; the OS keeps its normal size.
    if !window.is_maximized()? {
        let position = window.outer_position()?;
        let size = window.outer_size()?;
        let areas: Vec<Rect> = window
            .available_monitors()?
            .iter()
            .map(|m| {
                let a = m.work_area();
                (a.position.x, a.position.y, a.size.width, a.size.height)
            })
            .collect();
        if !fits_one((position.x, position.y, size.width, size.height), &areas) {
            window.set_size(DEFAULT_SIZE)?;
            window.center()?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCREEN: Rect = (0, 0, 1920, 1040);
    const LEFT: Rect = (-1280, 0, 1280, 984);

    #[test]
    fn a_window_inside_one_screen_fits() {
        assert!(fits_one((100, 100, 1462, 900), &[SCREEN]));
        assert!(fits_one((0, 0, 1920, 1040), &[SCREEN]));
        assert!(fits_one((-1200, 10, 1000, 700), &[SCREEN, LEFT]));
    }

    #[test]
    fn a_window_partly_off_screen_or_too_big_does_not() {
        // Past the right edge, above the top, larger than the screen.
        assert!(!fits_one((1000, 100, 1462, 900), &[SCREEN]));
        assert!(!fits_one((100, -20, 1462, 900), &[SCREEN]));
        assert!(!fits_one((0, 0, 2400, 1300), &[SCREEN]));
        // Across two screens, or on a screen that is gone.
        assert!(!fits_one((-200, 100, 1000, 700), &[SCREEN, LEFT]));
        assert!(!fits_one((-1200, 10, 1000, 700), &[SCREEN]));
        assert!(!fits_one((100, 100, 960, 720), &[]));
    }
}
