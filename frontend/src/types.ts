import type { Chassis } from './bot-ui/chassis'

export type Lang = 'en' | 'fr'
export type Pace = 'eco' | 'balanced' | 'performance' | 'maximum'

export interface Weights {
  finish: number
  progress: number
  checkpoint: number
  health: number
  /** The only one that may go up to 10. The others end at 3. */
  time: number
  damage: number
  /** Always scores zero, because Pip no longer turns. The engine still expects it in every plan. */
  spin: number
  loss: number
}

/** Extra rewards, for how Pip flies. A missing one is 0 and changes nothing. */
export type Extra =
  | 'miss' | 'centre' | 'near' | 'idle' | 'detour'
  | 'up' | 'down' | 'left' | 'right'
  | 'jumpy' | 'height' | 'dance'
  | 'impact' | 'speed' | 'launch' | 'glide' | 'turn' | 'clean' | 'fast'

/** Absolute x positions along the solid outline, with start < tip < end. */
export interface Hazard {
  kind: 'ice' | 'magma' | 'thorns'
  side: 'floor' | 'roof'
  start: number
  tip: number
  end: number
}

export interface CourseSection {
  shape: 'straight' | 'rise' | 'dip' | 'arch' | 'slalom' | 'chimney' | 'drop' | 'random'
  difficulty: 'easy' | 'medium' | 'hard' | 'random'
  /** Omit for a section without hazards. */
  hazard?: 'none' | Hazard['kind'] | 'random'
}

export interface RoutePlan {
  version: 4
  /** Nonzero uint32 for the plan, independent of the level's training seed. */
  seed: number
  screens: number
  /** Custom routes only. One layout choice from 0 to 4 per screen, even after edits. */
  picks?: number[]
}

/** A room's stamp travels with it when reordered. The flight seed varies its walls. */
export type RoomCard = {
  kind: LevelView['rooms'][number]['kind'] | 'random'
  difficulty: LevelView['rooms'][number]['difficulty']
  hazard: LevelView['rooms'][number]['hazard']
  mover: 'none'
  stamp: number
}

/** A cave made of rooms, with shafts and passages that double back. */
export interface RoomPlan {
  version: 5
  /** Nonzero uint32 for the plan, independent of the level's training seed. */
  seed: number
  rooms: number
  /** One card per room in Custom. The Vertical caves preset omits this. */
  plan?: RoomCard[]
  /** Only a route made of screens has these. */
  screens?: undefined
  picks?: undefined
}

export interface Config {
  /** Omitted for Pip, including every level saved before body selection. */
  chassis?: Chassis
  population: number
  generations: number
  visible?: number
  style: 'starter' | 'breeze' | 'chamber' | 'gentle' | 'random' | 'custom'
  /** Absent on single-room saves from before scrolling courses. */
  route?: RoutePlan | RoomPlan
  /** Custom caves only. One editable shape, difficulty and hazard per scrolling screen. */
  sections?: CourseSection[]
  preset: 'balanced' | 'speed' | 'safety' | 'precision'
  weights: Weights
  /** Only the values that aren't 0, from -3 to 3. Left out if there are none. */
  extras?: Partial<Record<Extra, number>>
  /** New cavern plans use the current sensors with or without early waypoints. */
  waypoints?: boolean
  /** Two card slots. Older saves can have manual weights, three or five slots. */
  cards?: (string | null)[]
}

export const defaultVisible = 12

export function defaultConfig(): Config {
  return {
    population: 256,
    generations: 10,
    visible: defaultVisible,
    style: 'chamber',
    route: { version: 4, seed: crypto.getRandomValues(new Uint32Array(1))[0] || 1, screens: 2 },
    preset: 'balanced',
    cards: ['far', null],
    weights: {
      finish: 0, progress: .3, checkpoint: 0, health: 0,
      time: 0, damage: 0, spin: 0, loss: 0,
    },
  }
}

/** One value per jet, always in this order. Each jet is named after the way it
 * pushes Pip, in fixed screen directions. Its puff leaves on the other side. */
export type Jets = [up: number, down: number, left: number, right: number]

