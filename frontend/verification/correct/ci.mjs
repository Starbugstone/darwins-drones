import { matchesGlob } from 'node:path'
import { read, workflows } from './sources.mjs'

// Reads the workflow layout this repository uses. Anything it can't read doesn't count as a check.
function fields(lines, depth) {
  const found = {}
  let last
  for (const line of lines) {
    const [, name, value = ''] = line.match(new RegExp(`^ {${depth}}([\\w-]+):(?: +(.*?))? *$`)) ?? []
    if (name) found[name] = last = { value, body: [] }
    else last?.body.push(line)
  }
  return found
}

const unknown = new Proxy({}, { get: (_, key) => key === Symbol.toPrimitive ? () => '' : unknown })
const pullRequest = { event_name: 'pull_request', base_ref: 'develop', head_ref: 'topic', ref_name: '1/merge', ref: 'refs/pull/1/merge' }
const known = {
  github: new Proxy(pullRequest, { get: (values, key) => values[key] ?? unknown }),
  steps: unknown, needs: unknown, runner: unknown, vars: unknown, secrets: unknown,
  success: () => true, always: () => true, failure: () => false, cancelled: () => false,
}

// GitHub's operators and quotes have the same meaning in JavaScript for these expressions.
function evaluate(expression, env) {
  const values = { ...known, env }
  try { return Function(...Object.keys(values), `return (${expression})`)(...Object.values(values)) }
  catch (error) { throw Error(`Teach ci.mjs to read this workflow expression: ${expression}\n${error}`) }
}
const text = (value, env) => value.replace(/^(['"])(.*)\1$/, '$2')
  .replace(/\$\{\{(.*?)\}\}/g, (_, expression) => String(evaluate(expression, env)))

function withEnv(env, field, depth) {
  const all = { ...env }
  for (const [name, { value }] of Object.entries(fields(field?.body ?? [], depth))) all[name] = text(value, env)
  return all
}

// Whether a job or step runs on a pull request, and its failure counts.
const counts = (part, env) => (!part.if || !!evaluate(part.if.value.replace(/^\$\{\{(.*)\}\}$/, '$1'), env)) &&
  /^(?:false)?$/.test(part['continue-on-error']?.value ?? '') &&
  /^(?:bash)?$/.test(part.shell?.value ?? '') && !/^ +shell: (?!bash *$)/m.test(part.defaults?.body.join('\n') ?? '')

// A command counts only if it runs a file or an npm script, and its failure stops the script.
export function command(line) {
  if (/[|&;]/.test(line.replace(/"[^"]*"|'[^']*'/g, ''))) return
  const words = line.trim().replace(/^(?:\w+=(?:"[^"]*"|\S*) +)*/, '').split(/[\s"']+/).filter(Boolean)
  if (!/^(?:node|bash|php|python3|npm)$/.test(words[0])) return
  const options = words.slice(1, words.findIndex((word, i) => i && !word.startsWith('-')))
  if (options.some(option => /^(?:-[a-zA-Z]*[nclep]|--check|--eval|--print|--help|--version)$/.test(option))) return
  return words
}

// Commands inside an if or a loop are indented, so they may not run.
function commandsIn({ value, body } = { value: '', body: [] }) {
  const script = value.startsWith('|') ? body.map(line => line.slice(10)) : [value]
  if (script.some(line => /^\s*set \+/.test(line))) return []
  return script.filter(line => /^\S/.test(line)).map(command).filter(Boolean)
}

export function parse(source) {
  const lines = source.replace(/(?:^|\s)#.*$/gm, '').replace(/\\\n\s*/g, ' ').split('\n')
  const top = fields(lines, 0)
  const event = fields(top.on?.body ?? [], 2).pull_request
  const filters = event && fields(event.body, 4)
  const list = field => [field.value, ...field.body].join('\n').split(/[\s,'"[\]]+/).filter(word => word && word !== '-')
  const triggered = !!filters && !event.value && !filters['branches-ignore'] && !filters['paths-ignore'] &&
    (!filters.branches || list(filters.branches).includes('develop')) &&
    (!filters.types || list(filters.types).includes('synchronize'))
  const paths = filters?.paths && list(filters.paths)
  const shared = withEnv({}, top.env, 2)

  const jobs = Object.entries(fields(top.jobs?.body ?? [], 2)).map(([name, { body }]) => {
    const job = fields(body, 4)
    const env = withEnv(shared, job.env, 6)
    const steps = (job.steps?.body ?? []).join('\n').split(/^ {6}- /m).slice(1)
      .map(step => fields(('        ' + step).split('\n'), 8))
      .filter(step => triggered && counts(job, env) && counts(step, withEnv(env, step.env, 10)))
      .map(step => ({ folder: step['working-directory']?.value, commands: commandsIn(step.run), paths }))
    return { name, body: body.join('\n'), job, steps }
  })
  return { jobs, steps: jobs.flatMap(({ steps }) => steps) }
}

const files = workflows.map(path => ({ path, ...parse(read(path)) }))
export const jobs = files.flatMap(({ path, jobs }) => jobs.map(job => ({ path, ...job })))
export const steps = files.flatMap(({ steps }) => steps)
export const commands = steps.filter(step => !step.paths).flatMap(step => step.commands)

// A workflow limited to some paths checks only the files under them.
export const named = path => steps.some(({ commands, paths }) => (!paths || paths.some(glob => matchesGlob(path, glob))) &&
  commands.some(words => words.some(word => matchesGlob(path, word.replace(/^\.\//, '')))))
