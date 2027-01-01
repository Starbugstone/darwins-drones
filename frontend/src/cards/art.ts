import { drawPortrait } from '../stage/pipPortrait'
import { appearanceKey } from '../bot-ui/look'
import type { PipMood } from '../stage/reaction'
import type { Look } from '../guest'
import { groups } from './list'
import type { Placed } from './plan'

/* The pictures on the cards: Pip in the player's look, her puffs, the gate and the marks of the game. Everything in here is
 * the game's own markup. The bot's name never gets into it. */
const ink = '#170f38'
type Mood = Extract<PipMood, 'focus' | 'happy' | 'proud' | 'surprised'>

const poses = new Map<string, string>()
let worn = ''
/** Her portrait as an address, drawn once for each look. Empty where nothing can be drawn. */
export function pose(look: Look | undefined, mood: Mood, expression = look?.expression) {
  if (typeof document === 'undefined') return ''
  const style = appearanceKey(look)
  if (style !== worn) { poses.clear(); worn = style }
  const key = mood + ' ' + expression, known = poses.get(key)
  if (known !== undefined) return known
  let url = ''
  try {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    drawPortrait(canvas, look && { ...look, expression: expression ?? look.expression }, { mood, timeMs: 900, ageMs: 300, animated: false, ended: false, intensity: 1 })
    url = canvas.toDataURL()
  } catch { /* The rest of the picture says enough. */ }
  poses.set(key, url)
  return url
}

/** The gradients and the puff that all cards share. They have to be in the page once. */
export const shared = `<linearGradient id="card-gas"><stop offset="0" stop-color="#fff"/><stop offset=".34" stop-color="#6de8ff"/><stop offset="1" stop-color="#6de8ff"/></linearGradient>
<radialGradient id="card-shine"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<symbol id="card-paw" viewBox="0 0 40 40"><ellipse cx="20" cy="26" rx="9" ry="7.5"/><ellipse cx="8.5" cy="18" rx="3.7" ry="4.8"/><ellipse cx="15.5" cy="11" rx="3.7" ry="5"/><ellipse cx="24.5" cy="11" rx="3.7" ry="5"/><ellipse cx="31.5" cy="18" rx="3.7" ry="4.8"/></symbol>
<g id="card-puff"><path d="M0-5Q34-9 60-23V23Q34 9 0 5Z"/><circle cx="64" cy="-13" r="12"/><circle cx="62" cy="14" r="11"/><circle cx="81" cy="-7" r="15"/><circle cx="85" cy="8" r="13"/><circle cx="70" cy="3" r="13"/></g>
${Object.entries(groups).map(([name, { sky }]) => `<linearGradient id="card-sky-${name}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b2a63"/><stop offset=".55" stop-color="${sky}"/><stop offset="1" stop-color="#132050"/></linearGradient>`).join('')}`

