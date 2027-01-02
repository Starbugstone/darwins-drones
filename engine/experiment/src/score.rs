use serde::{Deserialize, Serialize};

use crate::evolution::{Candidate, COURSES};
use crate::game::{Gates, Habits, Trial};

// The same eight names describe the user's multipliers and the resulting
// signed contributions. Only the former default to one on input.
#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(default, deny_unknown_fields)]
pub(super) struct Terms {
    finish: f64,
    pub(super) progress: f64,
    checkpoint: f64,
    health: f64,
    time: f64,
    damage: f64,
    spin: f64,
    loss: f64,
}

impl Default for Terms {
    fn default() -> Self {
        Self {
            finish: 1.0,
            progress: 1.0,
            checkpoint: 1.0,
            health: 1.0,
            time: 1.0,
            damage: 1.0,
            spin: 1.0,
            loss: 1.0,
        }
    }
}

impl Terms {
    /// Where `values` holds the time.
    pub const TIME: usize = 4;

    pub fn from_values(
        [finish, progress, checkpoint, health, time, damage, spin, loss]: [f64; 8],
    ) -> Self {
        Self {
            finish,
            progress,
            checkpoint,
            health,
            time,
            damage,
            spin,
            loss,
        }
    }

    pub fn values(self) -> [f64; 8] {
        [
            self.finish,
            self.progress,
            self.checkpoint,
            self.health,
            self.time,
            self.damage,
            self.spin,
            self.loss,
        ]
    }
}

// Points of the extra rewards at a multiplier of one. The player reads the same
// numbers, so frontend/src/setup/extras.ts repeats them and a check compares them.
/// For a flight that ends 30 units or more beyond a missed opening.
const MISS: f64 = -150.0;
/// For the middle of every opening.
const CENTRE: f64 = 150.0;
/// Per second near a wall. In a cave made of rooms she spends most of her flight there, and even
/// a whole flight stays below the limit. So a second less always pays.
const NEAR: f64 = -8.0;
/// Per second without moving.
const IDLE: f64 = -30.0;
/// For a way half as long again as needed, or longer.
const DETOUR: f64 = -150.0;
/// Per second at full power.
const JET: f64 = 100.0;
/// Per change of one jet from off to full power.
const JUMPY: f64 = -25.0;
/// For the whole course in one half.
const HEIGHT: f64 = 150.0;
/// Per hop.
const HOP: f64 = 100.0;
const DANCE: f64 = 600.0;
/// No other amount that grows with time gives or takes more.
const LIMIT: f64 = 150.0;

const TECHNIQUE: f64 = 150.0;

fn zero(value: &f64) -> bool {
    *value == 0.0
}

/// More rewards, for how Pip flies. A plan leaves out the ones at zero,
/// and a plan without any scores exactly as it did before they existed.
#[derive(Clone, Copy, Default, PartialEq, Deserialize, Serialize)]
#[serde(default, deny_unknown_fields)]
pub(super) struct Extras {
    miss: f64,
    centre: f64,
    near: f64,
    idle: f64,
    detour: f64,
    up: f64,
    down: f64,
    left: f64,
    right: f64,
    jumpy: f64,
    height: f64,
    dance: f64,
    #[serde(skip_serializing_if = "zero")]
    impact: f64,
    #[serde(skip_serializing_if = "zero")]
    speed: f64,
    #[serde(skip_serializing_if = "zero")]
    launch: f64,
    #[serde(skip_serializing_if = "zero")]
    glide: f64,
    #[serde(skip_serializing_if = "zero")]
    turn: f64,
    #[serde(skip_serializing_if = "zero")]
    clean: f64,
    #[serde(skip_serializing_if = "zero")]
    fast: f64,
}

impl Extras {
    pub fn from_values(
        [miss, centre, near, idle, detour, up, down, left, right, jumpy, height, dance]: [f64; 12],
    ) -> Self {
        Self {
            miss,
            centre,
            near,
            idle,
            detour,
            up,
            down,
            left,
            right,
            jumpy,
            height,
            dance,
            ..Self::default()
        }
    }

    pub fn values(self) -> [f64; 12] {
        [
            self.miss,
            self.centre,
            self.near,
            self.idle,
            self.detour,
            self.up,
            self.down,
            self.left,
            self.right,
            self.jumpy,
            self.height,
            self.dance,
        ]
    }

    // Keep the twelve original fields in their existing save order.
    pub fn technique(self) -> [f64; 7] {
        [
            self.impact,
            self.speed,
            self.launch,
            self.glide,
            self.turn,
            self.clean,
            self.fast,
        ]
    }

    pub fn with_technique(mut self, values: [f64; 7]) -> Self {
        [
            self.impact,
            self.speed,
            self.launch,
            self.glide,
            self.turn,
            self.clean,
            self.fast,
        ] = values;
        self
    }

