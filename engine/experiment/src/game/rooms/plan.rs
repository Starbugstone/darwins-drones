//! What a player or the random picker asks for. A room carries its own
//! stamp, so it keeps its shape when it moves to another place in the plan.

use super::super::cave::draws;
use super::{MAX_ROOMS, MIN_ROOMS};
use serde::{Deserialize, Serialize};

const VERSION: u8 = 5;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum Kind {
    Hall,
    Passage,
    ShaftUp,
    ShaftDown,
    HookUp,
    HookDown,
    Zigzag,
    Cavern,
    Random,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum Difficulty {
    Easy,
    Medium,
    Hard,
    Random,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum HazardKind {
    None,
    Ice,
    Magma,
    Thorns,
    Random,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum MoverKind {
    None,
    Drifter,
    Lift,
    Shutter,
    Random,
}

pub(super) const DIFFICULTIES: [Difficulty; 3] =
    [Difficulty::Easy, Difficulty::Medium, Difficulty::Hard];
pub(super) const HAZARDS: [HazardKind; 3] =
    [HazardKind::Ice, HazardKind::Magma, HazardKind::Thorns];

impl Kind {
    pub(crate) const ALL: [Self; 8] = [
        Self::Hall,
        Self::Passage,
        Self::ShaftUp,
        Self::ShaftDown,
        Self::HookUp,
        Self::HookDown,
        Self::Zigzag,
        Self::Cavern,
    ];

    /// Rooms where height counts as distance, because the way through climbs or falls.
    pub(in crate::game) fn vertical(self) -> bool {
        matches!(
            self,
            Self::ShaftUp | Self::ShaftDown | Self::HookUp | Self::HookDown | Self::Zigzag
        )
    }

    /// Moving obstacles that leave a way past in this room.
    pub(super) fn movers(self) -> &'static [MoverKind] {
        use MoverKind::{Drifter, Lift, Shutter};
        match self {
            Self::Hall => &[Drifter, Shutter],
            Self::Cavern => &[Drifter, Lift],
            Self::ShaftUp | Self::ShaftDown => &[Lift, Shutter],
            Self::Passage | Self::HookUp | Self::HookDown | Self::Zigzag => &[Shutter],
            Self::Random => &[Drifter, Lift, Shutter],
        }
    }

    #[cfg(test)]
    pub(super) fn gates(self) -> usize {
        match self {
            Self::HookUp | Self::HookDown | Self::Zigzag => 3,
            _ => 1,
        }
    }

    fn takes(self, mover: MoverKind) -> bool {
        matches!(mover, MoverKind::None | MoverKind::Random) || self.movers().contains(&mover)
    }
}

impl Difficulty {
    pub(crate) fn of(self, [easy, medium, hard]: [f32; 3]) -> f32 {
        match self {
            Self::Easy => easy,
            Self::Medium => medium,
            Self::Hard => hard,
            Self::Random => unreachable!("resolved difficulty"),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct RoomSpec {
    pub(crate) kind: Kind,
    pub(crate) difficulty: Difficulty,
    pub(crate) hazard: HazardKind,
    pub(crate) mover: MoverKind,
    pub(crate) stamp: u32,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub(crate) struct RoomPlan {
    pub(crate) version: u8,
    pub(crate) seed: u32,
    pub(crate) rooms: usize,
    /// One entry per room for a custom cave, absent for a random one.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) plan: Option<Vec<RoomSpec>>,
}

pub(super) fn valid_room(room: &RoomSpec) -> bool {
    room.stamp != 0 && room.kind.takes(room.mover)
}

/// The soft warm-ups stay on the scrolling generator.
pub(crate) fn valid_plan(style: &str, plan: &RoomPlan) -> bool {
    if plan.version != VERSION || plan.seed == 0 || !(MIN_ROOMS..=MAX_ROOMS).contains(&plan.rooms) {
        return false;
    }
    style == plan.style()
        && plan
            .plan
            .as_deref()
            .is_none_or(|rooms| rooms.len() == plan.rooms && rooms.iter().all(valid_room))
}

fn scramble(mut x: u32) -> u32 {
    x = (x ^ (x >> 16)).wrapping_mul(0x7feb_352d);
    x = (x ^ (x >> 15)).wrapping_mul(0x846c_a68b);
    x ^ (x >> 16)
}

/// Keep independent uses of the same two numbers apart with a label.
pub(super) fn mix(a: u32, b: u32, label: &[u8; 4]) -> u32 {
    scramble(scramble(a ^ u32::from_be_bytes(*label)) ^ b)
}

fn pick<T: Copy>(pool: &[T], roll: f32) -> T {
    pool[((roll * pool.len() as f32) as usize).min(pool.len() - 1)]
}

impl RoomSpec {
    /// An easy room without a moving obstacle can lean its walls, so that they
    /// lead a bot the new way. Obstacles need the deep rock of a straight one.
    pub(super) fn first_steps(&self) -> bool {
        self.difficulty == Difficulty::Easy && self.mover == MoverKind::None
    }

    /// Settle each "random" field for this cave. All four values are drawn
    /// every time, so pinning one leaves the others unchanged.
    pub(super) fn resolve(self, seed: u32) -> Self {
        let mut draw = draws(mix(seed, self.stamp, b"PICK"));
        let rolls = [draw(1.0), draw(1.0), draw(1.0), draw(1.0)];
        let kind = match self.kind {
            Kind::Random => {
                let pool: Vec<_> = Kind::ALL
                    .into_iter()
                    .filter(|k| k.takes(self.mover))
                    .collect();
                pick(&pool, rolls[0])
            }
            kind => kind,
        };
        Self {
            kind,
            difficulty: match self.difficulty {
                Difficulty::Random => pick(&DIFFICULTIES, rolls[1]),
                difficulty => difficulty,
            },
            hazard: match self.hazard {
                HazardKind::Random => pick(&HAZARDS, rolls[2]),
                hazard => hazard,
            },
            mover: match self.mover {
                MoverKind::Random => pick(kind.movers(), rolls[3]),
                mover => mover,
            },
            stamp: self.stamp,
        }
    }
}

impl RoomPlan {
    pub(crate) fn can_draw_cavern(&self) -> bool {
        self.plan.as_ref().is_some_and(|rooms| {
            rooms
                .iter()
                .any(|r| matches!(r.kind, Kind::Cavern | Kind::Random))
        })
    }

    pub(crate) fn style(&self) -> &'static str {
        if self.plan.is_some() {
            "custom"
        } else {
            "random"
        }
    }

    pub(super) fn resolve(&self, seed: u32) -> Vec<RoomSpec> {
        match &self.plan {
            Some(rooms) => rooms.iter().map(|room| room.resolve(seed)).collect(),
            None => ladder(seed, self.rooms),
        }
    }
}

/// A drawn cave. Its number of rooms sets how hard it is, and every step up
/// brings one new idea: climb, turn back, dive, weave past two mounds, then
/// turn back on the way down. The new room stands first, where every pilot
/// meets it, not only the few that get through the others. The easiest comes
/// last, so a bot needn't also learn to stop at the end of a fast passage.
/// Zigzags and caverns wait for a player's own plan. With three new kinds at
/// six rooms, in any order and with spikes, trained bots stopped finishing.
fn ladder(seed: u32, rooms: usize) -> Vec<RoomSpec> {
    const KINDS: [Kind; MAX_ROOMS] = [
        Kind::HookDown,
        Kind::Hall,
        Kind::ShaftDown,
        Kind::HookUp,
        Kind::ShaftUp,
        Kind::Passage,
    ];
    (0..)
        .zip(&KINDS[MAX_ROOMS - rooms..])
        .map(|(i, &kind)| RoomSpec {
            kind,
            difficulty: Difficulty::Easy,
            hazard: HazardKind::None,
            mover: MoverKind::None,
            stamp: mix(seed, i, b"ROOM").max(1),
        })
        .collect()
}
