//! Telling the window what changed, so it reads it again (DESIGN.md
//! 「状態と読み直し」). The window keeps no state of its own about trials,
//! recordings, the route or the references: it reads them when this says so,
//! instead of guessing from differences between snapshots.

use serde::Serialize;

/// The event the window listens for.
pub const EVENT: &str = "state-changed";

/// How often each kind of state changed. The app moves `trials`, `route` and
/// `references` as it changes them; `recordings` is `Recorder::revision`.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Revisions {
    /// A finished trial was saved, deleted, moved, or left out of (or
    /// counted again in) the stats; a trial was first saved (it ends the
    /// span of the one before it), or dropped with its kills taken back.
    pub trials: u64,
    /// A recording started, could first be read, finished, or was deleted
    /// over the size limit.
    pub recordings: u64,
    /// Another route was selected, or the selected route's camps changed.
    pub route: u64,
    /// A reference was added, changed, deleted or selected.
    pub references: u64,
}

/// The event's payload: which kinds changed since the last one.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct StateChanged {
    pub trials: bool,
    pub recordings: bool,
    pub route: bool,
    pub references: bool,
    /// The recording being made now (`Recorder::making`), so the review
    /// knows whether the one it shows as being made has closed.
    pub making: Option<String>,
}

/// Sends the event to the window (a closure over the `AppHandle`).
pub type Tell = Box<dyn Fn(&StateChanged) + Send>;

/// What the window was last told.
#[derive(Default)]
pub struct Told(Revisions);

impl Told {
    /// What changed between what was told and `now`, and takes `now` as
    /// told. `None` when nothing did.
    pub fn take(&mut self, now: Revisions, making: Option<&str>) -> Option<StateChanged> {
        let told = std::mem::replace(&mut self.0, now);
        (told != now).then(|| StateChanged {
            trials: told.trials != now.trials,
            recordings: told.recordings != now.recordings,
            route: told.route != now.route,
            references: told.references != now.references,
            making: making.map(Into::into),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_change_is_told_once_with_what_changed() {
        let mut told = Told::default();
        assert_eq!(told.take(Revisions::default(), None), None);
        let now = Revisions {
            recordings: 1,
            ..Revisions::default()
        };
        assert_eq!(
            told.take(now, Some("rec")),
            Some(StateChanged {
                trials: false,
                recordings: true,
                route: false,
                references: false,
                making: Some("rec".into()),
            })
        );
        assert_eq!(told.take(now, Some("rec")), None);
        let later = Revisions {
            trials: 1,
            references: 2,
            ..now
        };
        let change = told.take(later, None).unwrap();
        assert!(change.trials && change.references && !change.recordings && !change.route);
    }
}