    pub fn all(self) -> impl Iterator<Item = f64> {
        self.values().into_iter().chain(self.technique())
    }

    /// What each of these multipliers earns, as a mean over all caves.
    fn earned(self, mean: impl Fn(&dyn Fn(&Trial) -> f64) -> f64) -> Self {
        // Points that grow with the flight time stop at a limit. On a longer
        // course they grow more slowly, so the limit stays just as far away.
        let over_time = |multiplier: f64, points: f64, limit: f64, amount: fn(&Habits) -> f32| {
            multiplier
                * points.signum()
                * mean(&|t| {
                    let amount = f64::from(amount(&t.habits)) * f64::from(t.habits.pace);
                    (points.abs() * amount).min(limit)
                })
        };
        let share = |multiplier: f64, points: f64, amount: fn(&Habits) -> f32| {
            multiplier * points * mean(&|t| f64::from(amount(&t.habits)).min(1.0))
        };
        Self {
            miss: share(self.miss, MISS, |h| h.beyond / 30.0),
            centre: share(self.centre, CENTRE, |h| h.centred),
            near: over_time(self.near, NEAR, LIMIT, |h| h.near),
            idle: over_time(self.idle, IDLE, LIMIT, |h| h.idle),
            detour: share(self.detour, DETOUR, |h| h.detour.unwrap_or(0.0) * 2.0),
            up: over_time(self.up, JET, LIMIT, |h| h.jets[0]),
            down: over_time(self.down, JET, LIMIT, |h| h.jets[1]),
            left: over_time(self.left, JET, LIMIT, |h| h.jets[2]),
            right: over_time(self.right, JET, LIMIT, |h| h.jets[3]),
            jumpy: over_time(self.jumpy, JUMPY, LIMIT, |h| h.jumpy),
            // Below zero, the lower half pays instead.
            height: if self.height < 0.0 {
                share(-self.height, HEIGHT, |h| h.low)
            } else {
                share(self.height, HEIGHT, |h| h.high)
            },
            impact: share(self.impact, -TECHNIQUE, |h| h.impact),
            speed: share(self.speed, TECHNIQUE, |h| h.speed),
            launch: share(self.launch, TECHNIQUE, |h| h.launch),
            glide: share(self.glide, TECHNIQUE, |h| h.glide),
            turn: share(self.turn, -TECHNIQUE, |h| h.turn),
            clean: share(self.clean, TECHNIQUE, |h| h.clean),
            fast: share(self.fast, TECHNIQUE, |h| h.fast),
            dance: over_time(self.dance, HOP, DANCE, |h| h.hops as f32),
        }
    }

    /// Nothing when every value is zero, so such a plan is the same as one without them.
    pub fn used(self) -> Option<Self> {
        self.all().any(|v| v != 0.0).then_some(self)
    }
}

fn mean_of<const N: usize>(trials: &[Trial; N], value: &dyn Fn(&Trial) -> f64) -> f64 {
    trials.iter().map(value).sum::<f64>() / N as f64
}

/// What each reward added to a score. The extra ones appear only if the plan uses them.
#[derive(Clone, Copy, Serialize)]
pub(super) struct Earned {
    #[serde(flatten)]
    terms: Terms,
    #[serde(flatten)]
    extras: Option<Extras>,
    #[serde(skip_serializing_if = "Option::is_none")]
    memory: Option<f64>,
    #[serde(skip_serializing_if = "zero")]
    backtrack: f64,
}

#[derive(Serialize)]
pub(super) struct Score {
    pub total: f64,
    #[serde(rename = "terms")]
    pub earned: Earned,
    #[serde(skip)]
    completion: f64,
    #[serde(skip)]
    progress: f64,
    #[serde(skip)]
    hp: f64,
    #[serde(skip)]
    simulated_ms: u32,
}

impl Score {
    pub fn new(trials: &[Trial; COURSES], weights: Terms, extras: Option<Extras>) -> Self {
        Self::for_trials(trials, weights, extras)
    }

    /// Score each course with its own cards and gate count. Keep the third
    /// flight separate in the breakdown, even if it uses the same rewards.
    pub fn with_memory(
        [a, b, c]: [Trial; COURSES],
        current: &crate::Config,
        memory: &crate::Config,
    ) -> Self {
        let mut score = Self::for_trials(&[a, b], current.weights, current.extras);
        let old = Self::for_trials(&[c], memory.weights, memory.extras);
        let mean = |here: f64, earlier: f64| (2.0 * here + earlier) / 3.0;
        score.total = mean(score.total, old.total);
        score.completion = mean(score.completion, old.completion);
        score.progress = mean(score.progress, old.progress);
        score.hp = mean(score.hp, old.hp);
        score.simulated_ms += old.simulated_ms;
        let here = |v| mean(v, 0.0);
        let earned = &mut score.earned;
        earned.terms = Terms::from_values(earned.terms.values().map(here));
        earned.extras = earned.extras.map(|e| {
            Extras::from_values(e.values().map(here)).with_technique(e.technique().map(here))
        });
        earned.backtrack = here(earned.backtrack);
        earned.memory = Some(old.total / 3.0);
        score
    }

