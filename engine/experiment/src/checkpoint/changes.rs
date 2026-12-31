//! Compare a saved bot with the bot from before its training, in caves that neither has seen.
//! Everything follows from the save. Nothing here trains, scores or changes a bot.

use super::{read_pilots, Checkpoint, Session};
use crate::evolution::Caves;
use crate::game::{Recording, Trial};
use crate::score::{Earned, Score};
use crate::{flyer, Levels};
use serde::Serialize;

/// Seconds and HP are whole amounts, shares go from 0 to 1.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Measured {
    finished: bool,
    progress: f32,
    gates: usize,
    gate_count: usize,
    lost: u8,
    time: f64,
    near: f32,
    still: f32,
    up: f32,
    down: f32,
    left: f32,
    right: f32,
    jumpy: f32,
    middle: Option<f32>,
    detour: Option<f32>,
    high: Option<f32>,
    bobs: u32,
    missed: u32,
    back: u32,
}

impl Measured {
    fn of(trial: &Trial) -> Self {
        let habits = trial.habits;
        let [up, down, left, right] = habits.jets;
        let (gates, gate_count) = trial
            .gates
            .map_or((usize::from(trial.checkpoint), 1), |g| (g.passed, g.total));
        Self {
            finished: trial.finished,
            progress: trial.progress,
            gates,
            gate_count,
            lost: 100 - trial.hp,
            time: f64::from(trial.ms) / 1000.0,
            near: habits.near,
            still: habits.idle,
            up,
            down,
            left,
            right,
            jumpy: 0.0,
            middle: None,
            detour: None,
            high: None,
            bobs: 0,
            missed: 0,
            back: 0,
        }
    }
}

#[derive(Serialize)]
struct Changes {
    /// The winner of the previous level, or the first champion of a bot in its first one.
    from: &'static str,
    before: Vec<Measured>,
    after: Vec<Measured>,
    /// What each reward of this plan adds for the flights in `after`, as a mean per flight.
    earned: Earned,
}

impl Session {
    /// Return JSON with one measured flight per fresh cave, for the bot before
    /// this level and the bot as saved. Entry `i` of both lists is the same cave.
    pub fn measure_changes(bytes: &[u8]) -> Result<String, String> {
        let saved = Checkpoint::read(bytes)?;
        // After one generation a new bot's winner is all there is.
        let (from, before) = saved.earlier().unwrap_or(("first", saved.ranked));
        let mut levels = Levels::new();
        let mut play = flyer(&saved.config, &mut levels);
        let caves = Caves::fresh(saved.header.seed);
        let mut fly = |records| {
            let network = read_pilots(records).next().unwrap().network();
            caves.map(|seed| play(&network, seed, &saved.config.style, Recording::None))
        };
        let [before, after] = [before, saved.ranked].map(&mut fly);
        let score = Score::for_trials(&after, saved.config.weights, saved.config.extras);
        serde_json::to_string(&Changes {
            from,
            before: before.iter().map(Measured::of).collect(),
            after: after.iter().map(Measured::of).collect(),
            earned: score.earned,
        })
        .map_err(|e| e.to_string())
    }
}
