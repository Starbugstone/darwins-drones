import { expect, it } from 'vitest'
import { turntable, views, type View } from './turntable'

function settle(table: ReturnType<typeof turntable>, ms = 6000) {
  for (let t = 0; t < ms && table.moving; t += 16) table.advance(16)
}

it('shows every side, and reaches each one from anywhere', () => {
  const table = turntable()
  for (const view of [...Object.keys(views), ...Object.keys(views).reverse()] as View[]) {
    table.show(view, true)
    // The buttons light up at once, not when she arrives.
    expect(table.facing()).toBe(view)
    settle(table)
    expect(table.moving).toBe(false)
    expect(table.facing()).toBe(view)
    expect(table.pitch).toBe(views[view][1])
  }
})

it('takes the short way round after several turns', () => {
  const table = turntable()
  for (let i = 0; i < 29; i++) table.nudge(45, 0, false)
  expect(table.yaw).toBe(1305)
  table.show('front', false)
  expect(table.yaw).toBe(1440)
  for (let i = 0; i < 100; i++) table.nudge(-45, 0, false)
  table.show('left', false)
  expect(((table.yaw % 360) + 360) % 360).toBe(270)
})

it('turns freely sideways and never tips her upside down', () => {
  const table = turntable()
  table.grab()
  for (let i = 0; i < 100; i++) table.drag(9, 9, 16)
  expect(table.yaw).toBe(900)
  expect(table.pitch).toBeLessThan(90)
  for (let i = 0; i < 100; i++) table.drag(0, -9, 16)
  expect(table.pitch).toBeGreaterThan(-90)
})

it('glides to a stop after a flick, and stays put without motion or after a rest', () => {
  const flick = (restedMs: number, glide: boolean) => {
    const table = turntable()
    table.grab()
    for (let i = 0; i < 8; i++) table.drag(6, 0, 16)
    table.release(restedMs, glide)
    const from = table.yaw
    settle(table)
    expect(table.moving).toBe(false)
    return table.yaw - from
  }
  expect(flick(10, true)).toBeGreaterThan(20)
  expect(flick(10, true)).toBeLessThan(400)
  expect(flick(200, true)).toBe(0)
  expect(flick(10, false)).toBe(0)
})

it('jumps straight to a view when motion is off', () => {
  const table = turntable()
  table.show('right', false)
  expect([table.yaw, table.moving, table.spin]).toEqual([90, false, 0])
  table.nudge(15, 15, false)
  expect([table.yaw, table.pitch, table.moving]).toEqual([105, 15, false])
})