    pub fn for_trials<const N: usize>(
        trials: &[Trial; N],
        weights: Terms,
        extras: Option<Extras>,
    ) -> Self {
        const { assert!(N > 0) };
        let mean = |value: fn(&Trial) -> f64| mean_of(trials, &value);
        let completion = mean(|t| f64::from(t.finished));
        let progress = mean(|t| f64::from(t.progress));
        let hp = mean(|t| f64::from(t.hp));
        // Every cave of a scrolling plan has the same number of gates, so
        // their pooled share is the mean share. Add whole gates and divide
        // once. Adding rounded shares can split exact ties by cave order.
        let gates = |count: fn(Gates) -> usize| -> usize {
            trials.iter().filter_map(|t| t.gates).map(count).sum()
        };
        let available = gates(|g| g.total);
        let checkpoint = match available {
            0 => mean(|t| f64::from(t.checkpoint)),
            total => gates(|g| g.passed) as f64 / total as f64,
        };
        // A fixed practice cost independent of card direction. Pool integer
        // counts as for checkpoints, including in the final exam.
        let returns: u32 = trials.iter().map(|t| t.backtracked.count_ones()).sum();
        let backtrack = if available == 0 {
            0.0
        } else {
            -15.0 * (f64::from(returns) / available as f64)
        };
        // One terminal outcome per cave. The game reports furthest valid
        // progress and first checkpoint passages, even after a reversal.
        let terms = Terms {
            finish: weights.finish * 1000.0 * completion,
            progress: weights.progress * 500.0 * progress,
            checkpoint: weights.checkpoint * 200.0 * checkpoint,
            health: weights.health * 0.5 * mean(|t| if t.finished { f64::from(t.hp) } else { 0.0 }),
            time: weights.time * -0.0005 * mean(|t| f64::from(t.ms)),
            damage: weights.damage * -0.5 * (100.0 - hp),
            // Pip no longer turns. The term stays so that saved settings and
            // reports keep their eight values, and its multiplier does nothing.
            spin: 0.0,
            loss: weights.loss * -60.0 * mean(|t| f64::from(t.hp == 0)),
        };
        let extras = extras.map(|weights| weights.earned(|value| mean_of(trials, value)));
        let mut total = terms.values().iter().sum::<f64>() + backtrack;
        if let Some(extras) = extras {
            total += extras.all().sum::<f64>();
        }
        Self {
            total,
            earned: Earned {
                terms,
                extras,
                memory: None,
                backtrack,
            },
            completion,
            progress,
            hp,
            simulated_ms: trials.iter().map(|t| t.ms).sum(),
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Summary {
    best: f64,
    median: f64,
    completion: f64,
    progress: f64,
    mean_hp: f64,
    terms: Earned,
    simulated_ms: u32,
}

fn median(len: usize, at: impl Fn(usize) -> f64) -> f64 {
    (at((len - 1) / 2) + at(len / 2)) / 2.0
}

impl Summary {
    pub fn of_ranked(ranked: &[Candidate]) -> Self {
        let mean = |value: fn(&Score) -> f64| {
            ranked.iter().map(|p| value(&p.score)).sum::<f64>() / ranked.len() as f64
        };
        Self {
            best: ranked[0].score.total,
            median: median(ranked.len(), |i| ranked[i].score.total),
            completion: mean(|s| s.completion),
            progress: mean(|s| s.progress),
            mean_hp: mean(|s| s.hp),
            terms: ranked[0].score.earned,
            simulated_ms: ranked.iter().map(|p| p.score.simulated_ms).sum(),
        }
    }
}

#[derive(Default)]
pub(super) struct Outcomes {
    trials: usize,
    progress: f64,
    hp: u32,
    times: Vec<u32>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Stats {
    trials: usize,
    completion: f64,
    progress: f64,
    mean_hp: f64,
    median_ms: Option<f64>,
}

impl Outcomes {
    pub fn add(&mut self, trial: Trial) {
        self.trials += 1;
        self.progress += f64::from(trial.progress);
        self.hp += u32::from(trial.hp);
        if trial.finished {
            self.times.push(trial.ms);
        }
    }

    pub fn stats(mut self) -> Stats {
        let n = self.trials as f64;
        self.times.sort_unstable();
        Stats {
            trials: self.trials,
            completion: self.times.len() as f64 / n,
            progress: self.progress / n,
            mean_hp: f64::from(self.hp) / n,
            median_ms: (!self.times.is_empty())
                .then(|| median(self.times.len(), |i| f64::from(self.times[i]))),
        }
    }
}
