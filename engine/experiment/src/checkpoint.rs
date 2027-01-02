//! Private Pip save v7. A small bounded header describes the exact number and
//! order of fixed-size records. Never persist game frames or recurrent state.

use dd_neural::Network;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::{
    game::{Chassis, CourseSection, PlanRoute},
    plan_object, Config, Extras, Pilot, Random, Session, Terms, USUAL_REWARD, VALIDATE_EVERY,
};

const MAGIC: &[u8; 4] = b"PIPS";
// Version 3 came with four jets, version 4 with 32 memory values and version 5
// with the first champion of a bot in later levels. A game that knows only an
// earlier version stops at this byte with a clear message, whatever the header holds.
// Version 6 uses two signed controls and a shorter weight record.
// Version 7 retires pilots trained on the shorter, fixed sensor fan.
const VERSION: u8 = 7;
const MAX_HEADER: usize = 2048;
const PILOT_BYTES: usize = (Network::PARAM_COUNT + 1) * size_of::<f32>();

// A later level can end with the bot's very first champion, after a complete
// save: this mark, one record and a checksum that also covers the save. The
// browser cuts it off when storage is full. As an f32 the mark is NaN, which no
// record can hold, so the end of a save never looks like it.
const FIRST_MARK: &[u8; 4] = b"P1\xff\xff";
const FIRST_BYTES: usize = FIRST_MARK.len() + PILOT_BYTES + 4;

// The package and rules together identify a compatible game build. Bump the
// relevant rule even for changes that leave every record the same length.
const GAME_BUILD: &str = concat!(env!("CARGO_PKG_NAME"), "@", env!("CARGO_PKG_VERSION"));
const RULES: Rules = Rules {
    motion: 9,
    input_order: 5,
    generator: 3,
    seed_schedule: 1,
    evolution: 1,
    cavern: None,
    rewards: 6,
    layout: 4,
    dimensions: [29, 24, 32, 12, 2],
    parameters: 6614,
};

// Pip uses motion 9. Motion 10 pairs the other
// chassis with their jet response, push and impact cost. An older reader
// rejects these rules before trying to read the new field.
//
// Rewards 7 added the extra rewards and more room for time. It marks only the
// plans that use them, so every other save stays exactly as rewards 6 wrote it.
// The brains are the same in both. A game that knows only 6 calls such a save
// incompatible instead of training on without a part of its plan.
fn rules_for(
    chassis: Chassis,
    route: Option<&PlanRoute>,
    weights: &Terms,
    extras: Option<&Extras>,
    waypoints: Option<bool>,
) -> Rules {
    let techniques = extras.is_some_and(|e| e.technique() != [0.0; 7]);
    let newer = extras.is_some() || weights.values()[Terms::TIME] > USUAL_REWARD;
    let generator = match route {
        None => 3,
        Some(PlanRoute::Screens(_)) => 4,
        Some(PlanRoute::Rooms(_)) => 5,
    };
    Rules {
        motion: if chassis.is_pip() { RULES.motion } else { 10 },
        generator,
        cavern: waypoints.map(|on| if on { 2 } else { 1 }),
        rewards: if techniques {
            8
        } else if newer {
            7
        } else {
            6
        },
        ..RULES
    }
}

// Every generator and every version of the rewards that `rules_for` can name.
const GENERATORS: [u8; 3] = [3, 4, 5];
const REWARDS: [u8; 3] = [6, 7, 8];
const INCOMPATIBLE_RULES: &str = "incompatible Pip checkpoint rules, input order or pilot layout";

#[derive(Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
struct Rules {
    motion: u8,
    input_order: u8,
    generator: u8,
    seed_schedule: u8,
    evolution: u8,
    /// Absent for the original room rules. Version 1 flies unassisted,
    /// version 2 fades intermediate targets during the first half of training.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    cavern: Option<u8>,
    rewards: u8,
    layout: u8,
    dimensions: [usize; 5],
    parameters: usize,
}

const _: () = {
    let layout = Network::LAYOUT;
    let [inputs, encoded, hidden, decoded, outputs] = RULES.dimensions;
    assert!(RULES.layout as u32 == layout.version);
    assert!(inputs == layout.inputs);
    assert!(encoded == layout.encoded);
    assert!(hidden == layout.hidden);
    assert!(decoded == layout.decoded);
    assert!(outputs == layout.outputs);
    assert!(RULES.parameters == Network::PARAM_COUNT);
};

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Header {
    build: String,
    rules: Rules,
    #[serde(default, skip_serializing_if = "Chassis::is_pip")]
    chassis: Chassis,
    seed: u32,
    random: u64,
    generation: usize,
    continued: bool,
    population: usize,
    generations: usize,
    visible: usize,
    style: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    sections: Option<Vec<CourseSection>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    route: Option<PlanRoute>,
    preset: String,
    // Preserve the actual multipliers, including the last bit and signed zero.
    weights: [u64; 8],
    #[serde(skip_serializing_if = "Option::is_none")]
    extras: Option<[u64; 12]>,
    #[serde(skip_serializing_if = "Option::is_none")]
    technique: Option<[u64; 7]>,
}

