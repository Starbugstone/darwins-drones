//! Pip's local arcade cave experiment and fixed practice diagnostics.

#![forbid(unsafe_code)]

mod checkpoint;
mod evaluation;
mod evolution;
mod game;
mod sample;
mod score;

use dd_neural::Network;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use evaluation::{Archive, Assessment, Comparison, Games, Validation};
use evolution::{next_pilot, Candidate, Caves, Pilot, Random, VALIDATE_EVERY};
pub use game::fixtures::practice_fixtures;
use game::Recording;
use sample::{Sample, Sampling};
use score::{Score, Summary, Terms};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Config {
    #[serde(default = "default_population")]
    population: usize,
    generations: usize,
    #[serde(default = "default_visible")]
    visible: usize,
    style: String,
    sections: Option<Vec<game::CourseSection>>,
    preset: String,
    #[serde(default)]
    weights: Terms,
}

fn default_population() -> usize {
    256
}

fn default_visible() -> usize {
    12
}

impl Config {
    fn parse(json: &str) -> Result<Self, String> {
        // Serde also accepts positional arrays for structs. The worker's
        // contract only accepts named objects, including for partial edits.
        let input: Value = serde_json::from_str(json).map_err(|e| e.to_string())?;
        if !input.is_object() || input.get("weights").is_some_and(|w| !w.is_object()) {
            return Err("config and weights must be objects".into());
        }
        if let Some(sections) = input.get("sections") {
            let named_section = |part: &Value| {
                part.as_object()
                    .is_some_and(|fields| fields.values().all(Value::is_string))
            };
            if !sections
                .as_array()
                .is_some_and(|items| items.iter().all(named_section))
            {
                return Err("sections must be objects with string choices".into());
            }
        }
        let config: Self = serde_json::from_value(input).map_err(|e| e.to_string())?;
        config.validate()
    }

    fn validate(self) -> Result<Self, String> {
        if !(16..=1024).contains(&self.population) {
            return Err("population must be in 16..=1024".into());
        }
        if self.visible > self.population {
            return Err("visible must be in 0..=population".into());
        }
        if !(1..=100).contains(&self.generations) {
            return Err("generations must be in 1..=100".into());
        }
        if !game::valid_course(&self.style, self.sections.as_deref()) {
            return Err("invalid cave style or sections".into());
        }
        if !matches!(
            self.preset.as_str(),
            "balanced" | "speed" | "safety" | "precision"
        ) {
            return Err("unknown reward preset".into());
        }
        if !self
            .weights
            .values()
            .iter()
            .all(|w| (-3.0..=3.0).contains(w))
        {
            return Err("reward multipliers must be in -3..=3".into());
        }
        Ok(self)
    }
}

#[derive(Serialize)]
struct Update<'a> {
    generation: usize,
    evaluated: usize,
    population: usize,
    done: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    sample: Option<Sample>,
    #[serde(skip_serializing_if = "Option::is_none")]
    summary: Option<Summary>,
    #[serde(skip_serializing_if = "Option::is_none")]
    comparison: Option<Comparison<'a>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    validation: Option<Validation>,
}

/// A fixed-budget local experiment. All pilots and their weights stay private.
pub struct Session {
    config: Config,
    caves: Caves,
    random: Random,
    generation: usize,
    parents: Vec<Pilot>,
    current: Vec<Candidate>,
    archive: Archive,
    sampling: Sampling,
    early: Option<Assessment>,
    prior: Option<Pilot>,
}

impl Session {
    /// Parse the game's config and choose the cave schedule. The seed fixes
    /// the initial population independently of rewards, style and budget.
    pub fn new(config_json: &str, seed: u32) -> Result<Self, String> {
        Ok(Self::start(Config::parse(config_json)?, seed))
    }

    fn start(config: Config, seed: u32) -> Self {
        Self {
            caves: Caves::new(seed, config.generations),
            random: Random::new(seed),
            generation: 0,
            parents: Vec::new(),
            current: Vec::with_capacity(config.population),
            archive: Archive::default(),
            sampling: Sampling::default(),
            early: None,
            prior: None,
            config,
        }
    }

