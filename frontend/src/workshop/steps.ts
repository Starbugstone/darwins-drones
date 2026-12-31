import type { WebGLRenderer } from 'three'

// Preparing Pip's 3D stage takes a while on some devices. It is done in small
// steps, and the page answers the player between them.

const frame = () => new Promise<number>(requestAnimationFrame)
/** Lets the browser draw the page and pass on what the player did meanwhile. */
const rest = async () => { await frame(); await new Promise(done => setTimeout(done)) }

/** Waits until the browser has drawn a page that has just opened. A 3D context
 * asked for earlier waits in line behind that drawing, and the page freezes with
 * it. A page that never runs smoothly still gets its stage. */
export async function pageDrawn(wanted: () => boolean) {
  let last = await frame()
  for (let smooth = 0, tries = 0; wanted() && smooth < 3 && tries < 30; tries++) {
    const now = await frame()
    smooth = now - last < 50 ? smooth + 1 : 0
    last = now
  }
}

/** Paces the work on one 3D stage. Its waits throw once nobody wants the stage
 * any more, or when the browser has taken the context back. */
export function pacer(gl: WebGL2RenderingContext, renderer: WebGLRenderer, wanted: () => boolean) {
  let since = performance.now()
  const known = new Set<unknown>()
  async function pause() {
    await rest()
    since = performance.now()
    if (!wanted() || gl.isContextLost()) throw new Error('This 3D stage is no longer needed')
  }
  const step = async () => { if (performance.now() - since > 8) await pause() }

  return {
    /** Goes between two pieces of work. */
    step,
    /** Waits until the graphics card has done all it was asked to. Using a shader
     * or reading anything back before that would freeze the page until then. */
    async done() {
      const programs = (renderer.info.programs ?? []) as unknown as { program: WebGLProgram; isReady(): boolean; getUniforms(): unknown }[]
      // Not every browser says when a shader is ready. The fence comes after them all.
      const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!
      gl.flush()
      do await pause(); while (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED)
      // By then they should all be ready. If a browser never says so, asking for the result still helps.
      const enough = performance.now() + 10_000
      while (performance.now() < enough && !programs.every(shader => known.has(shader) || shader.isReady())) await pause()
      gl.deleteSync(fence)
      for (const shader of programs) {
        if (known.has(shader)) continue
        known.add(shader)
        if (!gl.getProgramParameter(shader.program, gl.LINK_STATUS)) throw new Error('A shader of the 3D stage failed')
        shader.getUniforms()
        await step()
      }
    },
  }
}
export type Pacer = ReturnType<typeof pacer>