impl Header {
    // Compare the build and the rules before reading anything else. A newer game
    // can save a course that this one has no fields for, and the page explains
    // such a save only if it is called incompatible.
    fn parse(metadata: &[u8]) -> Result<Self, String> {
        let invalid = |e: String| format!("invalid checkpoint header: {e}");
        let raw: Value = serde_json::from_slice(metadata).map_err(|e| invalid(e.to_string()))?;
        if raw["build"].as_str().is_some_and(|b| b != GAME_BUILD) {
            return Err(format!(
                "incompatible Pip checkpoint build, expected {GAME_BUILD}"
            ));
        }
        if !raw["rules"].is_object() {
            return Err(invalid("rules must be an object".into()));
        }
        if raw["rules"].get("cavern").is_some_and(Value::is_null) {
            return Err(INCOMPATIBLE_RULES.into());
        }
        let known = Rules::deserialize(&raw["rules"]).is_ok_and(|rules| {
            let (generator, rewards, motion) = (rules.generator, rules.rewards, rules.motion);
            GENERATORS.contains(&generator)
                && matches!(motion, 9 | 10)
                && REWARDS.contains(&rewards)
                && (rules.cavern.is_none() || generator == 5 && matches!(rules.cavern, Some(1 | 2)))
                && rules
                    == Rules {
                        motion,
                        generator,
                        rewards,
                        cavern: rules.cavern,
                        ..RULES
                    }
        });
        if !known {
            return Err(INCOMPATIBLE_RULES.into());
        }
        plan_object(metadata).map_err(invalid)?;
        serde_json::from_slice(metadata).map_err(|e| invalid(e.to_string()))
    }

    fn config(&self) -> Result<Config, String> {
        let weights = Terms::from_values(self.weights.map(f64::from_bits));
        let extras = self
            .extras
            .map(|bits| Extras::from_values(bits.map(f64::from_bits)));
        let extras = match (extras, self.technique) {
            (Some(e), Some(bits)) if self.rules.rewards == 8 => {
                Some(e.with_technique(bits.map(f64::from_bits)))
            }
            (e, None) => e,
            _ => return Err(INCOMPATIBLE_RULES.into()),
        };
        let waypoints = self.rules.cavern.map(|version| version == 2);
        if self.rules
            != rules_for(
                self.chassis,
                self.route.as_ref(),
                &weights,
                extras.as_ref(),
                waypoints,
            )
        {
            return Err(INCOMPATIBLE_RULES.into());
        }
        Config {
            chassis: self.chassis,
            waypoints,
            population: self.population,
            generations: self.generations,
            visible: self.visible,
            style: self.style.clone(),
            sections: self.sections.clone(),
            route: self.route.clone(),
            preset: self.preset.clone(),
            weights,
            extras,
        }
        .validate()
    }

    fn needs_initial(&self) -> bool {
        self.generation / VALIDATE_EVERY < self.generations / VALIDATE_EVERY
    }

    // The current champion already leads the ranked population.
    fn older_champions(&self) -> impl Iterator<Item = usize> {
        (1..self.generation).filter(|&round| round == 1 || round % VALIDATE_EVERY == 0)
    }

    fn records(&self) -> usize {
        let extra = if !self.continued {
            0
        } else if self.needs_initial() {
            self.population // Slot zero also holds the previous plan's winner.
        } else {
            1
        };
        self.population + self.older_champions().count() + extra
    }
}

// FNV-1a detects accidental corruption, including mixed same-length saves.
fn checksum(bytes: &[u8]) -> u32 {
    checksum_from(0x811c_9dc5, bytes)
}

fn checksum_from(start: u32, bytes: &[u8]) -> u32 {
    bytes.iter().fold(start, |hash, &byte| {
        (hash ^ u32::from(byte)).wrapping_mul(0x0100_0193)
    })
}

// Called only on complete PILOT_BYTES chunks after checking the exact length.
fn values(record: &[u8]) -> (f32, impl Iterator<Item = f32> + '_) {
    let mut values = record
        .chunks_exact(4)
        .map(|s| f32::from_le_bytes(s.try_into().unwrap()));
    (values.next().unwrap(), values)
}

fn write_pilot(bytes: &mut Vec<u8>, pilot: &Pilot) {
    bytes.extend(pilot.sigma.to_le_bytes());
    for weight in &pilot.weights {
        bytes.extend(weight.to_le_bytes());
    }
}