type Pip = (mood: Mood, x: number, y: number, size: number, turn?: number, more?: string) => string
/** A puff that starts at x, y and blows towards the angle. */
const puff = (x: number, y: number, angle: number, size: number) => `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${size})"><use href="#card-puff" fill="${ink}" stroke="${ink}" stroke-width="12" stroke-linejoin="round"/><use href="#card-puff" fill="url(#card-gas)"/></g>`
const gate = (x: number, a: number, b: number) => `<g fill="none" stroke-linecap="round"><path d="M${x} ${a}V${b}" stroke="#0a2440" stroke-width="7"/><path d="M${x} ${a}V${b}" stroke="#6de8ff" stroke-width="4"/><path d="M${x} ${a + 3}V${b - 2}" stroke="#fff" stroke-width="2" stroke-dasharray="4 5"/><path d="M${x - 6} ${a}h12M${x - 6} ${b}h12" stroke="#c9f6ff" stroke-width="3.4"/></g>`
export const flag = (x: number, y: number) => `<g transform="translate(${x} ${y})"><path d="M0 0v-34" stroke="${ink}" stroke-width="5" stroke-linecap="round"/><path d="M0 0v-34" stroke="#fff" stroke-width="2.600" stroke-linecap="round"/><path d="M1-33h24v16H1z" fill="#fff" stroke="${ink}" stroke-width="1.600"/><path d="M1-33h6v5.300H1zM13-33h6v5.300h-6zM7-27.700h6v5.300H7zM19-27.700h6v5.300h-6zM1-22.400h6v5.300H1zM13-22.400h6v5.300h-6z" fill="#e79a1f"/></g>`
const bolt = (x: number, y: number, scale = 1) => `<path transform="translate(${x} ${y}) scale(${scale})" d="M2-12-8 2h7l-2 10L8-3H1z" fill="#ffc95c" stroke="#6b430c" stroke-width="1.600" stroke-linejoin="round"/>`
const arrow = (d: string, color = '#fff', width = 4) => `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${width + 3.5}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`
const rock = (d: string, color: string) => `<path d="${d}" fill="#0d1636" stroke="${color}" stroke-opacity=".55" stroke-width="1.600" stroke-linejoin="round"/>`
const star = (x: number, y: number, scale = 1) => `<path transform="translate(${x} ${y}) scale(${scale})" d="M0-6Q1-1 6 0 1 1 0 6-1 1-6 0-1-1 0-6z" fill="#fff"/>`
const pictures: Record<string, (pip: Pip, color: string) => string> = {
  gates: pip => gate(23, 12, 72) + gate(96, 12, 72) + pip('proud', 60, 42, 52),
  speed: pip => puff(45, 43, 180, .55) + pip('focus', 69, 43, 54) + bolt(105, 41),
  launch: pip => flag(15, 57) + pip('happy', 65, 36, 44) + arrow('M41 70L98 18M81 18H98V35'),
  idle: pip => pip('surprised', 61, 43, 54) + arrow('M16 28V56M104 28V56', '#ffc95c', 7),
  detour: pip => pip('focus', 31, 44, 44) + arrow('M56 42H107M94 30L107 42 94 54'),
  survive: pip => pip('proud', 43, 43, 55) + '<path d="M75 36h11V25h12v11h11v12H98v11H86V48H75z" fill="#ff91ad" stroke="white" stroke-width="2"/>',
  impact: (pip, color) => rock('M95 0H120V84H98L86 64 97 48 88 17Z', color) + pip('surprised', 48, 42, 49) + bolt(78, 40, 1.4),
  clean: pip => pip('proud', 55, 42, 58) + star(96, 28, 2) + star(21, 56, 1.5) + star(79, 63),
  fast: pip => gate(75, 7, 77) + pip('focus', 47, 42, 54) + bolt(94, 41, 1.5),
  glide: pip => arrow('M8 62Q58 76 112 27', '#7affcf', 3) + pip('happy', 52, 33, 48),
  turn: pip => arrow('M12 69Q56 72 88 17L76 19M88 17L92 32') + pip('focus', 39, 36, 45),
  dance: pip => arrow('M10 56Q24 6 39 56T70 56T104 56', '#7affcf', 3) + pip('happy', 58, 34, 39),
  far: pip => puff(36, 45, 180, .35) + pip('happy', 52, 43, 52) + arrow('M79 33l10 10-10 10M94 33l10 10-10 10', '#ffc95c'),
  flag: pip => gate(23, 18, 68) + pip('proud', 55, 45, 54) + flag(83, 60) + star(85, 16),
  safe: pip => '<path d="M60 6L94 18Q94 64 60 79Q26 64 26 18Z" fill="#712f66" stroke="#ff9db4" stroke-width="4"/>' + pip('proud', 60, 39, 50) + star(24, 21) + star(97, 52),
  aim: pip => gate(60, 6, 24) + gate(60, 62, 79) + '<circle cx="60" cy="43" r="30" fill="none" stroke="#6de8ff" stroke-opacity=".5" stroke-width="2" stroke-dasharray="4 5"/>' + pip('proud', 60, 44, 52) + arrow('M12 43h14M20 37l6 6-6 6', '#fff', 3) + arrow('M108 43H94M100 37l-6 6 6 6', '#fff', 3),
  distance: (pip, color) => rock('M-2-2H122V12L98 18 78 9 54 17 30 8 8 16-2 10Z', color) + rock('M-2 86V74L18 68 42 76 66 68 92 76 122 68V86Z', color) + pip('focus', 60, 43, 44) + arrow('M28 24v36M23 29l5-6 5 6M23 55l5 6 5-6', '#ffb9ca', 3) + arrow('M92 24v36M87 29l5-6 5 6M87 55l5 6 5-6', '#ffb9ca', 3),
  quick: pip => '<g stroke="#ffc95c" stroke-width="4" stroke-linecap="round" opacity=".9"><path d="M6 28h28M2 44h26M10 60h22"/></g>' + pip('happy', 66, 44, 60, 12) + bolt(103, 24, 1.15),
  calm: pip => '<path d="M4 24l8-10 7 22 8-26 8 24 7-14" fill="none" stroke="#ff9db4" stroke-width="2.600" stroke-linejoin="round" stroke-linecap="round" opacity=".55"/><path d="M4 66q14-16 29 0t29 0 29 0 29 0" fill="none" stroke="#7affcf" stroke-width="3.600" stroke-linecap="round"/>' + pip('happy', 74, 38, 54),

}

export const hasPicture = (id: string) => id in pictures
/** What the svg of a card holds. */
export function picture({ card }: Pick<Placed, 'card'>, look?: Look) {
  const pip: Pip = (mood, x, y, size, turn = 0, more = '') => {
    const url = pose(look, mood)
    return url && `<image href="${url}" x="${x - size / 2}" y="${y - size / 2}" width="${size}" height="${size}"${turn ? ` transform="rotate(${turn} ${x} ${y})"` : ''} ${more}/>`
  }
  return `<rect width="120" height="84" fill="#101b45"/><rect width="120" height="84" fill="url(#card-sky-${card.group})"/><g fill="#0f1b47" opacity=".75"><path d="M0 84V56l8-14 9 20 6-10 8 32zM120 84V50l-7-12-9 22-6-8-7 32z"/><path d="M14 0l5 16L25 0zM88 0l6 22L101 0zM60 0l4 11L68 0z"/></g><circle cx="60" cy="42" r="40" fill="url(#card-shine)" opacity=".5"/>` +
    pictures[card.id]!(pip, groups[card.group].color)
}
