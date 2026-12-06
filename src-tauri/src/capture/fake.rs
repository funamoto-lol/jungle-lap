//! The capture backend in tests, on every OS: a game window and a capture
//! the test controls (`set`, `fail_capture`), so recordings start, finish,
//! fail and are deleted over the size limit without the game. The real
//! backend (`win.rs`) is tested on its own.
//!
//! The state is per thread: tests run on threads of their own.

use std::cell::{Cell, RefCell};
use std::path::Path;

use super::EncodeConfig;
use crate::msg::Msg;

pub use super::os::ticks_now;

pub const SUPPORTED: bool = true;

/// What the fake game and capture do.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Screen {
    /// The game window can be found.
    pub window: bool,
    /// Starting a capture fails.
    pub refuse_start: bool,
    /// Bytes each started capture writes to `video.mp4`.
    pub video_bytes: usize,
}

thread_local! {
    static SCREEN: RefCell<Screen> = RefCell::default();
    /// The capture running now has failed (reported by `failure`).
    static FAILED: Cell<bool> = const { Cell::new(false) };
}

pub fn set(screen: Screen) {
    SCREEN.with(|s| *s.borrow_mut() = screen);
}

/// The capture running now fails, as when the window closed under it.
pub fn fail_capture() {
    FAILED.with(|f| f.set(true));
}

pub fn find_game_window() -> Option<isize> {
    SCREEN.with(|s| s.borrow().window).then_some(1)
}

pub fn free_bytes(_dir: &Path) -> Option<u64> {
    None
}

pub struct Capture;

impl Capture {
    pub fn start(_window: isize, video: &Path, _config: EncodeConfig) -> Result<Self, Msg> {
        let screen = SCREEN.with(|s| s.borrow().clone());
        if screen.refuse_start {
            return Err("error.recordUnsupportedOs".into());
        }
        std::fs::write(video, vec![0u8; screen.video_bytes]).map_err(Msg::internal)?;
        FAILED.with(|f| f.set(false));
        Ok(Self)
    }

    /// The first frame came at tick 0, so a poll's tick is its video position.
    pub fn first_frame(&self) -> Option<i64> {
        Some(0)
    }

    pub fn failure(&self) -> Option<Msg> {
        FAILED
            .with(Cell::get)
            .then(|| "error.recordUnsupportedOs".into())
    }

    pub fn stop(&mut self) -> Result<Option<i64>, Msg> {
        Ok(Some(0))
    }
}
