//! Frozen pilots only. This module has no access to breeding or reward weights.

use dd_neural::Network;
use serde::Serialize;
use serde_json::Value;

use crate::evolution::{Caves, Pilot, COURSES, VALIDATE_EVERY};
use crate::game::{Recording, Trial};
use crate::score::{Outcomes, Stats};

type Play<'a> = dyn FnMut(&Network, u32, &str, Recording<'_>) -> Trial + 'a;

pub(super) struct Games<'a> {
    pub play: &'a mut Play<'a>,
    pub style: &'a str,
}

impl Games<'_> {
    pub fn batch(&mut self, pilot: &Network, seeds: [u32; COURSES]) -> [Trial; COURSES] {
        seeds.map(|seed| (self.play)(pilot, seed, self.style, Recording::None))
    }

    fn stats(&mut self, pilot: &Network, seeds: &[u32]) -> Stats {
        let mut outcomes = Outcomes::default();
        for &seed in seeds {
            outcomes.add((self.play)(pilot, seed, self.style, Recording::None));
        }
        outcomes.stats()
    }

    pub fn assess(&mut self, pilot: &Network, caves: &Caves) -> Assessment {
        let trial = (self.play)(pilot, caves.replay, self.style, Recording::Comparison);
        Assessment {
            run: Run {
                finished: trial.finished,
                checkpoint: trial.checkpoint,
                passed_checkpoints: trial.gates.map(|g| g.passed),
                checkpoint_count: trial.gates.map(|g| g.total),
                progress: trial.progress,
                hp: trial.hp,
                ms: trial.ms,
                tape: trial.tape.expect("recorded game must supply a tape"),
            },
            stats: self.stats(pilot, &caves.test),
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Run {
    finished: bool,
    checkpoint: bool,
    // Both only for scrolling caves, where `checkpoint` means all of them.
    #[serde(skip_serializing_if = "Option::is_none")]
    passed_checkpoints: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    checkpoint_count: Option<usize>,
    progress: f32,
    hp: u8,
    ms: u32,
    tape: Value,
}

pub(super) struct Assessment {
    run: Run,
    stats: Stats,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Comparison<'a> {
    seed: u32,
    early: &'a Run,
    latest: &'a Run,
    early_stats: &'a Stats,
    latest_stats: &'a Stats,
}

impl<'a> Comparison<'a> {
    pub fn new(seed: u32, early: &'a Assessment, latest: &'a Assessment) -> Self {
        Self {
            seed,
            early: &early.run,
            latest: &latest.run,
            early_stats: &early.stats,
            latest_stats: &latest.stats,
        }
    }
}

#[derive(Serialize)]
struct ChampionStats {
    generation: usize,
    stats: Stats,
}

#[derive(Serialize)]
pub(super) struct Validation {
    seeds: [u32; COURSES],
    initial: Stats,
    champions: Vec<ChampionStats>,
}

#[derive(Default)]
pub(super) struct Archive {
    pub initial: Vec<Pilot>,
    pub champions: Vec<(usize, Pilot)>,
    initial_results: Outcomes,
    champion_results: Vec<ChampionStats>,
}

impl Archive {
    // At most ten earlier champions and at least sixteen slots. Spread the
    // validation replays across the generation instead of one large pause.
    pub fn validate_slot(&mut self, games: &mut Games, seeds: [u32; COURSES], slot: usize) {
        for trial in games.batch(&self.initial[slot].network(), seeds) {
            self.initial_results.add(trial);
        }
        if let Some((generation, pilot)) = self.champions.get(slot) {
            self.champion_results.push(ChampionStats {
                generation: *generation,
                stats: games.stats(&pilot.network(), &seeds),
            });
        }
    }

    pub fn finish(
        &mut self,
        games: &mut Games,
        caves: &Caves,
        generation: usize,
        best: &Pilot,
    ) -> Option<Validation> {
        if generation == 1 {
            self.champions.push((generation, best.clone()));
            return None;
        }
        if generation % VALIDATE_EVERY != 0 {
            return None;
        }
        let seeds = caves.validation[generation / VALIDATE_EVERY - 1];
        self.champion_results.push(ChampionStats {
            generation,
            stats: games.stats(&best.network(), &seeds),
        });
        self.champions.push((generation, best.clone()));
        if generation / VALIDATE_EVERY == caves.validation.len() {
            self.initial.clear();
        }
        Some(Validation {
            seeds,
            initial: std::mem::take(&mut self.initial_results).stats(),
            champions: std::mem::take(&mut self.champion_results),
        })
    }
}
