//! Matched checkpoint reward study. See docs/training/checkpoint-reward.md.
use crate::{flyer, Caves, Levels, Recording, Session};
use serde_json::json;
use std::io::Write;

fn plan(
    style: &str,
    screens: usize,
    seed: u32,
    cards: &str,
    base: u32,
    generations: usize,
) -> String {
    let (progress, finish, damage, jumpy, gates) = match cards {
        "explorer" => (0.3, 0.0, 0, 0, 0.0),
        "armour-hands" => (0.0, 0.0, 3, 1, 0.0),
        "explorer-finish" => (0.3, 0.2, 0, 0, 0.0),
        "explorer-gates" => (0.3, 0.0, 0, 0, 0.8),
        "warmup" => (0.3, 0.0, 3, 0, 0.0),
        _ => unreachable!(),
    };
    json!({
        "population": 64, "generations": generations, "visible": 0,
        "style": style, "preset": "balanced",
        "route": {"version": 4, "seed": seed, "screens": screens},
        "weights": {"finish": finish, "progress": progress, "checkpoint": gates + f64::from(base) / 10.0,
                    "damage": damage, "time": 0, "loss": 0, "spin": 0, "health": 0},
        "extras": {"jumpy": jumpy}
    }).to_string()
}

fn finish(run: &mut Session) {
    while run.generation < run.config.generations || run.exam.is_some() {
        run.advance(64);
    }
}

#[test]
#[ignore = "offline checkpoint reward comparison, one population per invocation"]
fn compare() {
    let i: u32 = std::env::var("POPULATION").unwrap().parse().unwrap();
    assert!(i < 16);
    let mut out = std::io::BufWriter::new(
        std::fs::File::create(
            std::path::Path::new(&std::env::var("RESULTS").unwrap()).join(format!("{i:02}.csv")),
        )
        .unwrap(),
    );
    writeln!(out,"population,style,screens,cards,tenths,generation,cave,passed,finished,progress,hp,ms,jumpy").unwrap();
    // Give each population enough prior generations to unlock all six screens.
    let warmup = plan("chamber", 2, 101301 + i, "warmup", 0, 20);
    let mut warm = Session::new(&warmup, 201301 + i).unwrap();
    finish(&mut warm);
    let saved = warm.checkpoint().unwrap();

    for (style, screens) in [("chamber", 2), ("gentle", 2), ("gentle", 6)] {
        let fresh = style == "chamber";
        let held = Caves::fresh(301301 + i);
        for cards in [
            "explorer",
            "armour-hands",
            "explorer-finish",
            "explorer-gates",
        ] {
            if fresh && cards != "explorer" {
                continue;
            }
            for base in 0..=3 {
                let config = plan(style, screens, 401301 + i, cards, base, 6);
                let mut run = if fresh {
                    Session::new(&config, 501301 + i)
                } else {
                    Session::continue_on(&saved, &config, 601301 + i)
                }
                .unwrap();

                run.advance(64);
                let first = run.parents[0].network();
                finish(&mut run);
                let mut levels = Levels::new();
                let mut fly = flyer(&run.config, &mut levels);
                for (generation, pilot) in [(1, first), (6, run.parents[0].network())] {
                    for cave in held {
                        let t = fly(&pilot, cave, style, Recording::None);
                        let gates = t.gates.unwrap();
                        assert_eq!(gates.total, screens - 1);
                        writeln!(out,"{i},{style},{screens},{cards},{base},{generation},{cave},{},{},{},{},{},{}",
                            gates.passed, u8::from(t.finished), t.progress, t.hp, t.ms, t.habits.jumpy).unwrap();
                    }
                }
                out.flush().unwrap();
            }
        }
    }
}
