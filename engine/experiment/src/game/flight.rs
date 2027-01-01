//! Flight through caves made of rooms. Walls, island rims and moving
//! obstacles are the same objects that the game draws. Contacts and look
//! lines use the same integer clock, however often the game records a frame.

mod geometry;
mod sight;
#[cfg(test)]
mod tests;

use super::rooms::{Face, Level, Mover, OFFICIAL_ROOMS};
use super::{Jets, Pip, RADIUS};
use geometry::{Capsule, Hit, Point};

const CELL: f64 = super::rooms::CELL as f64;
const MOVERS: usize = OFFICIAL_ROOMS; // At most one in each room.
const FACES: usize = 4;
type Contacts = [bool; FACES + MOVERS];

fn shape(mover: &Mover, offset: Point) -> Capsule {
    Capsule {
        a: Point::from(mover.a) + offset,
        b: Point::from(mover.b) + offset,
        r: mover.r.into(),
    }
}

#[derive(Clone, Copy)]
struct Contact {
    index: usize,
    body: Capsule,
    speed: Point,
    hit: Hit,
}

// A single projected slide can run into a second face. Keep the first
// face clear as well, including where a shutter joins its own wall.
impl Contact {
    fn constrain(self, velocity: Point, previous: Self) -> Point {
        let n = previous.hit.normal;
        let into = (previous.speed - velocity).dot(n);
        if into <= 0.0 {
            return velocity;
        }
        let along = Point(-self.hit.normal.1, self.hit.normal.0);
        let width = along.dot(n);
        if width.abs() < 1e-8 {
            return self.speed;
        }
        velocity + along * (into / width)
    }
}

struct Sweep {
    first: Option<Contact>,
    touching: Contacts,
    end: Point,
}

impl Sweep {
    fn find(
        level: &Level,
        tick: u32,
        p: Point,
        d: Point,
        remaining: f64,
        active: &Contacts,
    ) -> Self {
        let end = p + d;
        let mut sweep = Self {
            first: None,
            touching: [false; FACES + MOVERS],
            end,
        };
        // Even a perfectly tangent slide can round into the rock at the
        // far end of a cave. Track the supporting normals at the endpoint.
        let tolerance = (p.0.max(p.1) + 2.0) * f64::from(f32::EPSILON);
        let rounding = end.rounded() - end;
        let mut normals: Option<(Point, Point)> = None;
        let mut rounds_inside = false;
        let visit = |index: usize, body: Capsule, speed: Point| {
            let relative = d - speed * remaining;
            if let Some(hit) = body.cast(p, relative) {
                if hit.normal.dot(relative) < -1e-10
                    && sweep.first.is_none_or(|first| hit.t < first.hit.t)
                {
                    sweep.first = Some(Contact {
                        index,
                        body,
                        speed,
                        hit,
                    });
                }
            }
            if sweep.first.is_some() {
                return;
            }
            let gap = body.separation(p + relative);
            let near = body.r + 2.0 * tolerance;
            if gap.squared() <= near * near {
                sweep.touching[index] |= gap.squared() <= body.r * body.r
                    || (active[index] && body.separation(p).squared() <= near * near);
                rounds_inside |= (gap + rounding).squared() < body.r * body.r;
                let n = gap * (1.0 / gap.squared().sqrt());
                let (first, last) = normals.get_or_insert((n, n));
                if first.dot(n) < first.dot(*last) {
                    *last = n;
                }
            }
        };
        Self::nearby(level, tick, p, d, remaining, tolerance, visit);

        if let Some(contact) = sweep.first {
            // End flags calculated before finding the hit are speculative.
            // Only keep prior contacts that lasted all the way to the hit,
            // including those a second collision at the same time may use.
            sweep.touching = *active;
            if contact.hit.t > 0.0 && active.contains(&true) {
                sweep.touching.fill(false);
                let keep = |index: usize, body: Capsule, speed: Point| {
                    if !active[index] || sweep.touching[index] {
                        return;
                    }
                    // Across a bend, adjacent edges of the same face can
                    // share a slide. A different wall facing the same way
                    // cannot. Each mover already has its own index.
                    if index == contact.index && index < FACES {
                        let ends = [contact.body.a, contact.body.b];
                        if !ends.contains(&body.a) && !ends.contains(&body.b) {
                            return;
                        }
                    }
                    // A padded capsule is convex. If both endpoints of
                    // this straight relative path touch, there was no gap.
                    let at = p + (d - speed * remaining) * contact.hit.t;
                    let near = body.r + 2.0 * tolerance;
                    sweep.touching[index] = body.separation(p).squared() <= near * near
                        && body.separation(at).squared() <= near * near;
                };
                Self::nearby(level, tick, p, d, remaining, tolerance, keep);
            }
        } else if rounds_inside {
            // Correct along the bisector so both faces get one rounding
            // unit of clearance. Room openings exclude opposing pinches.
            if let Some((a, b)) = normals {
                sweep.end = end + (a + b) * (tolerance / (1.0 + a.dot(b)));
            }
        }
        sweep
    }

