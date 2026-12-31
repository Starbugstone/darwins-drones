//! How one flight was flown. This reads every tick and never changes one.

use super::Jets;

/// What the extra rewards and the comparison after a training read.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub(crate) struct Habits {
    /// Seconds at full power for the up, down, left and right jets.
    pub jets: Jets,
    /// Seconds within one unit of a wall.
    pub near: f32,
    /// Seconds without moving.
    pub idle: f32,
}
