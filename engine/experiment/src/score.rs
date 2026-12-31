use serde::{Deserialize, Serialize};

use crate::evolution::{Candidate, COURSES};
use crate::game::{Gates, Trial};

// The same eight names describe the user's multipliers and the resulting
// signed contributions. Only the former default to one on input.
#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(default, deny_unknown_fields)]
pub(super) struct Terms {
    finish: f64,
    progress: f64,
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

/// Twelve more rewards, for how Pip flies. A plan leaves out the ones at zero,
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

    /// Nothing when every value is zero, so such a plan is the same as one without them.
    pub fn used(self) -> Option<Self> {
        self.values().iter().any(|&v| v != 0.0).then_some(self)
    }
}

/// What each reward added to a score. The extra ones appear only if the plan uses them.
#[derive(Clone, Copy, Serialize)]
pub(super) struct Earned {
    #[serde(flatten)]
    terms: Terms,
    #[serde(flatten)]
    extras: Option<Extras>,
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

    pub fn for_trials<const N: usize>(
        trials: &[Trial; N],
        weights: Terms,
        extras: Option<Extras>,
    ) -> Self {
        const { assert!(N > 0) };
        let mean = |value: fn(&Trial) -> f64| trials.iter().map(value).sum::<f64>() / N as f64;
        let completion = mean(|t| f64::from(t.finished));
        let progress = mean(|t| f64::from(t.progress));
        let hp = mean(|t| f64::from(t.hp));
        // Every cave of a scrolling plan has the same number of gates, so
        // their pooled share is the mean share. Add whole gates and divide
        // once. Adding rounded shares can split exact ties by cave order.
        let gates = |count: fn(Gates) -> usize| -> usize {
            trials.iter().filter_map(|t| t.gates).map(count).sum()
        };
        let checkpoint = match gates(|g| g.total) {
            0 => mean(|t| f64::from(t.checkpoint)),
            total => gates(|g| g.passed) as f64 / total as f64,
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
        let extras = extras.map(|_| Extras::default());
        let mut total = terms.values().iter().sum();
        if let Some(extras) = extras {
            total += extras.values().iter().sum::<f64>();
        }
        Self {
            total,
            earned: Earned { terms, extras },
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
