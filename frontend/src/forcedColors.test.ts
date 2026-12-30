import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

// Forced colours paint every ordinary background alike. The player journey counts
// the painted columns. This only stops a rule from being dropped.
it.each([
  ['components/RunControls.vue', 'progress::-webkit-progress-value, [data-phase=paused] progress::-webkit-progress-value { background: CanvasText; }'],
  ['shell/TrainingBar.vue', 'i, [data-phase=paused] i { background: CanvasText; }'],
  ['shell/ResultsPanel.vue', '.bar i { background: CanvasText; }'],
  ['shell/ResultsPanel.vue', '.minus .bar i { border: 1px solid CanvasText; background: none; }'],
  ['components/Results.vue', '.distance div { background: CanvasText; }'],
  ['components/MarkIcon.vue', '.ink, text { fill: CanvasText; }'],
  ['components/MarkIcon.vue', '.line { stroke: CanvasText; }'],
  ['components/ReplayTimeline.vue', '.scrub input::-webkit-slider-runnable-track { forced-color-adjust: none; outline: 1px solid CanvasText; background: linear-gradient(90deg, CanvasText var(--at), Canvas var(--at)); }'],
  ['components/Activity.vue', '.balance i { border-top: .32rem solid CanvasText; }'],
  ['inspector/DetailPanel.vue', '.meter i { background: CanvasText; }'],
  ['setup/PlanControls.vue', '.meter .used { background: CanvasText; }'],
  ['setup/PlanControls.vue', '.meter .locked { border: 1px dashed GrayText; background: none; }'],
  ['workshop/workshop.css', '& .dw-lock { color: CanvasText; }'],
])('%s keeps %s in forced colours', (path, rule) => {
  const forced = readFileSync(new URL(path, import.meta.url), 'utf8').split('@media (forced-colors: active) {')[1]
  expect(forced).toContain('\n' + (path.endsWith('.css') ? '    ' : '  ') + rule)
})
