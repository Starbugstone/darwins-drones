export const views = {
  front: [0, 0], right: [90, 0], back: [180, 0], left: [270, 0], top: [0, 68], under: [0, -68],
} as const
export type View = keyof typeof views

const limit = 78
const degrees = (value: number) => ((value % 360) + 360) % 360
const nearest = (value: number, to: number) => value + ((to - value + 540) % 360 + 360) % 360 - 180

/** Pip on a turntable. Yaw is free and pitch stops short of upside down. Both
 * are in degrees. Positive yaw turns her face to the viewer's right, following a drag. */
export function turntable() {
  let yaw = 0, pitch = 0
  let spin = 0, tip = 0
  let held = false
  let goal: { yaw: number; pitch: number } | undefined

  function set(nextYaw: number, nextPitch: number) {
    yaw = nextYaw
    pitch = Math.max(-limit, Math.min(limit, nextPitch))
  }

  function halt() {
    goal = undefined
    spin = tip = 0
  }

  return {
    get yaw() { return yaw },
    get pitch() { return pitch },
    /** Degrees per second. Her ears and scarf trail behind it. */
    get spin() { return spin },
    get moving() { return !!goal || !!spin || !!tip },
    get held() { return held },
    grab() {
      halt()
      held = true
    },
    /** One pointer move, in degrees over `ms`. */
    drag(dYaw: number, dPitch: number, ms: number) {
      if (!held) return
      set(yaw + dYaw, pitch + dPitch)
      const k = Math.min(1, ms / 60), rate = 1000 / Math.max(8, ms)
      spin += (Math.max(-900, Math.min(900, dYaw * rate)) - spin) * k
      tip += (Math.max(-500, Math.min(500, dPitch * rate)) - tip) * k
    },
    /** Let go. A pointer that rested before release leaves nothing spinning. */
    release(restedMs: number, glide: boolean) {
      held = false
      if (!glide || restedMs > 90) spin = tip = 0
    },
    /** Turn by one step, or straight to it when motion is off. */
    nudge(dYaw: number, dPitch: number, glide: boolean) {
      const from = goal ?? { yaw, pitch }
      halt()
      const to = { yaw: from.yaw + dYaw, pitch: Math.max(-limit, Math.min(limit, from.pitch + dPitch)) }
      if (glide) goal = to
      else set(to.yaw, to.pitch)
    },
    show(view: View, glide: boolean) {
      halt()
      const to = { yaw: nearest(yaw, views[view][0]), pitch: views[view][1] }
      if (glide) goal = to
      else set(to.yaw, to.pitch)
    },
    advance(ms: number) {
      if (held) {
        // Holding still settles her ears.
        spin *= Math.exp(-ms / 90)
        tip *= Math.exp(-ms / 90)
        return
      }
      if (goal) {
        const k = 1 - Math.exp(-ms / 110)
        const before = yaw
        set(yaw + (goal.yaw - yaw) * k, pitch + (goal.pitch - pitch) * k)
        spin = ms ? (yaw - before) * 1000 / ms : 0
        if (Math.abs(goal.yaw - yaw) < .1 && Math.abs(goal.pitch - pitch) < .1) {
          set(goal.yaw, goal.pitch)
          halt()
        }
        return
      }
      if (!spin && !tip) return
      const seconds = ms / 1000
      set(yaw + spin * seconds, pitch + tip * seconds)
      const friction = Math.exp(-ms / 420)
      spin *= friction
      tip *= friction
      if (Math.abs(spin) < 2) spin = 0
      if (Math.abs(tip) < 2 || Math.abs(pitch) === limit) tip = 0
    },
    halt,
    /** The nearest named view, for the buttons and screen readers. */
    facing(): View {
      const target = goal ?? { yaw, pitch }
      if (target.pitch > 42) return 'top'
      if (target.pitch < -42) return 'under'
      const turn = degrees(target.yaw)
      if (turn < 45 || turn >= 315) return 'front'
      if (turn < 135) return 'right'
      return turn < 225 ? 'back' : 'left'
    },
  }
}

export type Turntable = ReturnType<typeof turntable>