fn read_pilots(records: &[u8]) -> impl Iterator<Item = Pilot> + '_ {
    records.chunks_exact(PILOT_BYTES).map(|record| {
        let (sigma, weights) = values(record);
        Pilot {
            weights: weights.collect(),
            sigma,
        }
    })
}

// Validate the entire save before exposing either slice. Inspection reads
// at most two winners. Only resume needs the full set of frozen pilots.
struct Checkpoint<'a> {
    header: Header,
    config: Config,
    ranked: &'a [u8],
    archive: &'a [u8],
    // The record after a complete later level, if the save still has it.
    kept_first: Option<&'a [u8]>,
}

impl<'a> Checkpoint<'a> {
    // The champion of the bot's very first generation. Never the winner of a later level.
    fn first_champion(&self) -> Option<&'a [u8]> {
        if self.header.continued {
            self.kept_first
        } else if self.header.generation == 1 {
            Some(&self.ranked[..PILOT_BYTES])
        } else {
            Some(&self.archive[..PILOT_BYTES])
        }
    }

    // The pilot that the winner is compared with: the winner of the previous
    // level, or in a bot's first level her champion of generation one.
    fn earlier(&self) -> Option<(&'static str, &'a [u8])> {
        let (kind, index) = if self.header.continued {
            // After the older champions, the previous level's winner is either
            // frozen initial slot zero or the sole remaining record.
            ("previous", self.header.older_champions().count())
        } else if self.header.generation > 1 {
            ("first", 0)
        } else {
            return None;
        };
        Some((kind, &self.archive[index * PILOT_BYTES..][..PILOT_BYTES]))
    }

    fn read(bytes: &'a [u8]) -> Result<Self, String> {
        let (prefix, rest) = bytes
            .split_first_chunk::<7>()
            .ok_or("truncated checkpoint")?;
        if &prefix[..4] != MAGIC {
            return Err("not a Pip checkpoint".into());
        }
        if prefix[4] != VERSION {
            return Err(format!(
                "unsupported Pip checkpoint version {}, expected {VERSION}",
                prefix[4]
            ));
        }
        let len = u16::from_le_bytes([prefix[5], prefix[6]]) as usize;
        if len > MAX_HEADER {
            return Err("checkpoint header too large".into());
        }
        let (metadata, rest) = rest
            .split_at_checked(len)
            .ok_or("truncated checkpoint header")?;
        let header = Header::parse(metadata)?;
        let config = header.config()?;
        if !(1..=config.generations).contains(&header.generation) {
            return Err("checkpoint generation out of range".into());
        }
        // Only validated population and generation bounds enter the size calculation.
        let wrong_length = "truncated checkpoint or unexpected trailing bytes";
        let (records, rest) = rest
            .split_at_checked(header.records() * PILOT_BYTES)
            .ok_or(wrong_length)?;
        let (sum, tail) = rest.split_first_chunk::<4>().ok_or(wrong_length)?;
        let save = &bytes[..bytes.len() - tail.len()];
        let total = checksum(&save[..save.len() - 4]);
        let mut intact = total == u32::from_le_bytes(*sum);
        let mut kept_first = None;
        if !tail.is_empty() {
            if !header.continued || tail.len() != FIRST_BYTES || !tail.starts_with(FIRST_MARK) {
                return Err(wrong_length.into());
            }
            let (marked, sum) = tail.split_last_chunk::<4>().unwrap();
            let start = checksum_from(total, &save[save.len() - 4..]);
            intact &= checksum_from(start, marked) == u32::from_le_bytes(*sum);
            kept_first = Some(&marked[FIRST_MARK.len()..]);
        }
        if !intact {
            return Err("checkpoint checksum mismatch".into());
        }
        for record in records.chunks_exact(PILOT_BYTES).chain(kept_first) {
            let (sigma, mut weights) = values(record);
            if !(Pilot::MIN_SIGMA..=Pilot::MAX_SIGMA).contains(&sigma) {
                return Err("checkpoint mutation strength out of range".into());
            }
            // dd-neural's finite arithmetic guarantee for layout 4.
            if !weights.all(|w| w.abs() <= 1e18) {
                return Err("checkpoint weight out of range".into());
            }
        }
        let (ranked, archive) = records.split_at(header.population * PILOT_BYTES);
        Ok(Self {
            header,
            config,
            ranked,
            archive,
            kept_first,
        })
    }
}

