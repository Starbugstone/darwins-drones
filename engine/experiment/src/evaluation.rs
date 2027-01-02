//! Frozen pilots only. This module has no access to breeding or reward weights.

use dd_neural::Network;
use serde::Serialize;
use serde_json::Value;

use crate::evolution::{Caves, Pilot, COURSES, VALIDATE_EVERY};
use crate::game::{FlightEvent, Recording, Trial};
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

    pub fn assess(&mut self, pilot: &Network, caves: &Caves, record_lead: bool) -> Assessment {
        let mut lead_events = Vec::new();
        let recording = if record_lead {
            Recording::LeadComparison(&mut lead_events)
        } else {
            Recording::Comparison
        };
        Assessment {
            trial: (self.play)(pilot, caves.replay, self.style, recording),
            lead_events,
            stats: self.stats(pilot, &caves.test),
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Run<'a> {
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
    #[serde(skip_serializing_if = "Option::is_none")]
    deadline_ms: Option<u32>,
    tape: Tape<'a>,
}

// The first champion can play both roles in one comparison. Borrow that
// one recording twice, adding annotations only to the latest side.
#[derive(Serialize)]
#[serde(untagged)]
enum Tape<'a> {
    Plain(&'a Value),
    Annotated {
        #[serde(flatten)]
        tape: &'a Value,
        #[serde(rename = "leadEvents")]
        events: &'a [FlightEvent],
    },
}

pub(super) struct Assessment {
    trial: Trial,
    lead_events: Vec<FlightEvent>,
    stats: Stats,
}

impl Assessment {
    fn run(&self, latest: bool) -> Run<'_> {
        let trial = &self.trial;
        let tape = trial
            .tape
            .as_ref()
            .expect("recorded game must supply a tape");
        Run {
            finished: trial.finished,
            checkpoint: trial.checkpoint,
            passed_checkpoints: trial.gates.map(|g| g.passed),
            checkpoint_count: trial.gates.map(|g| g.total),
            progress: trial.progress,
            hp: trial.hp,
            ms: trial.ms,
            deadline_ms: trial.deadline_ms(),
            tape: if latest && !self.lead_events.is_empty() {
                Tape::Annotated {
                    tape,
                    events: &self.lead_events,
                }
            } else {
                Tape::Plain(tape)
            },
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Comparison<'a> {
    seed: u32,
    early: Run<'a>,
    latest: Run<'a>,
    early_stats: &'a Stats,
    latest_stats: &'a Stats,
}

impl<'a> Comparison<'a> {
    pub fn new(seed: u32, early: &'a Assessment, latest: &'a Assessment) -> Self {
        Self {
            seed,
            early: early.run(false),
            latest: latest.run(true),
            early_stats: &early.stats,
            latest_stats: &latest.stats,
        }
    }
}

/// Another pilot's flight and test results in the same caves as a comparison.
#[derive(Serialize)]
pub(super) struct Flown<'a> {
    run: Run<'a>,
    stats: &'a Stats,
}

impl<'a> Flown<'a> {
    pub fn new(assessment: &'a Assessment) -> Self {
        Self {
            run: assessment.run(false),
            stats: &assessment.stats,
        }
    }
}

#[derive(Clone, Serialize)]
struct ChampionStats {
    generation: usize,
    stats: Stats,
}

#[derive(Clone, Serialize)]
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

    /// The final exam put another pilot first. If this generation's champion is
    /// kept here, she takes that place and flies the same validation caves.
    pub fn replace_latest(
        &mut self,
        games: &mut Games,
        generation: usize,
        best: &Pilot,
        validation: Option<Validation>,
    ) -> Option<Validation> {
        let (_, champion) =
            (self.champions.last_mut()).filter(|(round, _)| *round == generation)?;
        *champion = best.clone();
        let mut validation = validation?;
        let latest = validation.champions.last_mut()?;
        latest.stats = games.stats(&best.network(), &validation.seeds);
        Some(validation)
    }
}
