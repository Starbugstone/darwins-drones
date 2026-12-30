//! Scrolling caves for studies that must inspect a layout before any flight.

use crate::game::{valid_route, Cave, Route};
use serde_json::{json, Value};

impl Route {
    /// The course that opens every tape of this cave, and Pip's launch x.
    /// `trial_route` builds the cave the same way before its first tick. This
    /// has no pilot, no tick and no draw from a session.
    pub(crate) fn geometry(&self, seed: u32, style: &str) -> (Value, f32) {
        assert!(valid_route(style, None, self), "invalid scrolling cave");
        let cave = Cave::scrolling(seed, style, None, self);
        (json!(cave.course()), cave.start)
    }
}
