import {
  BackSide, BufferGeometry, Color, DirectionalLight, DoubleSide, Float32BufferAttribute, Group, Matrix4, Mesh, MeshBasicMaterial,
  MeshDepthMaterial, NeutralToneMapping, PerspectiveCamera, Plane, PlaneGeometry, PMREMGenerator, PointLight, Points, Scene, TorusGeometry,
  Vector3, Vector4, WebGLRenderer, WebGLRenderTarget, type Object3D,
} from 'three'
import { angles, clay, oval, type Finish, type Paint, type Part } from './clay'
import { bent, createBurst, createFinishes, createGlow, createMotes, type Flex } from './finishes'
import type { Look } from '../guest'
import { bodyOf } from '../bot-ui/chassis'
import { bodyParts, sculptors } from './bodies'
import { headwear } from './outfits'
import { ease, type Pose } from './performance'
import { faceSlope, knitScarf, nearHead, ownScarf, paint, pin, sharedParts, skeleton, type Joint, type Piece } from './sculpt'
import { pacer, type Pacer } from './steps'

const ground = -3.95, perch = .02

function geometry(part: Part, finish: Finish, flexible: boolean) {
  const shape = new BufferGeometry()
  const set = (name: string, values: number[], size: number) => shape.setAttribute(name, new Float32BufferAttribute(values, size))
  set('position', part.positions, 3)
  set('normal', part.normals, 3)
  if (finish === 'coat') set('tone', part.tones, 1)
  else {
    set('color', part.colors, 3)
    if (finish !== 'aura') set('gleam', part.gleams, 1)
  }
  if (flexible) set('along', part.along, 1)
  shape.setIndex(part.indices)
  return shape
}

// The softboxes of the original portrait, as seen in Pip's reflections.
function studio() {
  const scene = new Scene()
  scene.background = new Color().setRGB(.15, .13, .25)
  const box = (x: number, y: number, z: number, color: number, power: number, wide: number, tall = wide) => {
    const light = new Mesh(new PlaneGeometry(wide, tall), new MeshBasicMaterial({ side: DoubleSide }))
    light.material.color.setHex(color).multiplyScalar(power)
    light.position.set(x, y, z)
    light.lookAt(0, 0, 0)
    scene.add(light)
  }
  box(-4.2, 7.3, 5.7, 0xfff0ce, 5.5, 4.1)
  box(3.6, 1.8, 6.5, 0xffe0d3, 1.5, 5.2)
  box(.7, 6.7, -2.9, 0xfff090, 6, 3.6, 2)
  box(4.6, 1.2, -4.1, 0x31faff, 9, 1.5, 5.4)
  box(-5.2, -.1, -2, 0x64d9ff, 6.5, 1.9, 5)
  box(-1.8, -6.1, 2.1, 0xcb96ff, .9, 4.8)
  box(1.3, -5, -2.8, 0x46eeff, 2.4, 3, 3.9)
  return scene
}

function plinth(): Piece['parts'] {
  const c = clay()
  const hull = paint('satin', [[0, 0x0a1433], [.6, 0x1b2f68], [1, 0x36539c]]), deck = paint('satin', 0x13244f)
  const steel = paint('gold', 0x7f9ed6), neon = paint('gloss', 0x3df0ff, 1.15), teal = paint('gloss', 0x1c86a8, .35)
  const amber = paint('gloss', 0xffb64d, .9)
  const rows: [number, number, Paint][] = [
    [-.62, .05, hull], [-.62, 2.95, hull], [-.54, 3.3, hull], [-.26, 3.5, neon], [-.2, 3.5, hull], [-.08, 3.44, steel], [0, 3.32, steel],
    [.01, 3.16, deck], [0, 2.66, neon], [0, 2.59, deck], [-.015, 1.86, teal], [-.015, 1.8, deck], [0, .05, deck],
  ]
  c.weave(rows.map(([z, r]) => angles(96).map(a => [r * Math.cos(a), r * Math.sin(a), z])), rows.slice(0, -1).map(row => row[2]))
  // Uneven marks round the rim show how far she has turned.
  for (const [i, a] of angles(36).entries()) {
    const quarter = i % 9 === 0
    const place = { turn: [0, 0, a * 180 / Math.PI] }
    c.bean([2.91, 0, .01], quarter ? [.17, .1, .03] : [.09, .022, .02], quarter ? amber : steel, [0, 0, 0], place)
  }
  // Two chevrons mark the front.
  for (const r of [2.28, 2.06]) {
    for (const side of [-1, 1]) c.bean([side * .13, -r, .01], [.17, .034, .02], amber, [0, 0, side * 32])
  }
  c.patch(angles(48).map(a => oval(a)), (u, v, d) => [2.5 * u, 2.5 * v, .03 + d],
    [[1, 0, pool], [.8, 0, pool], [.6, 0, pool], [.4, 0, pool], [.2, 0, pool], [.02, 0, pool]])
  return c.parts
}
const pool: Paint = { ...paint('aura', [[0, 0], [.45, 0x04304a], [1, 0x35b9d6]]), radial: true }

