//! A coarse map from places to walls, so a contact or look line only
//! examines what is nearby. It never changes after the cave is built.

use super::{Point, Wall};

/// Side of one square cell in game units.
pub(crate) const CELL: f32 = 8.0;

#[derive(Debug, PartialEq)]
pub(crate) struct Grid {
    columns: i32,
    rows: i32,
    // Cell `i` lists `walls[starts[i]..starts[i + 1]]`.
    starts: Vec<u32>,
    walls: Vec<u16>,
}

impl Grid {
    pub(super) fn new(size: Point, walls: &[Wall]) -> Self {
        let [columns, rows] = size.map(|side| (side / CELL).ceil() as i32);
        // A wall on the line between two cells belongs to both.
        let cells = |wall: &Wall| {
            let range = |k: usize, count: i32| {
                let cell = |v: f32| ((v / CELL).floor() as i32).clamp(0, count - 1);
                cell(wall.a[k].min(wall.b[k]) - 0.01)..=cell(wall.a[k].max(wall.b[k]) + 0.01)
            };
            let across = range(0, columns);
            range(1, rows)
                .flat_map(move |y| across.clone().map(move |x| (y * columns + x) as usize))
        };
        let mut starts = vec![0u32; (columns * rows) as usize + 1];
        for cell in walls.iter().flat_map(cells) {
            starts[cell + 1] += 1;
        }
        for i in 1..starts.len() {
            starts[i] += starts[i - 1];
        }
        let mut next = starts.clone();
        let mut listed = vec![0u16; starts[starts.len() - 1] as usize];
        for (i, wall) in walls.iter().enumerate() {
            for cell in cells(wall) {
                listed[next[cell] as usize] = i as u16;
                next[cell] += 1;
            }
        }
        Self {
            columns,
            rows,
            starts,
            walls: listed,
        }
    }

    /// Indices of all walls whose bounds touch this cell, empty outside the
    /// cave. A long wall appears in more than one cell.
    pub fn cell(&self, x: i32, y: i32) -> &[u16] {
        if !(0..self.columns).contains(&x) || !(0..self.rows).contains(&y) {
            return &[];
        }
        let i = (y * self.columns + x) as usize;
        &self.walls[self.starts[i] as usize..self.starts[i + 1] as usize]
    }
}
