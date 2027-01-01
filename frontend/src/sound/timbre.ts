import type { Chassis } from '../bot-ui/chassis'

// A common synthesiser gives the same robot a recognisable sound in a short
// flight call and a longer Workshop word. Resonance scales the vowel cavities.
export const timbres = {
  pip: { resonance: 1, air: .42, carrier: 2.06, depth: .19, attack: .52, flutter: .021 },
  scout: { resonance: .8, air: .21, carrier: 1.01, depth: .12, attack: .23, flutter: .011 },
  racer: { resonance: 1.12, air: .6, carrier: 2.96, depth: .38, attack: .8, flutter: .027 },
  acrobat: { resonance: 1.19, air: .34, carrier: 2.52, depth: .21, attack: .37, flutter: .037 },
}

export function buzz(body: Chassis, phase: number, t: number) {
  const { carrier, depth, attack } = timbres[body]
  const wave = Math.sin(phase + (depth + attack * (1 - t) ** 4) * Math.sin(carrier * phase))
  if (body === 'scout') return .78 * wave + .22 * Math.sin(.5 * phase)
  if (body === 'acrobat') return .82 * wave + .18 * Math.sin(2.013 * phase)
  return wave
}

// Choose every take before refilling the bag. Don't play the last one of
// the previous bag again at the boundary, even across a pause or a seek.
export function takes(count: number, random = Math.random) {
  let remaining: number[] = [], last = -1
  return () => {
    if (!remaining.length) remaining = Array.from({ length: count }, (_, i) => i)
    const choices = remaining.filter(i => i !== last)
    last = last < 0 ? 0 : choices[Math.floor(random() * choices.length)]
    remaining.splice(remaining.indexOf(last), 1)
    return last
  }
}
