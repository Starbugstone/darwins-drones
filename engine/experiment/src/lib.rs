//! Pip's local arcade cave experiment and fixed practice diagnostics.

#![forbid(unsafe_code)]

mod checkpoint;
mod evaluation;
mod evolution;
mod exam;
mod game;
mod sample;
mod score;
mod showcase;

use dd_neural::Network;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;

use evaluation::{Archive, Assessment, Comparison, Games, Validation};
use evolution::{next_pilot, Candidate, Caves, Origin, Pilot, Random, VALIDATE_EVERY};
use exam::Exam;
pub use game::fixtures::practice_fixtures;
use game::Recording;
pub use game::{preview_rooms, OfficialCave, OfficialFlight};
use sample::Sampling;
use score::{Extras, Score, Summary, Terms};
use showcase::{spread, Live, Shown};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Config {
    #[serde(default)]
    chassis: game::Chassis,
    #[serde(default = "default_population")]
    population: usize,
    generations: usize,
    #[serde(default = "default_visible")]
    visible: usize,
    style: String,
    sections: Option<Vec<game::CourseSection>>,
    route: Option<game::PlanRoute>,
    preset: String,
    #[serde(default)]
    weights: Terms,
    extras: Option<Extras>,
    /// Absent on older plans. Both settings use cavern sensors and gate distance.
    waypoints: Option<bool>,
}

/// The highest multiplier of every reward but time.
const USUAL_REWARD: f64 = 3.0;
/// Its base of half a point per second is small, so time needs more room.
const MAX_TIME: f64 = 10.0;

fn default_population() -> usize {
    256
}

fn default_visible() -> usize {
    12
}

