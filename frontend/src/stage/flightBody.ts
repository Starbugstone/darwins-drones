import type { Chassis } from '../bot-ui/chassis'
import type { Relief } from './pip'

const foam = [0x064761, 0x07afa8, 0x45ffbc, 0xb5ffeb]
const tread = [0x090930, 0x2a2150, 0x484976, 0x726aa1]
const flame = [0x741045, 0xe32339, 0xff6138, 0xffc15e]
const wing = [0x35107e, 0x8048ff, 0x3aa9f3, 0x81fffa]
const sides = [-1, 1] as const

// Keep round parts circular right out at the corners of the collision
// disc. A spinning fan has to turn about exactly the same point as its hub.
export const hubs = {
  scout: { x: 30.55, y: 79, radius: 25.45, height: 73.55, scale: .888 },
  racer: { x: 32, y: 68, radius: 29.5, height: 68.7, scale: .932 },
}

// A small, shaded relief for the flight, in the same three layers as the
// turntable. The scarf slips behind the chin, the pin stays in front of it.
export function flightBody(chassis: Chassis, body: number[], tools: Relief) {
  const { part, dome, ribbon, star, ornament, halo, glass, coral, gold, ice, white, rose } = tools

  function back() {
    if (chassis === 'scout') {
      part('earR')
      dome(76, 19, 1.65, 12, glass, .23)
      for (let k = 0; k < 3; k++) dome(75 - k * .5, 19 + k * 2.2, 3.2, 1.4, gold, .15)
      dome(78, 9.5, 6.72, 6.58, foam)
      dome(79.4, 9.3, 4.5, 4.3, ice)
      dome(78.6, 8.3, 1.4, 1.4, white)
      part('motor')
      dome(51, 77.5, 32, 13, body, 0, .39)
      dome(51, 85.9, 29, 6.1, foam, 0, .52)
      dome(51, 85.9, 24.9, 4.9, glass, 0, .45)
      for (const sign of sides) dome(51 + sign * 12.5, 85.5, 3.6, 3.3, gold)
      for (const i of [-1, 0, 1]) dome(51 + i * 3, 85.8, .88, 2.24, tread, .24)
    } else if (chassis === 'racer') {
      for (const s of sides) {
        part(s < 0 ? 'earL' : 'earR')
        ribbon([23 * s + 50, 65, 43 * s + 50, 59, 45 * s + 50, 35, 46 * s + 50, 15], 14, body, .92)
        dome(50 + 41 * s, 40, 4.45, 1.55, flame, .33 * s)
        dome(50 + 42 * s, 35.6, 3.5, 1.16, white, .33 * s)
      }
      part('motor')
      ornament(51, 76, [[-26, -13], [26, -13], [0, 20]], body)
      ornament(51, 76, [[-26, -13], [26, -13], [0, 20]], flame, .76)
      ornament(51, 76, [[-26, -13], [26, -13], [0, 20]], body, .56)
    } else if (chassis === 'acrobat') {
      for (const s of sides) {
        part(s < 0 ? 'earL' : 'earR')
        const x = 50 + s * 31, tilt = .39 * s
        dome(x, 32, 14.5, 29.4, body, tilt, .78)
        dome(x, 32, 12, 25.5, glass, tilt, .78)
        dome(x, 32, 10.1, 22.9, wing, tilt, .78)
        dome(x + s * 4.1, 23, 5.57, 7.15, white, tilt)
        dome(x + s * 4.1, 23, 4.47, 6.08, rose, tilt)
        star(x + s * 4.1, 22.6, 3.81)
        dome(x + s * 2.62, 33.65, 1.45, 1.45, white)
        part(s < 0 ? 'pawL' : 'pawR')
        dome(x, 69, 13.1, 22.5, body, -tilt, .78)
        dome(x, 69, 11.2, 19.8, glass, -tilt, .78)
        dome(x, 69, 9.89, 17.65, rose, -tilt, .78)
        dome(x + s * 1.74, 73, 4.86, 5.68, wing, -tilt)
        star(x + s * 1.74, 73, 3.65)
      }
      part('motor')
      ornament(51, 87, [[-8, -2], [-3, -6.2], [4, -6.2], [8, -2], [0, 11]], ice)
      halo(51, 88, 13.2, .22)
      halo(51, 89.2, 11, -.26)
      dome(39, 85, 2.4, 2.4, rose)
    }
  }

  function screen() {
    if (chassis === 'scout') {
      for (const sign of sides) {
        dome(51 + sign * 36, 47, 8, 13.7, tread, 0, .55)
        dome(51 + sign * 36, 47, 6.7, 11, foam, 0, .63)
      }
      dome(53, 47.8, 37, 22.4, body, .02, .44)
      dome(54.95, 49, 29.5, 18.86, foam, .01, .51)
      dome(54.95, 49, 27.1, 17.08, glass, .01, .5)
      for (const i of [-1, 0, 1]) dome(24.5, 48 + i * 4, 1.94, .94, glass)
    } else if (chassis === 'racer') {
      ornament(48, 25, [[-9, 10], [-7, -15], [-3, -15], [12, 10]], flame)
      dome(53, 48.7, 32.5, 21.4, body, -.065, .79, .29)
      dome(53.8, 49, 28.7, 18.37, flame, -.043, .77, .285)
      dome(53.8, 49.6, 27.3, 16.9, glass, -.043, .77, .28)
      for (const sign of sides) dome(51 + sign * 3.5, 29.6, 1.77, 3.1, white, -.14)
    } else {
      dome(53.5, 47.7, 28, 27, body)
      dome(54.9, 49.2, 25.1, 23.45, gold)
      dome(54.9, 49.2, 23.6, 21.72, glass)
      dome(26.8, 48, 3.81, 5.54, rose)
      star(26.8, 48, 2.83)
    }
    dome(38, 29.7, 3.74, .82, white, -.21)
  }

  function front() {
    for (const sign of sides) {
      if (chassis === 'scout') {
        part(sign < 0 ? 'pawL' : 'pawR')
        const x = 50 + hubs.scout.x * sign
        dome(x, 76, 15.1, 13.9, body)
        dome(x, 79, 14.38, 14.46, glass)
        for (let i = 0; i < 12; i++) {
          const a = i * Math.PI / 6
          dome(x + 13.2 * Math.sin(a), 79 - 13.2 * Math.cos(a), 2.38, 1.95, tread, a, .51)
        }
        dome(x, 79, 11.6, 11.6, foam)
        dome(x, 79, 8.77, 8.77, glass)
        dome(x, 81, 4, 3.37, ice)
        for (const i of [-1, 0, 1]) dome(x + i * 3.94, 74.4 + Math.abs(i), 1.64, 1.88, ice)
      } else if (chassis === 'racer') {
        part(sign < 0 ? 'pawL' : 'pawR')
        const x = 50 + hubs.racer.x * sign
        dome(x, 68, 15.1, 15.2, body)
        dome(x, 68, 13.2, 13.32, flame)
        dome(x, 68, 11.88, 11.84, glass)
        part(sign < 0 ? 'rotorL' : 'rotorR')
        for (let i = 0; i < 7; i++) {
          const a = 2 * i * Math.PI / 7
          dome(x + Math.sin(a) * 7.36, 68 - Math.cos(a) * 7.36, 1.88, 3.43, coral, a - .16)
        }
        dome(x, 68, 4.08, 4.1, gold)
        dome(x, 68, 2.26, 2.26, white)
      }
    }
  }

  return { back, screen, front }
}