    /// Change the number of real first-course tracks from the next generation
    /// start. Zero defers comparisons until visibility returns or the final
    /// generation completes. Oversized requests are capped at this population.
    pub fn set_visible(&mut self, count: u32) {
        self.config.visible = (count as usize).min(self.config.population);
    }

    /// Evaluate up to `count` training candidates, yielding at each generation
    /// boundary. A zero count or an exhausted budget only reports counters.
    pub fn advance(&mut self, count: u32) -> String {
        let sections = self.config.sections.clone();
        self.advance_recorded(count, |network, seed, style, record| {
            game::trial_planned(network, seed, style, record, sections.as_deref())
        })
    }

    fn advance_recorded(
        &mut self,
        count: u32,
        mut play: impl FnMut(&Network, u32, &str, Recording<'_>) -> game::Trial,
    ) -> String {
        let mut games = Games {
            play: &mut play,
            style: &self.config.style,
        };
        let population = self.config.population;
        let mut update = Update {
            generation: self.generation,
            evaluated: self.current.len(),
            population,
            done: self.generation == self.config.generations,
            sample: None,
            summary: None,
            comparison: None,
            validation: None,
        };
        if update.done || count == 0 {
            return serde_json::to_string(&update).unwrap();
        }

        let round = self.generation + 1;
        let take = (count as usize).min(population - self.current.len());
        for _ in 0..take {
            let slot = self.current.len();
            let pilot = next_pilot(&self.parents, population, slot, &mut self.random);
            let network = pilot.network();
            if slot == 0 {
                self.sampling.visible = self.config.visible;
            }
            let seeds = self.caves.training[self.generation];
            let trials = std::array::from_fn(|i| {
                if i == 0 && slot < self.sampling.visible {
                    let trial = (games.play)(
                        &network,
                        seeds[i],
                        games.style,
                        Recording::Live(&mut self.sampling),
                    );
                    update.sample = self.sampling.finish(round);
                    trial
                } else {
                    (games.play)(&network, seeds[i], games.style, Recording::None)
                }
            });
            let score = Score::new(&trials, self.config.weights);
            if round == 1 && self.config.generations >= VALIDATE_EVERY {
                self.archive.initial.push(pilot.clone());
            }
            self.current.push(Candidate { pilot, score });
            if round % VALIDATE_EVERY == 0 {
                let seeds = self.caves.validation[round / VALIDATE_EVERY - 1];
                self.archive.validate_slot(&mut games, seeds, slot);
            }
        }
        update.evaluated = self.current.len();
        if update.evaluated < population {
            return serde_json::to_string(&update).unwrap();
        }

        // Stable ties keep the earlier slot. No pilot from the unfinished
        // generation can parent a later slot or change the shared cave set.
        self.current
            .sort_by(|a, b| b.score.total.total_cmp(&a.score.total));
        update.summary = Some(Summary::of_ranked(&self.current));
        self.parents.clear();
        self.parents.extend(self.current.drain(..).map(|c| c.pilot));
        self.generation = round;
        update.generation = round;
        update.evaluated = 0;
        update.done = round == self.config.generations;

        let best = &self.parents[0];
        let latest;
        if self.sampling.visible > 0 || update.done {
            latest = (round > 1 || self.prior.is_some())
                .then(|| games.assess(&best.network(), &self.caves));
            // After a hidden start or resume, rebuild from the frozen winner.
            // A continued plan always uses its previous winner instead.
            let early = self.early.get_or_insert_with(|| {
                let baseline = self
                    .prior
                    .as_ref()
                    .or_else(|| self.archive.champions.first().map(|(_, pilot)| pilot))
                    .unwrap_or(best);
                games.assess(&baseline.network(), &self.caves)
            });
            update.comparison = Some(Comparison::new(
                self.caves.replay,
                early,
                latest.as_ref().unwrap_or(early),
            ));
        } else {
            // Release any cached tape. The archive still retains round one.
            self.early = None;
        }
        update.validation = self.archive.finish(&mut games, &self.caves, round, best);
        serde_json::to_string(&update).unwrap()
    }
}

#[cfg(test)]
mod tests;
