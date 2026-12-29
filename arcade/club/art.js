// Hand-drawn SVG for the club view. Everything here is decorative, so it is hidden from
// assistive technology. Attributes only, no inline styles, so a strict CSP can stay in place.

const INK = '#0b1030';

const FACES = {
  lamp: `
    <circle cx="48" cy="22" r="19" fill="#ffd98f" opacity=".5" stroke="none"/>
    <path d="M14 98q3-22 34-22t34 22z" fill="#4451c4"/>
    <circle cx="18" cy="54" r="7" fill="#ffbf53"/><circle cx="78" cy="54" r="7" fill="#ffbf53"/>
    <rect x="39" y="14" width="18" height="18" rx="5" fill="#ffbf53"/>
    <rect x="20" y="29" width="56" height="49" rx="21" fill="#f2f4ff"/>
    <path d="M22 60q3 16.5 19 16.5h14q16 0 19-16.5 -8 8-26 8t-26-8z" fill="#b8c1f3" stroke="none"/>
    <rect x="27" y="40" width="42" height="27" rx="13" fill="#131c55"/>
    <g stroke="none"><ellipse cx="39" cy="52" rx="4.5" ry="6.5" fill="#59f6ee"/><ellipse cx="57" cy="52" rx="4.5" ry="6.5" fill="#59f6ee"/>
    <circle cx="40.5" cy="49.5" r="1.7" fill="#fff"/><circle cx="58.5" cy="49.5" r="1.7" fill="#fff"/>
    <rect x="43" y="17.5" width="4" height="8" rx="2" fill="#fff3d6"/></g>
    <path d="M44 61q4 3 8 0" fill="none" stroke="#59f6ee" stroke-width="2.5"/>`,
  bat: `
    <path d="M22 98q3-17 26-17t26 17z" fill="#5a3fd6"/>
    <path d="M22 46 16 10q17 4 27 20z" fill="#8f74ff"/><path d="M74 46l6-36q-17 4-27 20z" fill="#8f74ff"/>
    <path d="M25 36 22 19q8 4 12 11z" fill="#ffb3cf" stroke="none"/><path d="M71 36l3-17q-8 4-12 11z" fill="#ffb3cf" stroke="none"/>
    <ellipse cx="48" cy="56" rx="31" ry="28" fill="#8f74ff"/>
    <path d="M20 66q8 17 28 17t28-17q-10 9-28 9t-28-9z" fill="#6a4fe6" stroke="none"/>
    <path d="M17 50q31-9 62 0" fill="none" stroke-width="7"/>
    <circle cx="35" cy="51" r="13" fill="#ffbf53"/><circle cx="61" cy="51" r="13" fill="#ffbf53"/>
    <circle cx="35" cy="51" r="8.5" fill="#d8fffd"/><circle cx="61" cy="51" r="8.5" fill="#d8fffd"/>
    <g stroke="none"><circle cx="36.5" cy="52" r="4.5" fill="${INK}"/><circle cx="59.5" cy="52" r="4.5" fill="${INK}"/>
    <circle cx="38" cy="50" r="1.6" fill="#fff"/><circle cx="61" cy="50" r="1.6" fill="#fff"/></g>
    <path d="M40 70q8 6 16 0" fill="none"/><path d="M42.5 71.5l2 5 2.5-4zM53.5 71.5l-2 5-2.5-4z" fill="#fff" stroke-width="1.5"/>`,
  axolotl: `
    <path d="M24 98q3-16 24-16t24 16z" fill="#ff8fb8"/>
    <g fill="#ff5f9b"><ellipse cx="21" cy="36" rx="13" ry="5.5" transform="rotate(38 21 36)"/><ellipse cx="17" cy="52" rx="12" ry="5.5" transform="rotate(8 17 52)"/><ellipse cx="20" cy="68" rx="12" ry="5" transform="rotate(-24 20 68)"/>
    <ellipse cx="75" cy="36" rx="13" ry="5.5" transform="rotate(-38 75 36)"/><ellipse cx="79" cy="52" rx="12" ry="5.5" transform="rotate(-8 79 52)"/><ellipse cx="76" cy="68" rx="12" ry="5" transform="rotate(24 76 68)"/></g>
    <path d="M17 56c0-19 14-29 31-29s31 10 31 29-14 27-31 27-31-8-31-27z" fill="#ffc4da"/>
    <path d="M19 64q6 18 29 18t29-18q-10 9-29 9t-29-9z" fill="#ff9dc1" stroke="none"/>
    <g stroke="none"><circle cx="33" cy="52" r="5.5" fill="${INK}"/><circle cx="63" cy="52" r="5.5" fill="${INK}"/><circle cx="35" cy="50" r="1.9" fill="#fff"/><circle cx="65" cy="50" r="1.9" fill="#fff"/>
    <ellipse cx="27" cy="62" rx="4.5" ry="2.8" fill="#ff7fae"/><ellipse cx="69" cy="62" rx="4.5" ry="2.8" fill="#ff7fae"/>
    <circle cx="42" cy="35" r="2" fill="#ff9dc1"/><circle cx="52" cy="38" r="1.6" fill="#ff9dc1"/></g>
    <path d="M36 61q12 11 24 0" fill="none"/>`,
  golem: `
    <path d="M16 98l8-18h48l8 18z" fill="#1c8fb0"/>
    <path d="M48 8 79 32l-6 42-25 15-25-15-6-42z" fill="#36cfd8"/>
    <g stroke="none"><path d="M48 9.5 38 42 18.5 33z" fill="#c9fffc"/><path d="M48 9.5 38 42h20z" fill="#8ff8f3"/><path d="M48 9.5 58 42l19.5-9z" fill="#59e2e6"/>
    <path d="M77.5 33 58 42l5 24 9-8.5z" fill="#2ab4c6"/><path d="M72 73.5 63 66l-15 6v15.5z" fill="#1f93b3"/><path d="M24 73.5 33 66l15 6v15.5z" fill="#29b3c8"/><path d="M18.5 33 38 42l-5 24-9-8.5z" fill="#74f0ee"/></g>
    <path d="M27 46l15 5-3 6-11-3zM69 46l-15 5 3 6 11-3z" fill="#ffbf53" stroke-width="2.5"/>
    <path d="M39 68h18l-3 5H42z" fill="${INK}" stroke-width="2"/>`,
  moth: `
    <path d="M44 62C30 84 4 84 5 60 5 44 22 40 44 54zM52 62c14 22 40 22 39-2 0-16-17-20-39-6z" fill="#46d9b8"/>
    <g stroke="none"><circle cx="19" cy="60" r="7" fill="#ffbf53"/><circle cx="77" cy="60" r="7" fill="#ffbf53"/><circle cx="19" cy="60" r="3.2" fill="${INK}"/><circle cx="77" cy="60" r="3.2" fill="${INK}"/></g>
    <path d="M40 28Q32 12 17 12M56 28q8-16 23-16" fill="none" stroke-width="3.5"/>
    <path d="M32 19l-7 7M25 14.5l-6 6M64 19l7 7M71 14.5l6 6" fill="none" stroke-width="3"/>
    <path d="M28 98q-2-20 20-20t20 20z" fill="#ffe2a8"/>
    <path d="M48 24c5 0 7 3 11 4s8 4 9 9 4 7 3 12-1 8-4 12-6 7-10 8-6 3-9 3-5-2-9-3-7-4-10-8-5-7-4-12 2-7 3-12 5-8 9-9 6-4 11-4z" fill="#fff4d8"/>
    <path d="M26 56q3 12 13 15 6 3 9 3t9-3q10-3 13-15-8 9-22 9t-22-9z" fill="#ffdf9f" stroke="none"/>
    <g stroke="none"><ellipse cx="37" cy="49" rx="7.5" ry="8.5" fill="${INK}"/><ellipse cx="59" cy="49" rx="7.5" ry="8.5" fill="${INK}"/><circle cx="39.5" cy="45.5" r="2.8" fill="#fff"/><circle cx="61.5" cy="45.5" r="2.8" fill="#fff"/><circle cx="35" cy="52" r="1.5" fill="#59f6ee"/><circle cx="57" cy="52" r="1.5" fill="#59f6ee"/></g>
    <path d="M44.5 61q3.5 3 7 0" fill="none" stroke-width="2.5"/>`,
  mole: `
    <path d="M18 98q3-20 30-20t30 20z" fill="#59f6ee"/><path d="M30 98l4-18M66 98l-4-18" fill="none"/>
    <path d="M18 58c0-20 13-30 30-30s30 10 30 30-12 26-30 26-30-6-30-26z" fill="#9b83c9"/>
    <path d="M20 66q6 17 28 17t28-17q-10 6-28 6t-28-6z" fill="#7a62ab" stroke="none"/>
    <path d="M20 42c0-19 12-28 28-28s28 9 28 28z" fill="#ffbf53"/><path d="M42 15h12v26H42z" fill="#ffd98f" stroke-width="2.5"/><path d="M14 42q34-8 68 0-2 7-8 6-26-5-52 0-6 1-8-6z" fill="#f09a2e"/>
    <circle cx="48" cy="33" r="7" fill="#eaffff"/>
    <path d="M28 57q4-4 8 0M60 57q4-4 8 0" fill="none"/>
    <ellipse cx="48" cy="64" rx="10" ry="7.5" fill="#ff8fb0"/><ellipse cx="45" cy="61.5" rx="3" ry="1.8" fill="#ffd3e0" stroke="none"/>
    <path d="M44 75h8v6h-8zM48 75v6" fill="#fff" stroke-width="2"/>
    <path d="M22 64l9 2M23 72l8-2M74 64l-9 2M73 72l-8-2" fill="none" stroke-width="2"/>`,
  gecko: `
    <path d="M22 98q4-18 26-18t26 18z" fill="#2fae7d"/>
    <path d="M15 60c0-14 12-24 33-24s33 10 33 24-13 24-33 24-33-10-33-24z" fill="#62e6a4"/>
    <path d="M17 66q6 17 31 17t31-17q-12 7-31 7t-31-7z" fill="#3cc588" stroke="none"/>
    <circle cx="29" cy="37" r="15" fill="#62e6a4"/><circle cx="67" cy="37" r="15" fill="#62e6a4"/>
    <circle cx="29" cy="37" r="10" fill="#ffe28a"/><circle cx="67" cy="37" r="10" fill="#ffe28a"/>
    <g stroke="none"><ellipse cx="30" cy="37" rx="3" ry="8" fill="${INK}"/><ellipse cx="66" cy="37" rx="3" ry="8" fill="${INK}"/><circle cx="33" cy="33" r="2" fill="#fff"/><circle cx="69" cy="33" r="2" fill="#fff"/>
    <circle cx="44" cy="54" r="1.7" fill="${INK}"/><circle cx="52" cy="54" r="1.7" fill="${INK}"/><circle cx="48" cy="44" r="3" fill="#3cc588"/><circle cx="24" cy="57" r="2.5" fill="#3cc588"/><circle cx="73" cy="57" r="2.5" fill="#3cc588"/></g>
    <path d="M23 64q25 14 50 0" fill="none"/>`,
  beetle: `
    <path d="M12 98q4-26 36-26t36 26z" fill="#2340b8"/><path d="M48 74v24" fill="none"/>
    <path d="M24 40Q12 34 10 22M72 40q12-6 14-18" fill="none"/><circle cx="10" cy="21" r="3.5" fill="#59f6ee"/><circle cx="86" cy="21" r="3.5" fill="#59f6ee"/>
    <path d="M41 38Q41 22 31 10q11 0 17 10 6-10 17-10-10 12-10 28z" fill="#ffbf53"/>
    <path d="M18 56c0-16 12-24 30-24s30 8 30 24-12 26-30 26-30-10-30-26z" fill="#3f63f2"/>
    <path d="M20 62q5 19 28 19t28-19q-10 9-28 9t-28-9z" fill="#2a47c9" stroke="none"/>
    <path d="M28 42q8-6 17-6-3 5-14 11z" fill="#8fb0ff" stroke="none"/>
    <circle cx="31" cy="56" r="9.5" fill="#59f6ee"/><circle cx="65" cy="56" r="9.5" fill="#59f6ee"/>
    <g stroke="none"><circle cx="33" cy="57" r="5" fill="${INK}"/><circle cx="63" cy="57" r="5" fill="${INK}"/><circle cx="35" cy="55" r="1.8" fill="#fff"/><circle cx="65" cy="55" r="1.8" fill="#fff"/></g>
    <path d="M39 70q1 9 7 9M57 70q-1 9-7 9" fill="none" stroke="#ffbf53" stroke-width="4"/>`,
  hidden: `
    <path d="M14 98q3-24 34-24t34 24z" fill="#5d68a8"/>
    <rect x="22" y="22" width="52" height="56" rx="25" fill="#7d88c9"/>
    <rect x="28" y="38" width="40" height="25" rx="12" fill="#161d4d"/>
    <path d="M37 50h6M53 50h6" fill="none" stroke="#aeb7ea" stroke-width="3.5"/>`,
};

