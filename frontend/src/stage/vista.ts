import { brushes, type Brushes } from './vista/brush'
import { ice, crystal } from './vista/hollows'
import { magma } from './vista/caldera'
import { thorns } from './vista/grove'

const scenes = {
  ice:     { draw: ice,     sky: '#154e78', light: '#43d8cd', shade: '#434cb6', mist: '#6bead9' },
  crystal: { draw: crystal, sky: '#2a3480', light: '#38a8ed', shade: '#a452ff', mist: '#889eff' },
  magma:   { draw: magma,   sky: '#643153', light: '#ff793e', shade: '#bf3768', mist: '#ff9369' },
  thorns:  { draw: thorns,  sky: '#12505b', light: '#4cd590', shade: '#4e4cb4', mist: '#6de6bd' },
}

type Theme = keyof typeof scenes

// The far side of the chasm. Each successive vault covers a little more of
// the skylight. Keep the horizon broken so it can't suggest a playable floor.
function depths(b: Brushes, theme: Theme) {
  const { fill, ramp, glow, local, random } = b
  const { sky, light, shade, mist } = scenes[theme]
  const heat = theme === 'magma'
  fill('M-1 -1H1001V501H-1Z', ramp(0, 0, 0, 500, '#0f173d', sky, sky, '#111438'))
  glow(354, heat ? 363 : 198, 340, 295, light + 'b0')
  glow(713, heat ? 307 : 228, 316, 258, light + 'b0')
  glow(139, 263, 380, 261, shade + 'a4')
  glow(902, 160, 269, 237, shade + '91')

  local(theme === 'thorns' ? 1000 : 0, heat ? -55 : 0, theme === 'thorns' ? -1 : 1, 1, () => {
    fill(`M-8 -5H1010V330L956 266Q927 159 878 162L855 175C829 185 823 207 815 236
      L810 195L784 122Q752 99 724 128L710 163L702 141Q662 170 664 249L645 232
      Q632 198 624 222L613 299L603 310C594 166 573 167 556 142L551 130
      Q512 97 502 146L475 178L462 243L457 205Q426 166 401 192L374 238L376 208
      Q361 138 311 148C253 148 228 242 214 252L205 311L183 246L164 208
      Q132 199 119 231L77 282L-8 343Z`, ramp(0, 61, 0, 315, '#0d1138cb', '#11154008'))
    fill(`M-8 178L95 120L137 164C154 194 150 217 162 226L174 225Q193 187 198 166
      L226 151Q219 208 191 235L184 272L214 247L212 258Q192 276 187 330L238 318
      L284 291L292 234L300 227Q300 256 324 279L350 249L366 248L370 263L383 247
      C417 212 407 161 427 138L431 158Q416 192 430 214Q436 246 473 254L489 274
      Q541 257 564 209L580 205L594 180L597 196Q605 239 637 277L688 290Q729 287 730 208
      L739 196L765 246L807 264L844 221L858 114L927 167L1010 100V510H-8Z`,
    ramp(0, 170, 0, 383, '#12153c58', '#101138b5'))
  })

  // Sightlines through the high galleries. Keep both ends soft since the
  // preview leaves much more of the vaulted roof exposed.
  for (const x of [256, 357, 418, 676, 857]) {
    local(x + 32 * random() - 69, 175, 1, 1, () => {
      glow(0, 0, 14 + random() * 42, 242, mist + '37')
    }, .52)
  }
  // Strands of low cloud recede into the opening.
  fill(`M121 372Q187 301 266 327C333 351 358 273 440 302Q498 324 559 293
    C615 266 691 284 699 301Q711 312 742 293Q841 243 956 314V498H121Z`,
  ramp(0, 282, 0, 407, mist + '32', mist + '00'))
  fill(`M208 379Q238 292 350 322C415 342 460 288 517 297Q466 303 472 322
    Q501 316 527 331Q547 301 588 312C640 327 736 281 787 311Q703 310 691 330
    Q752 317 791 354L819 463H189Z`, ramp(0, 295, 0, 384, mist + '39', mist + '00'))
  glow(520, 325, 448, 98, mist + '5c')
}

// A single opaque painting, in a 1000 × 500 design space. The caller owns
// the backing scale, parallax, collision outlines and moving lights.
export function paintVista(
  ctx: CanvasRenderingContext2D, w: number, h: number, theme: Theme, seed: number, preview: boolean,
): void {
  if (w <= 0 || h <= 0) return
  ctx.save()
  ctx.scale(w / 1000, h / 500)
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  const b = brushes(ctx, seed)
  const { mist, draw } = scenes[theme]
  depths(b, theme)
  draw(b)

  b.glow(293, 369, 335, 65, mist + '3d')
  b.glow(709, 342, 255, 74, mist + '35')
  if (preview) b.glow(498, 238, 231, 210, mist + 'ab')
  const vignette = ctx.createRadialGradient(500, 247, 148, 500, 247, 579)
  vignette.addColorStop(0, preview ? '#0a103000' : '#080e2a39')
  vignette.addColorStop(.68, '#0e102e26')
  vignette.addColorStop(1, '#080d28bc')
  ctx.fillStyle = vignette
  ctx.fillRect(0, 0, 1000, 500)
  ctx.restore()
}
