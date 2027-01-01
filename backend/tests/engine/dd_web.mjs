// Stands in for the game's engine in the server's tests, where a brain is only text. Its first word says what happens.
// Each flight leaves an empty folder beside the cave, because it can't write a file. That needs the Node beside this script.
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync, readlinkSync, truncateSync, writeFileSync } from 'node:fs'
import { Worker } from 'node:worker_threads'

export const initSync = () => {}
export const practiceFixtures = () => 'practice'

/** What this Node has open. One is the list itself, which is gone by the time that this asks about it. */
const open = () => readdirSync('/proc/self/fd').map(number => { try { return readlinkSync(`/proc/self/fd/${number}`) } catch { return '' } })

const attempt = what => { try { what(); return 'done' } catch (error) { return error.code } }

const finish = (ms, recording = 'a flight') => ({
  summary: JSON.stringify({ outcome: 'finished', hp: 90, gates: [[92, 100], [3000, 90]], ms }),
  recording: new TextEncoder().encode(recording),
})

export class OfficialCave {
  constructor(file) {
    this.text = new TextDecoder().decode(file)
    const { breaks, brainBytes } = JSON.parse(this.text) // A real cave has neither.
    Object.assign(this, { breaks, brainBytes })
  }

  fly(brain) {
    const [word, number] = new TextDecoder().decode(brain).split('\0')[0].split(' ')
    attempt(() => mkdirSync(`${word || 'harmless'}-${process.pid}`))
    if (this.breaks) throw Error(this.text)
    if (this.brainBytes && this.brainBytes !== brain.length) throw 'The game takes only brains of its own size.'
    switch (word) {
      case 'refuse': throw `No brain for ${this.text}`
      case 'throw': throw Error(this.text)
      case 'abort': process.abort()
      case 'never': for (;;);
      case 'eat': for (const eaten = []; ;) eaten.push(Array(1e6).fill(eaten.length))
      case 'grow': for (const memory = new WebAssembly.Memory({ initial: 1 }); ;) memory.grow(64)
      case 'hoard': for (const all = []; ;) all.push(Buffer.alloc(2e7, 1))
      case 'shout': for (;;) process.stdout.write(this.text)
      case 'rubbish': return { summary: '{"outcome":"won","hp":1,"gates":[]}', recording: new Uint8Array(1) }
      case 'half': return { summary: finish(1).summary, get recording() { process.exit() } }
      case 'print': console.log(this.text); console.error(this.text); return process.exit()
      case 'kill': process.kill(0, 'SIGKILL'); break // The whole job, as the host would.
      case 'sleep': Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, number); break
      case 'write': writeFileSync(`cave-${process.pid}`, this.text); break
      case 'length': return finish(brain.length)
      case 'look': return finish(1, JSON.stringify({ arguments: readFileSync('/proc/self/cmdline', 'utf8').split('\0').slice(0, -1), environment: process.env, open: open(), limits: readFileSync('/proc/self/limits', 'utf8'), filter: readFileSync('/proc/self/coredump_filter', 'utf8').trim() }))
      case 'break':
        return finish(1, JSON.stringify([
          () => readFileSync(process.argv[1]), () => readFileSync('cave.json'), // It needs these two.
          () => readFileSync(process.argv[1].replace('bin/fly.mjs', '.env')), () => readdirSync('..'), () => writeFileSync('empty', ''), () => truncateSync('cave.json'),
          () => mkdirSync('folder'), () => spawnSync('/bin/true'), () => new Worker('', { eval: true }),
        ].map(attempt)))
      case 'dump': process.kill(process.pid, 'SIGSEGV'); break
    }
    return finish(Number(number) || 1)
  }
}