const TONES = {
  indigo: ['#313a9c', '#4552c9'],
  amber: ['#a8631c', '#d58a2c'],
  teal: ['#0f6274', '#168da0'],
  plum: ['#5b2a86', '#8143b5'],
  slate: ['#252c5e', '#343d7c'],
};

/** A square portrait. `id` is an avatar id from demo.js, or "hidden" for a private player. */
export function avatar(id, tone = 'indigo') {
  const [back, light] = TONES[tone];
  return `<svg class="c-ava" viewBox="0 0 96 96" aria-hidden="true" focusable="false">
    <path d="M0 0h96v96H0z" fill="${back}"/><path d="M0 0h96L0 74z" fill="${light}" opacity=".55"/>
    <g stroke="${INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">${FACES[id]}</g></svg>`;
}

const ICONS = {
  board: '<path d="M4 20V11h5v9M9.5 20V4h5v16M15 20v-6h5v6M2.5 20h19"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.6-4.6 3.7-7 8-7s7.4 2.4 8 7"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3M12 14.5v2.5"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.5v.1"/>',
  faster: '<path d="M12 4v15M6 13.5l6 6 6-6"/>',
  heart: '<path d="M12 20S3.5 15 3.5 9A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8.5 2c0 6-8.5 11-8.5 11z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
};

