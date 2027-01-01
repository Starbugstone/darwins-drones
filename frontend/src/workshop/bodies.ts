import type { Chassis } from '../bot-ui/chassis'
import { angles, clay } from './clay'
import { luma } from './luma'
import { miso } from './miso'
import { custard, origins, pipEar, pipHead, pipPaw, pipTorso, pivot, type Piece } from './sculpt'
import { zip } from './zip'

function cottonTail(): Piece[] {
  const c = clay(pivot('tail', origins.body))
  c.bean([0, 1.2, .03], [.33, .27, .32], custard)
  for (const a of angles(7)) c.bean([.2 * Math.cos(a), 1.23 + .05 * Math.cos(3 * a), .03 + .2 * Math.sin(a)], [.17, .19, .17], custard)
  c.bean([0, 1.4, .06], [.17, .13, .16], custard)
  return [{ joint: 'tail', parts: c.parts }]
}

const pip = [
  () => [pipHead()], () => [pipEar('earL')], () => [pipEar('earR')],
  pipTorso, cottonTail, () => pipPaw(-1), () => pipPaw(1),
]

export const sculptors = { pip, scout: miso, racer: zip, acrobat: luma }

export function bodyParts(body: Chassis): Piece[] {
  return sculptors[body].flatMap(make => make())
}