impl Session {
    /// Capture one complete generation. Keep the previous save until this
    /// result has been stored successfully for the same bot.
    pub fn checkpoint(&self) -> Result<Vec<u8>, String> {
        if self.generation == 0 || !self.current.is_empty() {
            return Err("checkpoint requires a complete generation".into());
        }
        let header = Header {
            build: GAME_BUILD.to_owned(),
            rules: rules_for(
                self.config.chassis,
                self.config.route.as_ref(),
                &self.config.weights,
                self.config.extras.as_ref(),
                self.config.waypoints,
            ),
            chassis: self.config.chassis,
            seed: self.caves.seed,
            random: self.random.0,
            generation: self.generation,
            continued: self.prior.is_some(),
            population: self.config.population,
            generations: self.config.generations,
            visible: self.config.visible,
            style: self.config.style.clone(),
            sections: self.config.sections.clone(),
            route: self.config.route.clone(),
            preset: self.config.preset.clone(),
            weights: self.config.weights.values().map(f64::to_bits),
            technique: self
                .config
                .extras
                .map(Extras::technique)
                .filter(|v| *v != [0.0; 7])
                .map(|v| v.map(f64::to_bits)),
            extras: self.config.extras.map(|e| e.values().map(f64::to_bits)),
        };
        let metadata = serde_json::to_vec(&header).map_err(|e| e.to_string())?;
        if metadata.len() > MAX_HEADER {
            return Err("checkpoint header too large".into());
        }
        let size = 7 + metadata.len() + header.records() * PILOT_BYTES + 4;
        let mut bytes = Vec::with_capacity(size + FIRST_BYTES);
        bytes.extend(MAGIC);
        bytes.push(VERSION);
        bytes.extend((metadata.len() as u16).to_le_bytes());
        bytes.extend(metadata);
        let mut write = |pilot: &Pilot| write_pilot(&mut bytes, pilot);
        for pilot in &self.parents {
            write(pilot);
        }
        for (round, pilot) in &self.archive.champions {
            if *round < self.generation {
                write(pilot);
            }
        }
        if let Some(prior) = &self.prior {
            if header.needs_initial() {
                for pilot in &self.archive.initial {
                    write(pilot);
                }
            } else {
                write(prior);
            }
        }
        let total = checksum(&bytes);
        bytes.extend(total.to_le_bytes());
        if let Some(first) = &self.first {
            let tail = bytes.len();
            bytes.extend(FIRST_MARK);
            write_pilot(&mut bytes, first);
            let sum = checksum_from(total, &bytes[tail - 4..]);
            bytes.extend(sum.to_le_bytes());
        }
        Ok(bytes)
    }

    /// Restore the same experiment at its saved boundary. A completed
    /// experiment stays complete. Comparisons are rebuilt lazily on demand.
    pub fn resume(bytes: &[u8]) -> Result<Self, String> {
        let Checkpoint {
            header,
            config,
            ranked,
            archive,
            kept_first,
        } = Checkpoint::read(bytes)?;
        let mut run = Self::start(config, header.seed);
        run.generation = header.generation;
        run.random = Random(header.random);
        run.parents = read_pilots(ranked).collect();
        run.first = kept_first.and_then(|record| read_pilots(record).next());
        let mut pilots = read_pilots(archive);
        for round in header.older_champions() {
            run.archive.champions.push((round, pilots.next().unwrap()));
        }
        if run.generation == 1 || run.generation % VALIDATE_EVERY == 0 {
            run.archive
                .champions
                .push((run.generation, run.parents[0].clone()));
        }
        if header.continued {
            if header.needs_initial() {
                run.archive.initial = pilots.collect();
                run.prior = Some(run.archive.initial[0].clone());
            } else {
                run.prior = Some(pilots.next().unwrap());
            }
        } else if header.needs_initial() {
            // A fresh run's original draw order follows from its seed alone.
            // Rebuilding it must never move the saved reproduction stream.
            let mut rng = Random::new(header.seed);
            run.archive.initial = (0..header.population)
                .map(|_| Pilot::fresh(&mut rng))
                .collect();
        }
        Ok(run)
    }

    /// Start a new plan with this bot's body and ranked population. The supplied seed
    /// chooses the new caves and draws. The old bytes remain untouched. The new
    /// level keeps a copy of the bot's very first champion, if this save has it.
    pub fn continue_on(bytes: &[u8], config_json: &str, seed: u32) -> Result<Self, String> {
        let config = Config::parse(config_json)?;
        let saved = Checkpoint::read(bytes)?;
        if config.chassis != saved.config.chassis {
            return Err("a trained bot cannot change its flight body".into());
        }
        let mut run = Self::start(config, seed);
        run.parents = read_pilots(saved.ranked).collect();
        run.first = saved
            .first_champion()
            .and_then(|record| read_pilots(record).next());
        run.prior = Some(run.parents[0].clone());
        Ok(run)
    }
}

mod brain;
mod changes;
mod inspection;
mod replay;

#[cfg(test)]
mod tests;
