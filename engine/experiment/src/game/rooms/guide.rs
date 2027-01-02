//! A suggested line for the builder and the test pilot. Only a practice
//! example shows it. Cavern training uses the raw lane centres, not this guide.

use super::geometry::{cross, dot, length, offset, sub};
use super::{Level, Point};

/// Direction and distance from one point to another.
pub(in crate::game) fn towards(a: Point, b: Point) -> (Point, f32) {
    let d = sub(b, a);
    let len = length(d);
    (d.map(|v| v / len.max(1e-6)), len)
}

fn nearest(p: Point, a: Point, b: Point) -> Point {
    let d = sub(b, a);
    let t = (dot(sub(p, a), d) / dot(d, d)).clamp(0.0, 1.0);
    offset(a, d, t)
}

fn crosses(a: Point, b: Point, c: Point, d: Point) -> bool {
    // Count a crossing at a shared vertex just once.
    let side = |a, b, p| cross(sub(b, a), sub(p, a)) > 0.0;
    side(a, b, c) != side(a, b, d) && side(c, d, a) != side(c, d, b)
}

/// The middle of the way through. A spike can reach across it, so pass each
/// one halfway between its tip and whatever stands closest across from it.
pub(in crate::game) fn guide(level: &Level) -> Option<Vec<Point>> {
    let route: Vec<_> = level.route.iter().map(|p| ([p.x, p.y], p.s)).collect();
    let mut way = route.clone();
    for hazard in &level.hazards {
        let [base, tip, other] = hazard.shape;
        let foot = [(base[0] + other[0]) * 0.5, (base[1] + other[1]) * 0.5];
        let (out, _) = towards(foot, tip);
        // The gap that the way goes through. It crosses this one an odd number
        // of times, and one that only hides a pocket behind the spike twice.
        let crossings = |a: Point, b: Point| {
            let legs = route.windows(2);
            legs.filter(|ends| crosses(a, b, ends[0].0, ends[1].0))
                .count()
        };
        let through = crossings(foot, tip);
        let used =
            |p: &Point| dot(sub(*p, tip), out) > 0.1 && (through + crossings(tip, *p)) % 2 == 1;
        let across = level
            .walls
            .iter()
            .map(|wall| nearest(tip, wall.a, wall.b))
            .filter(used)
            .min_by(|a, b| towards(tip, *a).1.total_cmp(&towards(tip, *b).1))?;
        let (open, gap) = towards(tip, across);
        let clear = (gap * 0.5).min(3.0);
        let pass = offset(tip, open, clear);

        // The closest point of the way, in this room.
        let [west, east] = level.rooms[hazard.room].x;
        let (at, along, s) = route
            .windows(2)
            .filter(|ends| ends[0].0[0] >= west - 0.1 && ends[1].0[0] <= east + 0.1)
            .map(|ends| {
                let at = nearest(pass, ends[0].0, ends[1].0);
                let along = towards(ends[0].0, ends[1].0).0;
                (at, along, ends[0].1 + towards(ends[0].0, at).1.max(0.0))
            })
            .min_by(|a, b| towards(pass, a.0).1.total_cmp(&towards(pass, b.0).1))?;
        if through == 0 && towards(nearest(at, foot, tip), at).1 >= clear {
            continue;
        }
        let mut past = [-open[1], open[0]];
        if dot(past, along) < 0.0 {
            past = past.map(|v| -v);
        }
        let aside = |t| offset(pass, past, t);
        let mut detour = vec![(aside(-2.5), s - 2.5), (aside(2.5), s + 2.5)];
        for far in [s - 14.0, s + 14.0] {
            let bend = |&(_, at): &(Point, f32)| (far.min(s)..far.max(s)).contains(&at);
            if !way.iter().any(bend) {
                let Some(leg) = route
                    .windows(2)
                    .find(|leg| leg[0].1 < far && far <= leg[1].1)
                else {
                    continue;
                };
                let (from, to) = (leg[0], leg[1]);
                let (along, _) = towards(from.0, to.0);
                let t = far - from.1;
                detour.push((offset(from.0, along, t), far));
            }
        }
        // Skip a bend next to the spike, and one that passing it already cut.
        way.retain(|&([x, y], at)| {
            let onward = dot([x - pass[0], y - pass[1]], past) * (at - s) > 0.0;
            (at - s).abs() > if onward { 3.5 } else { 10.0 }
        });
        way.extend(detour);
        way.sort_by(|a, b| a.1.total_cmp(&b.1));
    }
    Some(way.into_iter().map(|p| p.0).collect())
}

/// A detour around a spike can cut a nearby inside corner. Offset the
/// closest point on that leg, leaving the route used for scoring alone.
pub(super) fn example_path(level: &Level) -> Option<Vec<Point>> {
    use crate::game::cave::RADIUS;
    let mut path = guide(level)?;
    for _ in 0..4 * super::MAX_ROOMS {
        let mut adjusted = false;
        'legs: for i in 1..path.len() {
            let (a, b) = (path[i - 1], path[i]);
            for wall in &level.walls {
                let (c, d) = (wall.a, wall.b);
                if (0..2).any(|k| {
                    a[k].max(b[k]) + RADIUS < c[k].min(d[k])
                        || a[k].min(b[k]) - RADIUS > c[k].max(d[k])
                }) {
                    continue;
                }
                let (at, rock) = [
                    (a, nearest(a, c, d)),
                    (b, nearest(b, c, d)),
                    (nearest(c, a, b), c),
                    (nearest(d, a, b), d),
                ]
                .into_iter()
                .min_by(|(p, q), (r, s)| length(sub(*p, *q)).total_cmp(&length(sub(*r, *s))))?;
                let (away, gap) = towards(rock, at);
                if gap >= RADIUS {
                    continue;
                }
                let clear = offset(rock, away, RADIUS + 0.3);
                if at == a || at == b {
                    path[if at == a { i - 1 } else { i }] = clear;
                } else {
                    path.insert(i, clear);
                }
                adjusted = true;
                break 'legs;
            }
        }
        if !adjusted {
            break;
        }
    }
    Some(path)
}
