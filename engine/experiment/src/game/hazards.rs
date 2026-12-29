//! A natural obstacle is one inward point between two existing wall knots.
//! Markers name those exact three x coordinates. The artwork can follow the
//! outline without creating a second set of edges that only look solid.

use super::cave::Cave;
use super::sections::{boundary, CourseSection};
use serde::Serialize;

pub(super) const HAZARDS: [&str; 3] = ["ice", "magma", "thorns"];

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub(super) struct Hazard {
    pub kind: &'static str,
    pub side: &'static str,
    pub start: f32,
    pub tip: f32,
    pub end: f32,
}

impl Cave {
    pub(super) fn add_hazards(
        &mut self,
        count: usize,
        sections: Option<&[CourseSection]>,
        mut draw: impl FnMut(f32) -> f32,
    ) {
        let featured = draw(count as f32) as usize;
        for i in 0..count {
            // Fixed draw order keeps later choices stable when editing.
            let extra = draw(1.0) < 0.3;
            let rolled = HAZARDS[draw(HAZARDS.len() as f32) as usize];
            let hanging = draw(1.0) < 0.5;
            let position = draw(1.0);
            let fraction = 0.4 + draw(0.06);
            let choice = match sections {
                Some(parts) => parts[i].hazard.as_deref().unwrap_or("none"),
                None if i == featured || extra => "random",
                None => "none",
            };
            let choice = if choice == "random" { rolled } else { choice };
            self.hazards[i] = self.place_hazard(
                boundary(i, count)..boundary(i + 1, count),
                choice,
                hanging,
                position,
                fraction,
            );
        }
    }

    pub(super) fn place_hazard(
        &mut self,
        section: std::ops::Range<usize>,
        choice: &str,
        hanging: bool,
        position: f32,
        fraction: f32,
    ) -> Option<Hazard> {
        let first = section.start;
        let last = section.end;
        let (kind, side) = match choice {
            "none" => return None,
            "ice" => ("ice", "roof"),
            "magma" => ("magma", "floor"),
            "thorns" => ("thorns", if hanging { "roof" } else { "floor" }),
            _ => unreachable!("validated section hazard"),
        };
        let preferred = (first + 1) as f32 + (last - first - 2) as f32 * position;
        let (wall, opposite, sign) = if side == "floor" {
            (&mut self.floor, &self.roof, 1.0)
        } else {
            (&mut self.roof, &self.floor, -1.0)
        };

        // Prefer a distinct peak visible above both neighbours, then a
        // deeper notch near the rolled location. Never move a join.
        let mut best = f32::NEG_INFINITY;
        let mut tip = first + 1;
        let mut depth = 0.0;
        for k in first + 1..last {
            // Keep 3 clear for Pip's 2.5 bubble across every pair of
            // spans, including the previous section's obstacle.
            let room = |y: f32| (y - wall[k]) * sign;
            let wanted = (room(opposite[k]) * fraction).min(6.5);
            let reach = opposite[k - 2..=k + 2]
                .iter()
                .fold(wanted, |limit, &y| limit.min(room(y) - 3.0));
            let neighbour = (wall[k - 1] * sign).max(wall[k + 1] * sign);
            let relief = wall[k] * sign + reach - neighbour;
            let score = relief.min(2.0) + reach * 0.4 - (k as f32 - preferred).abs() * 0.1;
            if score > best {
                best = score;
                tip = k;
                depth = reach;
            }
        }
        debug_assert!(depth > 0.0);
        wall[tip] += sign * depth;
        let step = self.spacing();
        Some(Hazard {
            kind,
            side,
            start: (tip - 1) as f32 * step,
            tip: tip as f32 * step,
            end: (tip + 1) as f32 * step,
        })
    }
}