export interface Frame {
  t: number
  x: number
  y: number
  a: number
  hp: number
  memory: number[]
  rays: number[][]
  /** Speed-adjusted ray readings while the active gate is in a Great cavern. */
  clearance?: number[]
  /** The last two signed commands, positive right and up. Both start at zero. */
  choices?: [horizontal: number, vertical: number]
  /** The power each jet really applied, from 0 to 1, after its build-up. Older recordings omit it. */
  jets?: Jets
}

export interface Course {
  /** Total width of the cave, including every screen. */
  length: number
  height: number
  /** One screen spans 64 units on a scrolling course. */
  screenWidth?: number
  /** Upper bound on elapsed time across all legs. */
  timeLimitMs?: number
  /** Per-target allowances in flight order, including the finish. */
  gateLimitsMs?: number[]
  /** One gate per screen boundary, excluding the finish. The first also sets gate and gateWindow. */
  checkpoints?: Array<{ x: number, window?: [lowY: number, highY: number] }>
  gate: number
  finish: number
  /** Checkpoint opening in ascending illustration units. Omit for full height. */
  gateWindow?: [lowY: number, highY: number]
  /** Finish opening in ascending illustration units. Omit for full height. */
  finishWindow?: [lowY: number, highY: number]
  roof: number[][]
  floor: number[][]
  hazards?: Hazard[]
}

/** Game units, positive y up. */
export type Point = [x: number, y: number]

export interface LevelView {
  layout: 5
  size: Point
  start: Point
  timeLimitMs: number
  gateLimitsMs?: number[]
  /** Outer boundary followed by solid islands. Rings omit the repeated closing point. */
  rings: Point[][]
  rooms: Array<{
    kind: 'hall' | 'passage' | 'shaft-up' | 'shaft-down' | 'hook-up' | 'hook-down' | 'zigzag' | 'cavern'
    difficulty: 'easy' | 'medium' | 'hard'
    hazard: 'none' | Hazard['kind']
    x0: number
    y0: number
    x1: number
    y1: number
    gates: [from: number, toExclusive: number]
  }>
  /** In flight order, finish last. a..b admits the centre, span covers the whole opening. */
  gates: Array<{ a: Point, b: Point, span: [Point, Point], dir: Point, room: number, turn: boolean }>
  hazards: Array<{ kind: Hazard['kind'], shape: [Point, Point, Point], room: number }>
}

/** Narrow with `'level' in recording`. */
export type Geometry = Course | { level: LevelView }

/** Observations in elapsed game ms, independent of configured reward signs.
 * Ties are retained, with the terminal event last. Progress marks each new
 * tenth of valid distance. Missing annotations on older recordings mean
 * unknown events, even when a pose appears to cross a gate. */
export interface FlightEvent {
  t: number
  kind: 'progress' | 'impact' | 'checkpoint' | 'finish' | 'loss' | 'timeout'
  /** Exact HP remaining after this impact tick, when recorded. */
  hp?: number
  /** Position and angle after contact on the same impact tick, when recorded. */
  pose?: [x: number, y: number, a: number]
}

export type Sample = Geometry & {
  /** First layout of this one-based generation. Points are [tMs, x, y, a, hp, up, down, left, right].
   * The last four are the power each jet applied, as whole numbers from 0 to 100. Older
   * recordings end at hp. */
  generation: number
  tracks: number[][][]
  /** Absolute deadline at the final pose of each pilot. */
  trackDeadlinesMs?: number[]
  /** Tick events for tracks[0], followed by a list for each remaining pilot. */
  leadEvents?: FlightEvent[]
  otherEvents?: FlightEvent[][]
  /** Best valid course progress at each pose, in ten-thousandths. */
  trackProgress?: number[][]
  /** Travel ray for each sampled pose, normalized and scaled by 32767. */
  trackHeadings?: Point[][]
  /** One per recorded track in ascending slot order. Legacy samples omit this. */
  pilots?: { slot: number, origin: 'unchanged' | 'mutated' | 'fresh' }[]
}