// Serde accepts positional structs and treats explicit null as omission.
// Check the JSON shape for both new plans and saves, then deserialize from
// the original bytes so duplicate fields are still rejected.
fn plan_object(bytes: &[u8]) -> Result<Value, String> {
    let input: Value = serde_json::from_slice(bytes).map_err(|e| e.to_string())?;
    if !input.is_object() {
        return Err("plan must be an object".into());
    }
    if input.get("chassis").is_some_and(|v| !v.is_string()) {
        return Err("chassis must be a name".into());
    }
    if let Some(route) = input.get("route") {
        game::PlanRoute::check_shape(route)?;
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
    if input.get("waypoints").is_some_and(|v| !v.is_boolean()) {
        return Err("waypoints must be a boolean".into());
    }
    if input.get("extras").is_some_and(Value::is_null) {
        return Err("extras must be left out if there are none".into());
    }
    Ok(input)
}

impl Config {
    // Training is the only schedule with hints. A replay of those same pilots
    // uses the same generation, even after resuming from a checkpoint.
    fn prepare_training(&self, levels: &mut Levels, generation: usize, seeds: &[u32]) {
        if self.waypoints != Some(true)
            || self.weights.progress <= 0.0
            || generation * 2 >= self.generations
        {
            return;
        }
        let Some(game::PlanRoute::Rooms(plan)) = &self.route else {
            return;
        };
        let guidance = 1.0 - 2.0 * generation as f32 / self.generations as f32;
        for &seed in seeds {
            levels.entry(seed).or_insert_with(|| {
                let mut level = game::Level::build(&self.style, plan, seed);
                level.navigation = game::Navigation::Practice { guidance };
                level
            });
        }
    }

    fn parse(json: &str) -> Result<Self, String> {
        let plan = plan_object(json.as_bytes())?;
        for name in ["weights", "extras"] {
            if plan.get(name).is_some_and(|w| !w.is_object()) {
                return Err(format!("{name} must be an object"));
            }
        }
        let config: Self = serde_json::from_str(json).map_err(|e| e.to_string())?;
        config.validate()
    }

    fn validate(mut self) -> Result<Self, String> {
        if !(16..=1024).contains(&self.population) {
            return Err("population must be in 16..=1024".into());
        }
        if self.visible > self.population {
            return Err("visible must be in 0..=population".into());
        }
        if !(1..=100).contains(&self.generations) {
            return Err("generations must be in 1..=100".into());
        }
        let sections = self.sections.as_deref();
        let valid = match &self.route {
            Some(game::PlanRoute::Screens(route)) => {
                game::valid_route(&self.style, sections, route)
            }
            Some(game::PlanRoute::Rooms(plan)) => {
                sections.is_none() && game::valid_plan(&self.style, plan)
            }
            None => game::valid_course(&self.style, sections),
        };
        if self.waypoints.is_some()
            && !matches!(&self.route, Some(game::PlanRoute::Rooms(plan)) if plan.can_draw_cavern())
        {
            return Err("waypoints require a cavern or mystery room".into());
        }
        if !valid {
            return Err("invalid cave style, sections or route".into());
        }
        if !matches!(
            self.preset.as_str(),
            "balanced" | "speed" | "safety" | "precision"
        ) {
            return Err("unknown reward preset".into());
        }
        let usual = -3.0..=USUAL_REWARD;
        if !self.weights.values().iter().enumerate().all(|(i, w)| {
            usual.contains(w) || (i == Terms::TIME && (USUAL_REWARD..=MAX_TIME).contains(w))
        }) {
            return Err("reward multipliers must be in -3..=3, and time in -3..=10".into());
        }
        let extras = self.extras.take().and_then(Extras::used);
        if !extras.is_none_or(|e| e.all().all(|v| usual.contains(&v))) {
            return Err("extra rewards must be in -3..=3".into());
        }
        self.extras = extras;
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
    sample: Option<Live>,
    #[serde(skip_serializing_if = "Option::is_none")]
    summary: Option<Summary>,
    #[serde(skip_serializing_if = "Option::is_none")]
    comparison: Option<Comparison<'a>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    validation: Option<Validation>,
    /// The final exam, from the end of the last generation to its winner.
    #[serde(skip_serializing_if = "Option::is_none")]
    exam: Option<exam::Report>,
}

/// Caves made of rooms, by seed. They follow from the plan alone, so no save holds them.
/// Building one takes far longer than looking it up, and every pilot flies the same few.
type Levels = BTreeMap<u32, game::Level>;

/// Fly one trial of this plan. It holds its own copy, so a session can still change while it trains.
fn flyer<'a>(
    config: &Config,
    levels: &'a mut Levels,
) -> impl FnMut(&Network, u32, &str, Recording<'_>) -> game::Trial + 'a {
    let sections = config.sections.clone();
    let route = config.route.clone();
    let chassis = config.chassis;
    let legacy = config.waypoints.is_none();
    move |network, seed, style, record| {
        let craft = game::Craft { network, chassis };
        let sections = sections.as_deref();
        match &route {
            Some(game::PlanRoute::Screens(route)) => {
                game::trial_route(craft, seed, style, record, sections, route)
            }
            Some(game::PlanRoute::Rooms(plan)) => {
                let level = levels
                    .entry(seed)
                    .or_insert_with(|| game::Level::build(style, plan, seed));
                if legacy {
                    level.navigation = game::Navigation::Legacy;
                }
                game::play_level(craft, level, record)
            }
            None => game::trial_planned(craft, seed, style, record, sections),
        }
    }
}

/// A fixed-budget local experiment. All pilots and their weights stay private.
pub struct Session {
    config: Config,
    caves: Caves,
    levels: Levels,
    memories: Vec<Config>,
    memory_levels: Levels,
    random: Random,
    generation: usize,
    parents: Vec<Pilot>,
    current: Vec<Candidate>,
    archive: Archive,
    sampling: Sampling,
    shown: Vec<Shown>,
    early: Option<Assessment>,
    prior: Option<Pilot>,
    /// The champion of this bot's very first generation. Only a later level carries it.
    first: Option<Pilot>,
    /// Set from the end of the last generation until every candidate has flown.
    /// A restored session never has one, because its training was complete.
    exam: Option<Exam>,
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
            levels: Levels::new(),
            memories: Vec::new(),
            memory_levels: Levels::new(),
            random: Random::new(seed),
            generation: 0,
            parents: Vec::new(),
            current: Vec::with_capacity(config.population),
            archive: Archive::default(),
            sampling: Sampling::default(),
            shown: Vec::new(),
            early: None,
            prior: None,
            first: None,
            exam: None,
            config,
        }
    }

    /// The browser keeps these plans beside the checkpoint and reapplies them on resume.
    /// The saved generation fixes which plan comes next, even across a reload.
    pub fn set_memories(&mut self, plans: &[String]) -> Result<(), String> {
        if self.prior.is_none() || !self.current.is_empty() || plans.len() > 2 {
            return Err("expected up to two memories before a continued generation".into());
        }
        let mut memories = Vec::new();
        for plan in plans {
            let config = Config::parse(plan)?;
            if config.chassis != self.config.chassis || config.route.is_none() {
                return Err("memory requires a route and the same body".into());
            }
            memories.push(config);
        }
        self.memories = memories;
        Ok(())
    }

    /// Change the number of real first-course tracks from the next generation
    /// start. Zero defers comparisons until visibility returns or the final
    /// generation completes. Oversized requests are capped at this population.
    /// Single-room plans show the first slots. Scrolling plans spread the same
    /// number across the population, so two or more arrive with its last pilot.
    pub fn set_visible(&mut self, count: u32) {
        self.config.visible = (count as usize).min(self.config.population);
    }

    /// Opt in to group annotations and scrolling comparison events. A new or
    /// restored session starts with this display option off.
    pub fn enable_lead_events(&mut self) {
        self.sampling.record_lead = true;
    }

    /// Evaluate up to `count` training candidates, yielding at each generation
    /// boundary. A zero count or an exhausted budget only reports counters.
    ///
    /// The reply that ends the last generation is `done`, and its champion can be
    /// saved. The final exam follows: each further call flies one pilot through
    /// all its caves. The last of these calls puts the winner first and compares
    /// her again if she isn't that champion.
    pub fn advance(&mut self, count: u32) -> String {
        let mut levels = std::mem::take(&mut self.levels);
        let generation = self.generation;
        if let Some(seeds) = self.caves.training.get(generation) {
            self.config.prepare_training(&mut levels, generation, seeds);
        }
        let play = flyer(&self.config, &mut levels);
        let update = self.advance_recorded(count, play);
        if generation != self.generation {
            self.memory_levels.clear();
            // Only the replay and the tests use the same caves again.
            let Caves { replay, test, .. } = &self.caves;
            levels.retain(|seed, _| seed == replay || test.contains(seed));
        }
        self.levels = levels;
        update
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
            exam: self.exam.as_ref().map(Exam::report),
        };
        if count == 0 || (update.done && self.exam.is_none()) {
            return serde_json::to_string(&update).unwrap();
        }
        if let Some(mut exam) = self.exam.take() {
            let network = self.parents[exam.next()].network();
            let trials = self
                .caves
                .exam
                .map(|seed| (games.play)(&network, seed, games.style, Recording::None));
            exam.add(&trials, self.config.weights, self.config.extras);
            update.exam = Some(exam.report());
            if !exam.over() {
                self.exam = Some(exam);
                return serde_json::to_string(&update).unwrap();
            }
            let mut latest = None;
            if exam.crown(&mut self.parents) {
                update.validation = self.archive.replace_latest(
                    &mut games,
                    self.generation,
                    &self.parents[0],
                    exam.validation.take(),
                );
                let baseline = baseline(&self.prior, &self.archive, self.generation);
                if baseline.is_none() {
                    // The only generation there was has a new champion, who plays both roles.
                    self.early = None;
                }
                update.comparison = Some(compare(
                    &mut games,
                    &self.caves,
                    baseline,
                    &self.parents[0],
                    (&mut self.early, &mut latest),
                    self.sampling.record_lead && self.config.route.is_some(),
                ));
            }
            return serde_json::to_string(&update).unwrap();
        }

        let round = self.generation + 1;
        let memory = self
            .memories
            .get(self.generation % self.memories.len().max(1));
        let mut revisit = memory.map(|plan| flyer(plan, &mut self.memory_levels));
        let scrolling = self.config.route.is_some();
        let take = (count as usize).min(population - self.current.len());
        for _ in 0..take {
            let slot = self.current.len();
            let pilot = next_pilot(&self.parents, population, slot, &mut self.random);
            let network = pilot.network();
            if slot == 0 {
                self.sampling.visible = self.config.visible;
            }
            let visible = self.sampling.visible;
            let live = if scrolling {
                spread(slot, population, visible)
            } else {
                slot < visible
            };
            if live && scrolling {
                self.shown.push(Shown {
                    slot,
                    origin: Origin::of(&self.parents, population, slot),
                });
            }
            let seeds = self.caves.training[self.generation];
            let trials = std::array::from_fn(|i| {
                if let (2, Some(plan), Some(fly)) = (i, memory, &mut revisit) {
                    return fly(&network, seeds[i], &plan.style, Recording::None);
                }
                if i == 0 && live {
                    let trial = (games.play)(
                        &network,
                        seeds[i],
                        games.style,
                        Recording::Live(&mut self.sampling),
                    );
                    update.sample = self.sampling.finish(round).map(|sample| Live {
                        sample,
                        pilots: std::mem::take(&mut self.shown),
                    });
                    trial
                } else {
                    (games.play)(&network, seeds[i], games.style, Recording::None)
                }
            });
            let score = match memory {
                Some(plan) => Score::with_memory(trials, &self.config, plan),
                None => Score::new(&trials, self.config.weights, self.config.extras),
            };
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
        let mut latest = None;
        if self.sampling.visible > 0 || update.done {
            update.comparison = Some(compare(
                &mut games,
                &self.caves,
                baseline(&self.prior, &self.archive, round),
                best,
                (&mut self.early, &mut latest),
                self.sampling.record_lead && self.config.route.is_some(),
            ));
        } else {
            // Release any cached tape. The archive still retains round one.
            self.early = None;
        }
        update.validation = self.archive.finish(&mut games, &self.caves, round, best);
        if update.done {
            let exam = Exam::new(update.validation.clone());
            update.exam = Some(self.exam.insert(exam).report());
        }
        serde_json::to_string(&update).unwrap()
    }
}