function points(count: number) {
  const seeds: number[] = []
  // Evenly spread directions, so a burst has no empty side.
  for (let i = 0; i < count; i++) {
    const y = 1 - 2 * (i + .5) / count, r = Math.sqrt(1 - y * y), a = i * 2.39996
    seeds.push(r * Math.cos(a), y, r * Math.sin(a), (i * .618034) % 1)
  }
  const shape = new BufferGeometry()
  shape.setAttribute('position', new Float32BufferAttribute(new Float32Array(count * 3), 3))
  shape.setAttribute('seed', new Float32BufferAttribute(seeds, 4))
  return shape
}

function release(gl: WebGL2RenderingContext, renderer?: WebGLRenderer) {
  try {
    renderer?.dispose()
  } finally {
    if (!gl.isContextLost()) {
      if (renderer) renderer.forceContextLoss()
      else gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }
}

export interface Plan {
  look: Omit<Look, 'name' | 'expression'>
  /** Without the extras, for a device that was too slow for them before. */
  light?: boolean
  /** False once nobody waits for the scene any more. The work then stops. */
  wanted(): boolean
}

/** Builds her stage in steps, so the page keeps answering. What it draws with is
 * ready by the end. Undefined when this browser can't draw in 3D, or when the
 * scene is no longer wanted. The flat portrait stays. */
export async function createScene(canvas: HTMLCanvasElement, plan: Plan) {
  let gl: WebGL2RenderingContext | null = null
  let renderer: WebGLRenderer | undefined
  try {
    gl = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' })
    if (!gl) return
    renderer = new WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true })
    // Three asks each shader for its log, and the page would freeze until it is
    // compiled. The pacer checks them once they are ready.
    renderer.debug.checkShaderErrors = false
    return await build(gl, renderer, plan, pacer(gl, renderer, plan.wanted))
  } catch {
    try {
      if (gl) release(gl, renderer)
    } catch {
      // The page falls back to the flat portrait either way.
    }
  }
}

/** The softboxes as her finishes reflect them. The generator makes its shaders
 * just before it draws with them, so a first round only has them compiled. */
async function reflect(renderer: WebGLRenderer, { done }: Pacer) {
  let drawing = false
  const stand = new Proxy(renderer, { get: (real, name) => Reflect.get(real, name === 'render' && !drawing ? 'compile' : name) })
  const prefilter = new PMREMGenerator(stand), room = studio()
  prefilter.fromScene(room, .035).dispose()
  await done()
  drawing = true
  const reflections = prefilter.fromScene(room, .035)
  await done()
  prefilter.dispose()
  strip(room)
  return reflections
}

