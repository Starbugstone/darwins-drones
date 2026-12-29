// Tile artwork. Each shape is drawn once as an SVG symbol on a 100 × 100 square and coloured
// through custom properties: --m1 (dark) to --m5 (bright) for the shape, --g1 to --g3 for the
// ground behind it. style.css gives those properties their values, one class per colour.

export const HUES = ['c', 'a', 'i', 'v', 'r', 'j', 'f', 'n'];

/** Shape letters in palette order, with the number of quarter turns each one is drawn in. */
export const MOTIFS = {
  G: 1, C: 1, P: 1, D: 1, S: 1,
  X: 1, M: 1, F: 1, L: 2, W: 1,
  K: 1, R: 1, N: 1, Q: 4, T: 4,
};

const at = (radius, degrees, cx = 50, cy = 50) => [
  cx + radius * Math.cos((degrees * Math.PI) / 180),
  cy + radius * Math.sin((degrees * Math.PI) / 180),
];
const line = (points) => points.map(([x, y]) => `${+x.toFixed(1)} ${+y.toFixed(1)}`).join('L');
const facet = (tone, ...points) => `<path fill="var(--${tone})" d="M${line(points)}Z"/>`;
const disc = (tone, r, cx = 50, cy = 50) => `<circle fill="var(--${tone})" cx="${cx}" cy="${cy}" r="${r}"/>`;
const shape = (tone, d) => `<path fill="var(--${tone})" d="${d}"/>`;
const turns = (count, draw) => Array.from({ length: count }, (_, i) => draw(i, (360 / count) * i)).join('');

// The lamp sits up and to the left of every tile, so a facet's tone depends on where it faces.
function lit(degrees) {
  const light = Math.cos(((degrees + 135) * Math.PI) / 180);
  if (light > 0.8) return 'm5';
  if (light > 0.3) return 'm4';
  if (light > -0.3) return 'm3';
  return light > -0.8 ? 'm2' : 'm1';
}

const sparkle = (x, y, r) =>
  `<path fill="#fff" d="M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z"/>`;

function brilliant() {
  const rim = (i) => at(42, i * 45 - 112.5);
  const table = (i) => at(23, i * 45 - 112.5);
  return facet('m3', ...[0, 1, 2, 3, 4, 5, 6, 7].map(rim))
    + turns(8, (i, turn) => facet(lit(turn - 90), rim(i), rim(i + 1), table(i + 1), table(i)))
    + facet('m3', ...[0, 1, 2, 3, 4, 5, 6, 7].map(table))
    + facet('m4', ...[5, 6, 7, 0, 1].map(table))
    + facet('m5', table(6), table(7), table(0))
    + sparkle(66, 34, 11);
}

function spires() {
  return facet('m3', [21, 34], [31, 46], [40, 88], [26, 88], [13, 50])
    + facet('m4', [21, 34], [13, 50], [26, 88], [31, 88], [22, 50])
    + facet('m2', [21, 34], [22, 50], [31, 88], [40, 88], [31, 46])
    + facet('m3', [79, 40], [87, 55], [75, 88], [60, 88], [69, 52])
    + facet('m4', [79, 40], [69, 52], [60, 88], [68, 88], [77, 56])
    + facet('m1', [79, 40], [77, 56], [68, 88], [75, 88], [87, 55])
    + facet('m3', [50, 10], [64, 29], [62, 90], [38, 90], [36, 29])
    + facet('m5', [50, 10], [36, 29], [38, 90], [46, 90], [46, 32])
    + facet('m4', [50, 10], [46, 32], [46, 90], [54, 90], [55, 32])
    + facet('m2', [50, 10], [55, 32], [54, 90], [62, 90], [64, 29])
    + sparkle(74, 22, 8);
}

function prism() {
  const top = [50, 11], left = [9, 82], right = [91, 82];
  const innerTop = [50, 36], innerLeft = [30, 70], innerRight = [70, 70];
  return facet('m3', top, right, left)
    + facet('m4', top, innerTop, innerLeft, left)
    + facet('m2', top, right, innerRight, innerTop)
    + facet('m1', left, innerLeft, innerRight, right)
    + facet('m3', innerTop, innerRight, innerLeft)
    + facet('m5', innerTop, [50, 59], innerLeft)
    + facet('m4', innerTop, innerRight, [50, 59]);
}