/// The pilot that a champion is compared with: the winner of the previous plan
/// after `continue_on`, otherwise the champion of generation 1. That one has
/// nobody to be compared with.
fn baseline<'a>(
    prior: &'a Option<Pilot>,
    archive: &'a Archive,
    generation: usize,
) -> Option<&'a Pilot> {
    prior.as_ref().or_else(|| {
        let first = archive.champions.first().filter(|_| generation > 1);
        first.map(|(_, pilot)| pilot)
    })
}

/// Fly the champion and the pilot she is compared with. `early` keeps the
/// latter's flight for the next generation. After a hidden start or a resume
/// it's empty, and the frozen winner flies again.
fn compare<'a>(
    games: &mut Games,
    caves: &Caves,
    baseline: Option<&Pilot>,
    best: &Pilot,
    (early, latest): (&'a mut Option<Assessment>, &'a mut Option<Assessment>),
    record_lead: bool,
) -> Comparison<'a> {
    *latest = baseline.map(|_| games.assess(&best.network(), caves, record_lead));
    let early = early.get_or_insert_with(|| {
        let pilot = baseline.unwrap_or(best);
        games.assess(&pilot.network(), caves, record_lead && latest.is_none())
    });
    Comparison::new(caves.replay, early, latest.as_ref().unwrap_or(early))
}

#[cfg(test)]
mod tests;
