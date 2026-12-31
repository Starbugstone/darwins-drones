import { createMemoryHistory } from 'vue-router'

/** For tests only. Vue Router's memory history doesn't remember where Back leads, and goes there at once. A browser does neither. */
export function browserHistory() {
  const history = createMemoryHistory(), entries = ['/']
  let at = 0
  const { push, replace, go } = history
  history.push = (to, data) => { entries.splice(++at, Infinity, to); push.call(history, to, data) }
  history.replace = (to, data) => { entries[at] = to; replace.call(history, to, data) }
  history.go = (delta, trigger) => { setTimeout(() => { at += delta; go.call(history, delta, trigger) }, 3) }
  Object.defineProperty(history, 'state', { get: () => ({ back: entries[at - 1] ?? null }) })
  return { history, entries: () => entries.slice(0, at + 1) }
}