export const icon = (id) =>
  `<svg class="c-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[id]}</svg>`;

/** A 0 to 100 bar. The figure is always printed next to it. */
export const bar = (value) =>
  `<svg class="c-meter" viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M0 0h100v8H0z" class="c-meter-back"/><path d="M0 0h${value}v8H0z" class="c-meter-fill"/></svg>`;

const CRYSTALS = {
  cyan: ['#d6fffc', '#59f6ee', '#23a9c4', '#14698f'],
  violet: ['#dcd3ff', '#9b85ff', '#6247d8', '#3d2a9c'],
  amber: ['#fff0cf', '#ffbf53', '#d9822b', '#8f4d1c'],
  dusk: ['#6470d8', '#3f49ab', '#2b3286', '#1f2466'],
};

function crystal(x, y, width, height, tilt, colour) {
  const [glint, light, mid, dark] = CRYSTALS[colour];
  const w = width / 2;
  const n = (value) => Math.round(value * 10) / 10;
  const shoulder = n(-height + width * 0.75);
  const right = n(-height + width);
  const front = n(-height + width * 1.05);
  return `<g transform="translate(${x} ${y}) rotate(${tilt})">
    <path d="M${-w} 0V${shoulder}L${n(-w * 0.1)} ${-height}L${n(-w * 0.35)} ${front}V0z" fill="${light}"/>
    <path d="M${n(-w * 0.35)} 0V${front}L${n(-w * 0.1)} ${-height}L${n(w * 0.45)} ${front}V0z" fill="${mid}"/>
    <path d="M${n(w * 0.45)} 0V${front}L${n(-w * 0.1)} ${-height}L${w} ${right}V0z" fill="${dark}"/>
    <path d="M${n(-w * 0.8)} -8V${n(shoulder + width * 0.12)}l${n(w * 0.16)} ${n(-w * 0.3)}V-8z" fill="${glint}" opacity=".75"/></g>`;
}