    fn nearby(
        level: &Level,
        tick: u32,
        p: Point,
        d: Point,
        remaining: f64,
        tolerance: f64,
        mut visit: impl FnMut(usize, Capsule, Point),
    ) {
        let radius = f64::from(RADIUS);
        let mut check = |index: usize, mut body: Capsule, speed: Point| {
            body.r += radius;
            let relative = d - speed * remaining;
            if body.near(p, relative.0.abs().max(relative.1.abs()) + 2.0 * tolerance) {
                visit(index, body, speed);
            }
        };
        // A step from rest is shorter than one radius. Its swept box
        // normally covers one cell and never more than two on each axis.
        let cells = |start: f64, step: f64| {
            let margin = radius + 2.0 * tolerance;
            let lo = (start + step.min(0.0) - margin) / CELL;
            let hi = (start + step.max(0.0) + margin) / CELL;
            lo.floor() as i32..=hi.floor() as i32
        };
        for y in cells(p.1, d.1) {
            for x in cells(p.0, d.0) {
                for &i in level.grid.cell(x, y) {
                    let wall = &level.walls[usize::from(i)];
                    let index = match wall.face {
                        Face::West => 0,
                        Face::East => 1,
                        Face::Floor => 2,
                        Face::Roof => 3,
                    };
                    let body = Capsule {
                        a: wall.a.into(),
                        b: wall.b.into(),
                        r: 0.0,
                    };
                    check(index, body, Point::default());
                }
            }
        }
        for (i, mover) in level.movers.iter().enumerate() {
            let travel = mover.travel[0].abs().max(mover.travel[1].abs());
            let reach = f64::from(travel) + radius + d.0.abs().max(d.1.abs());
            if !shape(mover, Point::default()).near(p, reach + 2.0 * tolerance) {
                continue;
            }
            let start = Point::from(mover.offset(tick));
            let speed = Point::from(mover.offset(tick + 1)) - start;
            let body = shape(mover, start + speed * (1.0 - remaining));
            check(FACES + i, body, speed);
        }
    }
}

impl Pip {
    pub(super) fn step_level(
        &mut self,
        level: &Level,
        tick: u32,
        choices: Jets,
        movers: &mut [bool; MOVERS],
    ) {
        let mut p = Point::from([self.x, self.y]);
        self.drift(choices);
        let mut velocity = Point::from([self.dx, self.dy]);
        let mut active = [false; FACES + MOVERS];
        active[..FACES].copy_from_slice(&self.touching);
        active[FACES..].copy_from_slice(movers);
        let mut remaining = 1.0;
        let mut previous = None;
        let mut paid = 0;
        // Most steps have no hit. A corner takes two. Bound work even at
        // coincident tips and stop at the last clear point if exhausted.
        for _ in 0..4 {
            let delta = velocity * remaining;
            let sweep = Sweep::find(level, tick, p, delta, remaining, &active);
            active = sweep.touching;
            let Some(contact) = sweep.first else {
                p = sweep.end;
                break;
            };
            p = p + delta * contact.hit.t;
            remaining *= 1.0 - contact.hit.t;
            let n = contact.hit.normal;
            let relative = velocity - contact.speed;
            self.dx = relative.0 as f32;
            self.dy = relative.1 as f32;
            let normal = [n.0 as f32, n.1 as f32, 0.0];
            // Two surfaces in one tick are one blow, and only the harder one counts.
            paid = paid.max(self.impact(active[contact.index], normal, paid));
            active[contact.index] = true;

            // As in the original game the bounce is for the next tick.
            // Finish this tick sliding, carried by the moving surface.
            let rebound = Point::from([self.dx, self.dy]);
            velocity = rebound - n * rebound.dot(n) + contact.speed;
            let mut next = rebound + contact.speed;
            if let Some(first) = previous {
                velocity = contact.constrain(velocity, first);
                if (next - first.speed).dot(first.hit.normal) < 0.0 {
                    next = velocity;
                }
            }
            self.dx = next.0 as f32;
            self.dy = next.1 as f32;
            previous = Some(contact);
        }
        self.x = p.0 as f32;
        self.y = p.1 as f32;
        self.touching.copy_from_slice(&active[..FACES]);
        movers.copy_from_slice(&active[FACES..]);
    }
}