function diamond() {
  const ring = (r) => [[50, 50 - r], [50 + r, 50], [50, 50 + r], [50 - r, 50]];
  const [t, r, b, l] = ring(43);
  const [it, ir, ib, il] = ring(22);
  return facet('m3', t, r, b, l)
    + facet('m5', t, it, il, l) + facet('m4', t, r, ir, it)
    + facet('m1', r, b, ib, ir) + facet('m2', b, l, il, ib)
    + facet('m3', it, ir, ib, il) + facet('m4', it, [50, 50], il) + facet('m2', ir, ib, [50, 50]);
}

function sun() {
  return turns(8, (i, turn) => facet('m2', at(24, turn + 6), at(37, turn + 22.5), at(24, turn + 39)))
    + turns(8, (i, turn) => facet('m4', at(20, turn - 15), at(45, turn), [50, 50])
      + facet('m3', at(20, turn + 15), at(45, turn), [50, 50]))
    + disc('m2', 24) + disc('m4', 21) + disc('m5', 14)
    + shape('m3', 'M65 35.3A21 21 0 0 1 35.2 65A25 25 0 0 0 65 35.3Z');
}

function star() {
  const tip = (i) => at(45, i * 72 - 90, 50, 53);
  const notch = (i) => at(20, i * 72 - 54, 50, 53);
  return turns(5, (i, turn) => facet(i === 1 || i === 2 ? 'm3' : 'm5', tip(i), [50, 53], notch(i - 1))
      + facet(i === 1 || i === 2 ? 'm1' : 'm3', tip(i), notch(i), [50, 53]))
    + turns(5, (i) => facet(i > 2 ? 'm5' : 'm4', at(11, i * 72 - 90, 50, 53), at(11, i * 72 - 18, 50, 53), [50, 53]));
}

function moon() {
  return disc('m2', 39, 48, 50) + disc('m4', 36, 48, 49)
    + shape('m5', 'M14 40A36 36 0 0 1 58 14.4A40 40 0 0 0 14 40Z')
    + disc('g2', 28, 61, 42)
    + facet('m5', ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => at(i % 2 ? 4.5 : 14, i * 45, 65, 41)));
}

function rosette() {
  const petal = (tone, shade, tip, width) => (i, turn) => `<g transform="rotate(${turn} 50 50)">`
    + shape(tone, `M50 50C${50 - width} ${tip + 16} ${50 - width * 0.7} ${tip + 4} 50 ${tip}Z`)
    + shape(shade, `M50 50C${50 + width} ${tip + 16} ${50 + width * 0.7} ${tip + 4} 50 ${tip}Z`) + '</g>';
  return `<g transform="rotate(22.5 50 50)">${turns(8, petal('m2', 'm1', 7, 13))}</g>`
    + turns(8, petal('m4', 'm3', 9, 13))
    + disc('m1', 14) + disc('m5', 11) + disc('m3', 5);
}

function leaf() {
  return shape('m4', 'M9 9C58 6 94 42 91 91Z') + shape('m2', 'M9 9C6 58 42 94 91 91Z')
    + shape('m3', 'M24 24C54 24 76 46 76 76Z') + shape('m1', 'M24 24C24 54 46 76 76 76Z')
    + '<path fill="none" stroke="var(--m5)" stroke-width="2.5" stroke-linecap="round" d="M17 17L83 83"/>';
}

const scallop = (cx, cy) => disc('g1', 47, cx, cy) + disc('m2', 44, cx, cy) + disc('m1', 33, cx, cy)
  + disc('m3', 30, cx, cy) + disc('m1', 19, cx, cy) + disc('m4', 16, cx, cy) + disc('m5', 6, cx, cy);
const wave = () => [[4, 50], [96, 50], [50, 73], [4, 96], [96, 96], [50, 119]].map(([x, y]) => scallop(x, y)).join('');

function cog() {
  const teeth = (tone, dy) => turns(10, (i, turn) =>
    `<path fill="var(--${tone})" transform="translate(0 ${dy}) rotate(${turn} 50 50)" d="M43 20L45.5 7H54.5L57 20Z"/>`);
  return teeth('m1', 3) + disc('m1', 34, 50, 53) + teeth('m3', 0) + disc('m3', 34)
    + shape('m4', 'M18.5 63A34 34 0 0 1 63 18.5L59 29A22.5 22.5 0 0 0 29 59Z')
    + disc('m1', 23) + disc('g2', 20)
    + turns(5, (i, turn) => `<path fill="var(--m3)" transform="rotate(${turn} 50 50)" d="M46.5 50V28H53.5V50Z"/>`)
    + disc('m2', 12) + disc('m4', 10) + disc('m1', 4);
}