function lamp(x, drop) {
  return `<g><path d="M${x} 44V${44 + drop}" stroke="#0a1030" stroke-width="5"/>
    <circle cx="${x}" cy="${62 + drop}" r="58" fill="url(#pgc-lamp)" class="c-glow"/>
    <path d="M${x - 17} ${56 + drop}q17-24 34 0z" fill="#3a439f" stroke="#0a1030" stroke-width="3"/>
    <path d="M${x - 10} ${57 + drop}h20q-1 13-10 13t-10-13z" fill="#ffe2a6"/></g>`;
}

const MOTES = [
  [90, 300, 3], [190, 120, 2], [270, 240, 4], [360, 90, 2.5], [450, 310, 3], [540, 170, 2], [610, 280, 3.5],
  [690, 110, 2.5], [770, 210, 3], [850, 90, 2], [930, 260, 4], [1010, 150, 2.5], [1080, 300, 3], [1150, 200, 2],
];

/** The Prism Grotto backdrop: one shaft of light, split into colour by the big crystal. */
export function grotto(particles) {
  const motes = MOTES.map(([x, y, r], i) =>
    `<circle class="c-mote" cx="${x}" cy="${y}" r="${r}" fill="${i % 3 ? '#a9fffa' : '#ffd98f'}"/>`).join('');
  const rivets = Array.from({ length: 20 }, (_, i) => `<circle cx="${30 + i * 60}" cy="31" r="3.5"/>`).join('');
  return `<svg class="c-grotto" viewBox="0 12 1200 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="pgc-air" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#101645"/><stop offset=".6" stop-color="#2c2f8f"/><stop offset="1" stop-color="#4a3aa8"/></linearGradient>
      <radialGradient id="pgc-lamp"><stop offset="0" stop-color="#ffcf7d" stop-opacity=".75"/><stop offset="1" stop-color="#ffbf53" stop-opacity="0"/></radialGradient>
      <radialGradient id="pgc-heart"><stop offset="0" stop-color="#8ffdf7" stop-opacity=".7"/><stop offset="1" stop-color="#59f6ee" stop-opacity="0"/></radialGradient>
      <linearGradient id="pgc-shaft" gradientUnits="userSpaceOnUse" x1="520" y1="0" x2="630" y2="190"><stop offset="0" stop-color="#fff" stop-opacity=".05"/><stop offset="1" stop-color="#fff" stop-opacity=".5"/></linearGradient>
      <linearGradient id="pgc-fade" gradientUnits="userSpaceOnUse" x1="632" y1="0" x2="1200" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".62"/><stop offset="1" stop-color="#fff" stop-opacity=".08"/></linearGradient>
      <mask id="pgc-rays"><path d="M600 0h600v440H600z" fill="url(#pgc-fade)"/></mask>
    </defs>
    <path d="M0 0h1200v440H0z" fill="url(#pgc-air)"/>
    <path d="M0 0h1200v150l-40 34-26-60-34 92-40-104-52 40-30-58-44 96-36-90-60 30-34-46-52 74-40-66-70 26-38-50-46 88-44-72-60 40-50-48-40 92-46-80-58 34-40-46-40 70-50-60-30 40z" fill="#0c1140" opacity=".8"/>
    <path d="M0 440V318l60-44 40 30 54-70 48 62 62-26 58 40 70-54 52 46 74-22 60 34 80-60 58 40 66-50 70 58 60-30 66 44 60-62 60 48 48-34 54 40v132z" fill="#20267c"/>
    <circle cx="637" cy="215" r="230" fill="url(#pgc-heart)" class="c-glow"/>
    <path d="M476 0h84l88 176-34 34z" fill="url(#pgc-shaft)"/>
    <g mask="url(#pgc-rays)"><path d="M644 178 1200 20v64z" fill="#ff7fae"/><path d="M644 184 1200 84v66z" fill="#ffbf53"/><path d="M644 190 1200 150v66z" fill="#8dffb0"/><path d="M644 196 1200 216v66z" fill="#59f6ee"/><path d="M644 202 1200 282v66z" fill="#a08bff"/></g>
    ${crystal(502, 400, 54, 150, -22, 'dusk')}${crystal(797, 400, 60, 180, 20, 'dusk')}${crystal(912, 405, 50, 130, 14, 'dusk')}
    ${crystal(564, 410, 62, 200, -12, 'violet')}${crystal(720, 410, 66, 210, 11, 'violet')}
    ${crystal(640, 418, 104, 312, 0, 'cyan')}
    <path d="M0 0h1200v26H0z" fill="#0a1030"/><path d="M0 22h1200v20H0z" fill="#262d7d"/><path d="M0 22h1200v5H0z" fill="#4a55bd"/><g fill="#0f1548">${rivets}</g>
    ${lamp(120, 26)}${lamp(410, 8)}${lamp(1090, 34)}
    <path d="M0 440V356l70-22 60 26 70-38 80 44 90-26 80 34 90-20 70 26 90-34 110 30 90-26 90 32 80-40 70 34 60-20v84z" fill="#0f1546"/>
    ${crystal(70, 420, 34, 92, -16, 'violet')}${crystal(110, 424, 26, 62, 12, 'cyan')}${crystal(400, 428, 28, 70, -9, 'cyan')}${crystal(434, 430, 22, 48, 16, 'amber')}
    ${crystal(1128, 424, 38, 108, 12, 'cyan')}${crystal(1086, 428, 26, 66, -14, 'amber')}
    <path d="M0 440v-36l120-14 140 20 160-16 180 18 200-16 180 14 220-18v48z" fill="#0a0f36"/>
    ${particles ? `<g>${motes}</g>` : ''}</svg>`;
}
