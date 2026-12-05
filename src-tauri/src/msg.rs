//! What the app says to the user, as a key and the values to put in it.
//!
//! The backend knows no language: the window turns the key into a sentence
//! from its dictionaries (src/i18n/, DESIGN.md「文言の置き場」), with the
//! values in the words' order of that language. Every key starts with
//! `error.`, so tests/i18n.test.ts can find them here and check that each
//! dictionary has them.

use std::collections::BTreeMap;

use serde::Serialize;
use serde_json::Value;

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Msg {
    pub key: &'static str,
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub params: BTreeMap<&'static str, Value>,
}

impl Msg {
    pub fn new(key: &'static str) -> Self {
        Self {
            key,
            params: BTreeMap::new(),
        }
    }

    /// Adds the value of `{name}` in the sentence. Numbers stay numbers, so
    /// the window can write them (and pick the plural) for its language.
    pub fn with(mut self, name: &'static str, value: impl Into<Value>) -> Self {
        self.params.insert(name, value.into());
        self
    }

    /// Something that failed outside the app (the OS, a lock), with what it
    /// said, which is not translated.
    pub fn internal(detail: impl ToString) -> Self {
        Self::new("error.internal").with("detail", detail.to_string())
    }
}

impl From<&'static str> for Msg {
    fn from(key: &'static str) -> Self {
        Self::new(key)
    }
}

/// A message inside another one ("could not start recording: {reason}"):
/// the window translates it too.
impl From<Msg> for Value {
    fn from(msg: Msg) -> Self {
        serde_json::to_value(msg).expect("a message serializes")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serializes_the_key_and_only_the_values_given() {
        assert_eq!(
            serde_json::to_string(&Msg::new("error.trialNotFound")).unwrap(),
            r#"{"key":"error.trialNotFound"}"#
        );
        assert_eq!(
            serde_json::to_string(&Msg::new("error.badClock").with("text", "1:6x")).unwrap(),
            r#"{"key":"error.badClock","params":{"text":"1:6x"}}"#
        );
    }
}