async function build(gl: WebGL2RenderingContext, renderer: WebGLRenderer, { look, light }: Plan, pace: Pacer) {
  renderer.setClearColor(0, 0)
  renderer.toneMapping = NeutralToneMapping
  renderer.toneMappingExposure = 1.02
  renderer.shadowMap.enabled = !light

  const scene = new Scene(), camera = new PerspectiveCamera(24, 1, 4, 60)
  const finishes = createFinishes()
  await pace.step()
  const reflections = await reflect(renderer, pace)
  finishes.light(reflections.texture)

  const key = new DirectionalLight(0xfff0d2, 1.9)
  key.position.set(-5, 9, 8)
  key.castShadow = !light
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.radius = 5
  key.shadow.bias = -.0006
  key.shadow.normalBias = .035
  Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5.4, bottom: -5.4, near: 2, far: 24 })
  const rim = new DirectionalLight(0x4df4ff, 2.1), edge = new DirectionalLight(0x86b8ff, 1.1)
  rim.position.set(6, 2.4, -7)
  edge.position.set(-7, 1, -4)
  const uplight = new PointLight(0x3fe8ff, 16, 9)
  uplight.position.set(0, ground + .5, .6)
  scene.add(key, rim, edge, uplight)

  const stand = new Group(), base = new Group(), tilt = new Group(), turn = new Group(), figure = new Group()
  // A round stand would reach below the picture this close to the camera. This one
  // is flatter, like the flat portrait's pedestal, and its marks still turn with her.
  stand.scale.set(1, .4, .5)
  stand.position.y = ground
  figure.position.y = -.12
  scene.add(stand.add(base), tilt.add(turn.add(figure)))

  const joints = {} as Record<Joint, Group>
  const home = {} as Record<Joint, Vector3>
  for (const { joint, position } of skeleton) {
    joints[joint] = new Group()
    joints[joint].name = joint
    home[joint] = new Vector3(...position)
    joints[joint].position.copy(home[joint])
  }
  for (const { joint, parent } of skeleton) (parent ? joints[parent] : figure).add(joints[joint])

  const bends = { earL: { value: new Vector4() }, earR: { value: new Vector4() }, flutter: { value: new Vector4() }, curl: { value: new Vector4() } }
  function assemble({ joint, parts, flexible = false }: Piece) {
    const flex: Flex | undefined = flexible ? bends[joint as keyof typeof bends] : undefined
    return Array.from(parts, ([finish, part]) => {
      const mesh = new Mesh(geometry(part, finish, flexible), finishes.get(finish, flex))
      const solid = finish !== 'aura'
      mesh.castShadow = solid && finish !== 'glass'
      // Shadows follow the unbent shape, so bending parts don't receive them.
      mesh.receiveShadow = solid && !flexible
      return { joint, mesh }
    })
  }
  /** Has the shaders of new materials compiled. Three would do that when it first draws with them. */
  const compiled = new Set<unknown>()
  async function compile(items: (Mesh | Points)[]) {
    for (const item of items) {
      if (compiled.has(item.material)) continue
      compiled.add(item.material)
      renderer.compile(item, camera, scene)
      await pace.step()
    }
  }
  const face = sharedParts().flatMap(assemble)
  for (const { joint, mesh } of face) joints[joint].add(mesh)
  await compile(face.map(({ mesh }) => mesh))

  // The ceiling follows Pip's bending ears, the rigid aerial, wing tips
  // and each hat. Most of the time the whole model fits without ducking.
  function samples(pieces: Piece[]) {
    const points: { joint: Joint; spots: Vector4[] }[] = []
    for (const { joint, parts } of pieces) {
      if (!['earL', 'earR', 'aerial', 'wingL', 'wingR', 'hat'].includes(joint)) continue
      const spots: Vector4[] = []
      for (const { positions: p, along } of parts.values()) {
        for (let i = 0; i < along.length; i += 17) spots.push(new Vector4(p[3 * i], p[3 * i + 1], p[3 * i + 2], along[i]))
      }
      points.push({ joint, spots })
    }
    return points
  }
  for (const { mesh } of assemble({ joint: 'body', parts: plinth() })) {
    mesh.castShadow = false
    base.add(mesh)
  }

  const pulse = { value: 1 }
  const halo = createGlow(0x1fb6ff, .62, pulse)
  const glows: Mesh[] = []
  for (const [joint, radius] of [['ringL', .966], ['ringR', .966], ['ringB', .613]] as const) {
    const glow = new Mesh(new TorusGeometry(radius, radius * .27, 14, 56).rotateX(Math.PI / 2), halo)
    glows.push(glow)
    joints[joint].add(glow)
  }
  const burst = createBurst(), motes = createMotes()
  const sparks = new Points(points(54), burst), dust = new Points(points(22), motes)
  sparks.frustumCulled = dust.frustumCulled = false
  sparks.visible = false
  scene.add(sparks, dust)

  // A separate cache per slot keeps the cost proportional to the number
  // of individual parts, even after trying thousands of different outfits.
  type Slot = 'body' | 'hat' | 'wrap' | 'pin'
  type Kit = { pieces: ReturnType<typeof assemble>; tips: ReturnType<typeof samples> }
  const wardrobe = new Map<string, Kit>()
  // Yield between pieces of the first model. A later body change can reuse
  // its meshes immediately, even after the stage has moved between pages.
  const first = bodyOf(look.chassis)
  const initial: Kit = { pieces: [], tips: [] }
  const sculpture: Piece[] = []
  for (const sculpt of sculptors[first]) {
    await pace.step()
    const parts = sculpt()
    sculpture.push(...parts)
    const made = parts.flatMap(assemble)
    initial.pieces.push(...made)
    await compile(made.map(({ mesh }) => mesh))
  }
  initial.tips = samples(sculpture)
  sculpture.length = 0
  wardrobe.set('body/' + first, initial)
  const worn: Partial<Record<Slot, Kit>> = {}
  let model = first
  let dirty = true
  let lastPose: Pose | undefined, lastYaw = 0, lastPitch = 0
  let popping = 1, washing = 1, breeze = 0, whirl = 0
  let bouncing: Exclude<Slot, 'body'> = 'hat'

  function wear(slot: Slot, value: string, make: () => Piece[]) {
    const key = slot + '/' + value
    let kit = wardrobe.get(key)
    if (!kit) {
      const parts = make()
      kit = { pieces: parts.flatMap(assemble), tips: samples(parts) }
      wardrobe.set(key, kit)
    }
    if (worn[slot] === kit) return false
    for (const { joint, mesh } of worn[slot]?.pieces ?? []) joints[joint].remove(mesh)
    for (const { joint, mesh } of kit.pieces) joints[joint].add(mesh)
    worn[slot] = kit
    return true
  }

  /** Dress her. With `animate` the change is played, otherwise it is simply made. */
  function dress(look: Omit<Look, 'name' | 'expression'>, animate: boolean) {
    dirty = true
    const body = bodyOf(look.chassis)
    const knit = look.accessory === 'scarf'
    const changed = wear('body', body, () => bodyParts(body))
    model = body
    for (const glow of glows) glow.visible = body === 'pip'
    const hat = wear('hat', knit ? 'none' : body + '/' + look.accessory, () => headwear(look.accessory, body))
    const fit = body === 'racer' || body === 'acrobat' ? 'short/' : body + '/'
    const scarf = wear('wrap', fit + (knit ? 'striped' : look.scarf ?? 'raspberry'), () => knit ? knitScarf(body) : ownScarf(look.scarf, body))
    const badge = wear('pin', look.badge ?? 'star', () => [pin(look.badge)])
    const painted = finishes.paint(look.palette)
    if (!animate) {
      popping = washing = 1
      finishes.wash.value = 100
      sparks.visible = false
      return
    }
    if (painted) washing = 0
    if (hat || scarf || badge) {
      bouncing = scarf ? 'wrap' : badge ? 'pin' : 'hat'
      popping = 0
    }
    if (!painted && !changed && !scarf && !badge && !(hat && look.accessory !== 'none')) return
    burst.uniforms.first.value.copy(painted ? finishes.trim() : new Color(0xffdf75))
    burst.uniforms.second.value.setHex(painted ? 0xffffff : 0x74f6ff)
    burst.uniforms.from.value = painted || changed ? [0, -.6, 0] : scarf || badge ? [0, -1.7, 1.2] : [0, 1.75, .6]
    burst.uniforms.age.value = painted ? -.1 : -.16
    sparks.visible = true
  }

  /** Moves everything that isn't part of her pose. Returns true until it settles. */
  function advance(ms: number, pose: Pose) {
    if (ms) dirty = true
    breeze += ms / 1000 * (2.4 + 2.8 * pose.breeze)
    whirl += ms / 1000 * (.55 + 5 * pose.light)
    motes.uniforms.clock.value += ms / 1000
    popping = Math.min(1, popping + ms / 620)
    washing = Math.min(1, washing + ms / 760)
    finishes.wash.value = washing < 1 ? -4.8 + 9.8 * ease(washing) : 100
    if (sparks.visible) {
      burst.uniforms.age.value += ms / 1000
      sparks.visible = burst.uniforms.age.value < 1.5
    }
    return popping < 1 || washing < 1 || sparks.visible
  }

  function slide(joint: Joint, dx: number, dy: number, wide = 1, tall = wide) {
    const { x, y, z } = home[joint], group = joints[joint]
    group.visible = wide > .04
    if (!group.visible) return
    group.position.set(x + dx, y + dy, z + faceSlope(joint, dx, dy))
    group.scale.set(wide, tall, wide)
  }

  const ceiling = new Plane(), spot = new Vector3(), knee = .1
  /** How far she comes down for her ears to stay in the picture. It eases in, so she never bumps. */
  function duck() {
    let over = -knee
    for (const kit of [worn.body, worn.hat]) for (const { joint, spots } of kit?.tips ?? []) {
      joints[joint].updateWorldMatrix(true, false)
      for (const at of spots) {
        if (joint === 'earL' || joint === 'earR') bent(at, bends[joint].value, spot)
        else spot.set(at.x, at.y, at.z)
        over = Math.max(over, ceiling.distanceToPoint(spot.applyMatrix4(joints[joint].matrixWorld)))
      }
    }
    return over > knee ? over : (over + knee) ** 2 / (4 * knee)
  }

  // The edge of a hover ring and the widest parts of a paw, from the paw's joint.
  const round = (r: number, y: number, n: number) => angles(n).map(a => new Vector3(r * Math.cos(a), y, r * Math.sin(a)))
  const edges = [...round(1.09, home.ringR.y, 20), ...round(.75, .05, 8), ...round(.5, .48, 8)]
  // The tips of the twinkle that goes round the ring, from the ring's.
  const tips = [[0, .25], [0, -.25], [.2, 0], [-.2, 0]].map(([x, y]) => new Vector3(.856 + x, .09 + y, .626))
  const toHead = new Matrix4(), out = new Vector3(), probe = new Vector3()
  /** Moves a paw down and outwards until it and its ring pass her head and scarf,
   * whatever she was doing before. It eases in, like her ducking. */
  function reachAround(side: 'L' | 'R') {
    const paw = joints[`paw${side}`], ring = joints[`ring${side}`]
    paw.updateMatrix()
    ring.updateMatrix()
    out.copy(paw.position).setY(0).normalize().setY(-.75)
    let over = 0
    const pass = (from: Vector3) => {
      const touches = (way: number) => {
        const { x, y, z } = probe.copy(from).addScaledVector(out, way)
        if (Math.hypot(x, z, 1.4 * (y - home.wrap.y)) < 1.32) return true
        probe.applyMatrix4(toHead)
        return nearHead(probe.x, probe.y, probe.z)
      }
      if (!touches(over)) return
      let far = 4
      for (let i = 0; i < 12; i++) {
        const middle = (over + far) / 2
        if (touches(middle)) over = middle
        else far = middle
      }
    }
    for (const at of edges) pass(spot.copy(at).applyMatrix4(paw.matrix))
    for (const { x, y, z } of tips) pass(spot.set(side === 'L' ? -x : x, y, z).applyMatrix4(ring.matrix).applyMatrix4(paw.matrix))
    paw.position.addScaledVector(out, over ** 2 / (over + .04))
  }

  // The same impulse that lifts Pip's paw works the suspension, banks
  // an engine or opens the lower half of a wing on the other three rigs.
  function rig(p: Pose, side: 'L' | 'R') {
    const paw = joints[`paw${side}`], ring = joints[`ring${side}`], wing = joints[`wing${side}`]
    const from = home[`paw${side}`], sign = side === 'L' ? -1 : 1
    const x = p[`paw${side}X`], y = p[`paw${side}Y`], z = p[`paw${side}Z`], roll = p[`paw${side}R`]
    const lean = p[`ear${side}`], fold = p[`fold${side}`]
    if (model === 'pip') {
      joints[`ear${side}`].rotation.set(.45 * fold, 0, .55 * lean)
      bends[`ear${side}`].value.set(1.5 * lean, 1.4 * fold, 0, 0)
      ring.position.copy(home[`ring${side}`])
      ring.rotation.set(0, -sign * whirl, 0)
      paw.position.set(from.x + x, from.y + y, from.z + z)
      paw.rotation.set(0, 0, roll)
      reachAround(side)
      return
    }
    ring.position.set(0, 0, 0)
    if (model === 'scout') {
      paw.position.set(sign * 2.34 + .14 * x, -2.35 + .26 * y - .45 * p.lift + .22 * p.nod, .36 + .14 * z)
      paw.rotation.set(.05 * p.nod, sign * .095 + .12 * p.turn, .36 * roll - .58 * p.leanZ)
      ring.rotation.set(0, 0, sign * .19 * Math.sin(breeze) - 1.7 * p.sway + .6 * roll)
    } else if (model === 'racer') {
      paw.position.set(sign * 2.34 + .17 * x, -1.54 + .46 * y, .08 + .19 * z)
      paw.rotation.set(.25 * p.nod + .13 * y, .32 * p.turn + .045 * sign, .4 * roll)
      ring.rotation.set(0, 0, -sign * 6 * whirl)
      wing.rotation.set(.4 * fold, sign * (.06 + .4 * fold), .36 * lean + .3 * roll)
    } else {
      const beat = Math.sin(2.4 * breeze + sign * .22)
      paw.position.set(sign * 1.21, -.91 + .12 * y, -.53 + .06 * z)
      paw.rotation.set(.1 * p.nod, sign * (.17 - .17 * beat + .21 * fold), .5 * roll + sign * (.08 * beat + .28 * y))
      wing.rotation.set(.16 * fold, sign * (.14 + .26 * beat + .32 * fold), .35 * lean + sign * (.08 * beat + .1 * y))
    }
  }

  function pose(p: Pose, yaw: number, pitch: number) {
    // Paused and reduced-motion replies hold one face for a moment. The
    // clock keeps ticking, but the GPU only needs to draw that face once.
    const previous = lastPose
    if (!dirty && previous && lastYaw === yaw && lastPitch === pitch &&
        (Object.keys(p) as (keyof Pose)[]).every(key => p[key] === previous[key])) return
    dirty = true
    lastPose = p
    lastYaw = yaw
    lastPitch = pitch
    const { body, head, tail, wrap, hat, pin, ringB } = joints
    tilt.rotation.x = pitch * Math.PI / 180
    turn.rotation.y = yaw * Math.PI / 180 + p.spin
    base.rotation.y = yaw * Math.PI / 180
    const tall = 1 + p.stretch, wide = 1 - .45 * p.stretch
    const scale = model === 'racer' ? .956 : 1
    figure.scale.set(wide * scale, tall * scale, wide * scale)
    const altitude = { pip: -.12, scout: .16, racer: .28, acrobat: 0 }[model]
    figure.position.set(p.sway, altitude + p.lift + 3.2 * p.stretch, 0)
    figure.rotation.set(p.leanX, 0, p.leanZ)

    head.position.y = home.head.y + (model === 'scout' ? .19 : model === 'acrobat' ? .14 : 0)
    wrap.position.z = home.wrap.z + (model === 'scout' ? .225 : model === 'acrobat' ? .16 : 0)
    head.rotation.set(p.nod, p.turn, p.tilt)
    head.updateMatrix()
    toHead.copy(head.matrix).invert()
    body.rotation.set(-.5 * p.leanX, .12 * p.turn, -.8 * p.leanZ)
    // Her neck follows a glance. When she looks over her shoulder it stops, or
    // the knot would push into her tail.
    wrap.rotation.set(.35 * p.nod, .12 * Math.tanh(2.5 * p.turn), .3 * p.tilt)
    pin.rotation.z = .5 * p.tilt
    tail.rotation.set(0, .55 * p.tail, .2 * p.tail)
    joints.aerial.rotation.set(-.04 + .36 * p.foldR, 0, -.26 + .54 * p.earR - .38 * p.earL + .06 * Math.sin(breeze))
    ringB.position.y = home.ringB.y + (model === 'acrobat' ? .205 + .074 * Math.sin(breeze) : 0)
    ringB.rotation.set(0, .7 * whirl, 0)
    for (const side of ['L', 'R'] as const) {
      rig(p, side)
      const dx = .12 * p.gazeX, dy = .1 * p.gazeY
      const arc = p[`arc${side}`] >= .5, shut = p[`shut${side}`]
      const eyeWide = 1 + .38 * p.wide, eyeTall = (1 + .13 * p.wide) * Math.max(.07, 1 - .96 * shut)
      slide(`eye${side}`, dx, dy, arc ? 0 : eyeWide, eyeTall)
      slide(`arc${side}`, .4 * dx, .4 * dy, arc ? .72 + .28 * ease(2 * p[`arc${side}`] - 1) : 0)
      slide(`star${side}`, dx, dy, arc || shut > .4 ? 0 : p.stars)
      joints[`star${side}`].rotation.z = .5 * Math.sin(whirl * 2)
      slide(`aura${side}`, dx, dy, 1 + .2 * p.wide, 1 - .3 * shut)
      slide(`brow${side}`, .3 * dx, .1 * p.brow + .4 * dy, p.brow)
      slide(`cheek${side}`, 0, .05 * p.blush, 1 + .16 * p.blush)
    }
    joints.browL.rotation.z = .16 * p.brow
    joints.browR.rotation.z = .3 * p.brow

    const mouths = { laugh: p.laugh, wow: p.wow, hum: p.hum }
    const shown = (Object.keys(mouths) as (keyof typeof mouths)[]).reduce((a, b) => mouths[b] > mouths[a] ? b : a)
    const speaking = mouths[shown] >= .5
    const dx = .05 * p.gazeX, dy = .04 * p.gazeY
    slide('smile', dx, dy, speaking ? 0 : 1)
    for (const mouth of ['laugh', 'wow', 'hum'] as const) {
      const size = speaking && mouth === shown ? .6 + .4 * ease(2 * mouths[mouth] - 1) : 0
      if (mouth === 'laugh') slide(mouth, dx, dy, size, size * (.72 + .5 * p.open))
      else if (mouth === 'wow') slide(mouth, dx, dy, size * (.62 + .45 * p.open), size * (.55 + .7 * p.open))
      else slide(mouth, dx, dy, size * (1 - .35 * p.open), size * (1 + 1.6 * p.open))
    }

    // A hat drops on, squashes and settles. A scarf puffs up where it is, and
    // only as wide as the space between her hover rings.
    const after = popping - .28
    const squash = popping === 1 ? 1 : after < 0 ? 1.1 : 1 - .3 * Math.exp(-7 * after) * Math.cos(20 * after)
    hat.scale.setScalar(1)
    wrap.scale.setScalar(1)
    pin.scale.setScalar(1)
    const puff = 1 + (bouncing === 'wrap' ? .2 : .6) * (1 - squash)
    joints[bouncing].scale.set(puff, squash, puff)
    hat.position.y = home.hat.y + (bouncing === 'hat' ? 1.1 * (1 - ease(popping / .28)) : 0)
    hat.rotation.z = p.hat

    joints.flutter.rotation.set(0, -.04 * p.breeze, .09 * p.breeze)
    joints.curl.rotation.set(0, -.03 * p.breeze, .05 * p.breeze)
    bends.flutter.value.set(0, 0, .1 + .17 * p.breeze, breeze)
    bends.curl.value.set(0, 0, .08 + .14 * p.breeze, breeze + 1.7)
    tilt.position.y = perch
    tilt.position.y -= duck()
    pulse.value = 1 + .9 * p.light
    uplight.intensity = 16 + 16 * p.light
  }

  /** The badge is the small picture beside the phone form. Only her head, ears and hat fit in it. */
  function resize(width: number, height: number, density: number, badge: boolean) {
    dirty = true
    renderer.setPixelRatio(density)
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    const half = (badge ? 3.75 : 4.45) / Math.min(1, camera.aspect)
    const distance = half / Math.tan(camera.fov * Math.PI / 360)
    camera.position.set(0, badge ? 1.3 : 1.9, distance)
    camera.lookAt(0, badge ? .95 : -.2, 0)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    // Just under the top edge of the picture. Its distance to a point is straight up.
    const up = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1)
      .addScaledVector(spot.setFromMatrixColumn(camera.matrixWorld, 2), .97 * Math.tan(camera.fov * Math.PI / 360))
    ceiling.setFromNormalAndCoplanarPoint(up.divideScalar(up.y), camera.position)
    dust.visible = !badge
    burst.uniforms.size.value = motes.uniforms.size.value = 1.1 * height * density / (2 * Math.tan(camera.fov * Math.PI / 360))
  }

  await pace.step()
  dress(look, false)
  await pace.step()
  function onStage() {
    const items: (Mesh | Points)[] = []
    scene.traverse(item => { if (item instanceof Mesh || item instanceof Points) items.push(item) })
    return items
  }
  const everything = onStage()
  await compile(everything)
  // Three makes a shader for the shadows by itself. This one is the same, so three finds it ready.
  const shade = new MeshDepthMaterial({ side: BackSide }), print = new WebGLRenderTarget(1, 1)
  renderer.setRenderTarget(print)
  renderer.compile(new Mesh(everything[0].geometry, shade), camera, scene)
  renderer.setRenderTarget(null)
  await pace.done()
  // The graphics card finishes a shader when it first draws with it. That can
  // take long, so each one gets its turn on a tiny picture that nobody sees.
  resize(16, 16, 1, false)
  const shown = everything.map(item => item.visible)
  for (const item of new Map(everything.map(item => [item.material, item])).values()) {
    for (const other of everything) other.visible = other === item
    renderer.render(scene, camera)
    await pace.done()
  }
  everything.forEach((item, i) => { item.visible = shown[i] })
  shade.dispose()
  print.dispose()

  let settled = Promise.resolve()
  return {
    canvas: renderer.domElement,
    dress, advance, pose, resize,
    /** Resolves once the picture just drawn is there to be shown. */
    drawn: pace.done,
    render() {
      if (!dirty) return
      renderer.render(scene, camera)
      dirty = false
    },
    /** A copy of the picture just drawn. Later the canvas may be empty again. */
    still() {
      const { domElement: drawn } = renderer
      const copy = document.createElement('canvas'), pen = copy.getContext('2d')
      if (!pen || gl.isContextLost()) return
      copy.width = drawn.width
      copy.height = drawn.height
      pen.drawImage(drawn, 0, 0)
      return copy
    },
    /** Where her face is on the canvas, from 0 to 1 each way. */
    face() {
      const spot = joints.head.getWorldPosition(new Vector3()).add(new Vector3(0, 1.3, 0)).project(camera)
      return { x: (spot.x + 1) / 2, y: (1 - spot.y) / 2 }
    },
    /** Drops the extras for a slow device. Her finishes need other shaders then.
     * Drawing before it resolves would freeze the page until they are there. */
    lighten() {
      dirty = true
      renderer.shadowMap.enabled = false
      key.castShadow = false
      compiled.clear()
      // The player can have switched bodies or added a glass visor since opening.
      return settled = compile(onStage()).then(pace.done)
    },
    /** True without the extras. */
    get light() { return !key.castShadow },
    /** Resolves once drawing no longer waits for the simpler shaders. */
    ready: () => settled,
    lost: () => gl.isContextLost(),
    /** Keeps what took long to prepare, and gives back the memory of the picture
     * and its shadows. The next resize and render bring them back. */
    park() {
      dirty = true
      renderer.setPixelRatio(1)
      renderer.setSize(1, 1, false)
      key.shadow.map?.dispose()
      key.shadow.map = null
    },
    dispose() {
      strip(scene)
      for (const { pieces } of wardrobe.values()) {
        for (const { mesh } of pieces) if (!mesh.parent) mesh.geometry.dispose()
      }
      wardrobe.clear()
      finishes.dispose()
      for (const material of [halo, burst, motes]) material.dispose()
      reflections.dispose()
      key.shadow.map?.dispose()
      release(gl, renderer)
    },
  }
}

function strip(root: Object3D) {
  root.traverse(item => {
    const { geometry, material } = item as Partial<Mesh>
    geometry?.dispose()
    if (material && !Array.isArray(material)) material.dispose()
  })
}

export type WorkshopScene = NonNullable<Awaited<ReturnType<typeof createScene>>>