export type Tape = Geometry & {
  frames: Frame[]
  /** Scrolling comparison lead (latest) only. */
  leadEvents?: FlightEvent[]
}

export interface Run {
  deadlineMs?: number
  finished: boolean
  /** All intermediate gates passed in order, even if the finish was missed. */
  checkpoint: boolean
  /** Scrolling courses only. All intermediate gates, including turns, excluding the finish. */
  passedCheckpoints?: number
  checkpointCount?: number
  /** Best valid fraction of the full distance from launch to finish. */
  progress: number
  hp: number
  ms: number
  tape: Tape
}

export interface Stats {
  trials: number
  completion: number
  progress: number
  meanHp: number
  medianMs: number | null
}

export interface Validation {
  seeds: [number, number, number]
  initial: Stats
  champions: { generation: number, stats: Stats }[]
}

export interface Comparison {
  seed: number
  early: Run
  latest: Run
  earlyStats: Stats
  latestStats: Stats
}

/** What one flight was like. Seconds and HP are plain numbers, shares go from 0 to 1.
 * null means that this flight had nothing to measure. */
export interface Measured {
  finished: boolean
  progress: number
  /** Gates passed in order, out of gateCount. */
  gates: number
  gateCount: number
  /** Gates and finish that lie behind her at the end, and that she never passed. */
  missed: number
  /** Gates she first flew past and then passed after all. */
  back: number
  /** Mean distance from the middle of the gates she crossed, in body widths. */
  middle: number | null
  /** HP lost. */
  lost: number
  time: number
  /** Seconds near a wall, and seconds without moving. */
  near: number
  still: number
  /** Extra way as a share of the way she got ahead. */
  detour: number | null
  /** Seconds at full power for each jet. */
  up: number
  down: number
  left: number
  right: number
  /** Changes of power. One jet from off to full counts as 1. */
  jumpy: number
  /** Share of the way that she covered in the upper half of the cave. Waiting there adds nothing.
   * In a cave made of rooms, the free space around her decides which half it is. */
  high: number | null
  bobs: number
  impact?: number
  speed?: number
  launch?: number
  glide?: number
  turn?: number
  clean?: number
  fast?: number
}

/** The bot from before this training and the bot after it, in the same 16 fresh caves.
 * Entry i of both lists is the same cave. */
export interface Changes {
  /** Before: the winner of the previous level, or this bot's first champion if there was none.
   * 'none' means that a new bot has flown one generation, so there is nothing to compare yet.
   * Both lists then show the same bot. */
  from: 'previous' | 'first' | 'none'
  before: Measured[]
  after: Measured[]
  /** Mean points per flight in `after` for each reward. Extra rewards appear only if the plan uses them. */
  earned: Record<string, number>
}

export interface Summary {
  best: number
  median: number
  completion: number
  progress: number
  meanHp: number
  terms: Record<string, number>
  /** Sum of Trial.ms over this completed generation's three training trials per pilot. */
  simulatedMs?: number
}

/** After the last generation her best pilots fly the same new caves, one pilot per reply.
 * The best of them becomes the champion, by the player's own rewards. */
export interface Exam {
  pilots: number
  caves: number
  flown: number
  /** Caves that the winner finished. Only the last reply has it. */
  finishes?: number
}

export interface Snapshot {
  generation: number
  evaluated: number
  population: number
  /** All generations are complete. The final exam can still be ahead. */
  done: boolean
  summary?: Summary
  comparison?: Comparison
  sample?: Sample
  validation?: Validation
  exam?: Exam
}

export function examAhead({ exam }: Snapshot) {
  return !!exam && exam.flown < exam.pilots
}

export interface CheckpointSource {
  mode: 'resume' | 'continue'
  bytes: Uint8Array
  generation: number
}

export interface TrainingStart {
  memories?: string[]
  configJson: string
  seed: number
  memory?: { mode: 'new' } | CheckpointSource
}

export type TrainingRequest = TrainingStart | 'advance' | { visible: number }
export type TrainingReply = { snapshot: Snapshot, checkpoint?: Uint8Array } | { error: string }