function plate() {
  const nut = (i) => at(17, i * 60 - 90);
  return '<rect fill="var(--m1)" x="13" y="13" width="74" height="74" rx="8"/>'
    + '<rect fill="var(--m2)" x="15" y="14" width="70" height="69" rx="7"/>'
    + '<rect fill="none" stroke="var(--m3)" stroke-width="2" x="20" y="19" width="60" height="59" rx="4"/>'
    + [[28, 27], [72, 27], [28, 71], [72, 71]].map(([x, y]) => disc('m1', 6, x, y + 1.5) + disc('m4', 5.5, x, y) + disc('m5', 2, x - 1.5, y - 1.5)).join('')
    + `<g transform="translate(0 -1)">${disc('m1', 21, 50, 52)}${turns(6, (i, turn) => facet(lit(turn - 60), nut(i), nut(i + 1), [50, 50]))}${disc('m3', 8)}</g>`;
}

const glaze = () => facet('m3', [10, 10], [90, 10], [90, 90], [10, 90])
  + facet('m4', [10, 10], [90, 10], [76, 24], [24, 24]) + facet('m3', [10, 10], [24, 24], [24, 76], [10, 90])
  + facet('m2', [90, 10], [90, 90], [76, 76], [76, 24]) + facet('m1', [10, 90], [24, 76], [76, 76], [90, 90])
  + facet('m3', [24, 24], [76, 24], [76, 76], [24, 76]) + facet('m2', [76, 24], [76, 76], [24, 76]);

const quarter = () => disc('m1', 89, 4, 4) + disc('m2', 83, 4, 4) + disc('m3', 65, 4, 4)
  + disc('m2', 47, 4, 4) + disc('m4', 43, 4, 4) + disc('m5', 22, 4, 4);

const half = () => shape('m3', 'M4 15A11 11 0 0 1 15 4H85A11 11 0 0 1 92.8 7.2L7.2 92.8A11 11 0 0 1 4 85Z')
  + shape('m4', 'M7.2 7.2A11 11 0 0 1 15 4H85A11 11 0 0 1 92.8 7.2L50 50Z')
  + facet('m2', [15, 15], [68, 15], [15, 68]) + facet('m3', [15, 15], [68, 15], [41.5, 41.5])
  + facet('m5', [15, 15], [38, 15], [15, 38]);

const DRAW = {
  G: brilliant, C: spires, P: prism, D: diamond, S: sun, X: star, M: moon, F: rosette,
  L: leaf, W: wave, K: cog, R: plate, N: glaze, Q: quarter, T: half,
};
// These run to the tile's edge, so they need its rounded corners cut out of them.
const FULL_BLEED = new Set(['W', 'Q']);

const GROUND = '<rect fill="var(--g1)" x="2" y="2" width="96" height="96" rx="13"/><rect fill="var(--g2)" x="4" y="4" width="92" height="92" rx="11"/>'
  + '<path fill="var(--g3)" opacity=".5" d="M15 4H85L4 85V15A11 11 0 0 1 15 4Z"/>';
const GLOSS = '<path fill="#040a20" opacity=".34" d="M4 81V85A11 11 0 0 0 15 96H85A11 11 0 0 0 96 85V81A11 11 0 0 1 85 92H15A11 11 0 0 1 4 81Z"/>'
  + '<path fill="none" stroke="#fff" stroke-opacity=".42" stroke-width="1.8" stroke-linecap="round" d="M6.5 16A9.5 9.5 0 0 1 16 6.5H84"/>'
  + '<path fill="#fff" opacity=".07" d="M15 4H62L4 62V15A11 11 0 0 1 15 4Z"/>';

/** Symbol markup for every shape in every turn. Ids start with `prefix` so two views can coexist. */
export function symbols(prefix) {
  const clip = `<clipPath id="${prefix}clip"><rect x="4" y="4" width="92" height="92" rx="11"/></clipPath>`;
  return clip + Object.entries(MOTIFS).flatMap(([motif, count]) => Array.from({ length: count }, (_, turn) => {
    const turned = turn ? `<g transform="rotate(${turn * 90} 50 50)">${DRAW[motif]()}</g>` : DRAW[motif]();
    const art = FULL_BLEED.has(motif) ? `<g clip-path="url(#${prefix}clip)">${turned}</g>` : turned;
    return `<symbol id="${prefix}${motif}${turn}" viewBox="0 0 100 100">${GROUND}${art}${GLOSS}</symbol>`;
  })).join('');
}
