<script setup lang="ts">
import { computed } from 'vue'
import Icon from '../components/Icon.vue'
import type { Look } from '../guest'
import type { Reward } from '../setup/config'
import { labels } from '../setup/labels'
import { routeLength } from '../setup/course'
import type { Config, Lang } from '../types'
import { pose } from './art'
import CardArt from './CardArt.vue'
import PartIcon from './PartIcon.vue'
import { groups, inLang, pulls } from './list'
import { cardName, place, points, spreads, type Placed } from './plan'
import { words } from './words'

/** What a card pays for, what she could learn from it, and how she could cheat. */
const props = defineProps<{ of: Placed; lang: Lang; look: Look; plan: Pick<Config, 'style' | 'route'> }>()
const t = computed(() => words[props.lang])
const route = computed(() => props.plan.route)
const moves = computed(() => Object.keys(props.of.face.moves) as Reward[])
const against = computed(() => (props.of.reversed ? [] : pulls).flatMap(([a, b, why]) => {
  const other = place(a === props.of.card.id ? b : b === props.of.card.id ? a : undefined)
  return other ? [{ name: cardName(other, props.lang), why: inLang(why, props.lang) }] : []
}))
const say = (text: Parameters<typeof inLang>[0]) => inLang(text, props.lang)
const quote = (text: string) => props.lang === 'fr' ? '«\u202f' + text + '\u202f»' : '“' + text + '”'
</script>

<template>
  <div class="help" :style="{ '--tone': groups[of.card.group].color }">
    <div class="show" :class="{ reversed: of.reversed }"><CardArt :of :look /><p>{{ quote(say(of.face.learn)) }}</p></div>
    <dl>
      <dt><Icon class="good" name="check" />{{ t.counts }}</dt><dd>{{ say(of.face.short) }}</dd><dd>{{ points(moves[0]!, of.face.moves[moves[0]!]!, lang, route) }}</dd>
      <dt><PartIcon of="control" />{{ t.flip }}</dt><dd>{{ say(of.reversed ? of.card.face.learn : of.card.flippedGoal) }}</dd><dd v-if="of.face.known">{{ t.known }}</dd><dd v-if="of.face.gate && plan.style === 'starter'">{{ t.open }}</dd>
      <dt class="sly" v-if="!of.reversed"><img v-if="pose(look, 'focus', 'wink')" :src="pose(look, 'focus', 'wink')" alt="" width="72" height="72">{{ t.cheat }}</dt><dd v-if="!of.reversed">{{ say(of.face.cheat) }}</dd>
      <template v-if="!of.reversed && against.length"><dt class="against"><Icon name="apart" />{{ t.apart }}</dt><dd v-for="one in against" :key="one.name"><b>{{ one.name }}</b>. {{ one.why }}</dd></template>
    </dl>
    <details>
      <summary>{{ t.nerds }}</summary>
      <table>
        <thead><tr><th scope="col">{{ t.slider }}</th><th scope="col">{{ t.usual }}</th><th scope="col">{{ t.withCard }} · {{ of.reversed ? t.flipped : t.normalFace }}</th></tr></thead>
        <tbody v-for="key in moves" :key="key">
          <tr><th scope="row">{{ labels[lang].terms[key] }}</th><td>0</td><td><b>×{{ of.face.moves[key]!.toLocaleString(lang, { maximumFractionDigits: 3 }) }}</b></td></tr>
          <tr class="exact"><td colspan="3">{{ points(key, 0, lang, route) }} → <b>{{ points(key, of.face.moves[key]!, lang, route) }}</b></td></tr>
        </tbody>
      </table>
      <p v-if="route && moves.some(spreads)">{{ t.length(routeLength(route), route.version === 5) }}</p>
      <p v-else-if="route && moves.includes('time')">{{ t.longer(routeLength(route), route.version === 5) }}</p>
      <p v-if="route">{{ t.backtrack }}</p>
      <p>{{ t.ranking }}</p>
    </details>
  </div>
</template>

<style scoped>
.show { position: relative; height: 9.4rem; overflow: hidden; border: 2px solid color-mix(in srgb, var(--tone) 55%, #14264a); border-radius: .9rem; }
.show.reversed { border-color: #ff6575; }
.show p { position: absolute; inset: auto 0 0; margin: 0; padding: 1.5rem .8rem .5rem; background: linear-gradient(transparent, #071022f2 55%); font-weight: 700; text-align: center; text-wrap: balance; }
dl { margin: 0; }
dt { display: flex; align-items: center; gap: .45rem; margin-top: .8rem; color: var(--cyan); font-weight: 800; font-size: .95rem; }
dt svg { width: 1.25rem; height: 1.25rem; }
dt .good { color: #7affcf; }
dd { margin: 0; color: #e4eeff; font-size: .95rem; line-height: 1.42; }
.sly { color: #ffb8f3; }
.sly img { width: 1.9rem; height: 1.9rem; margin: -.5rem -.2rem -.25rem -.35rem; }
.against { color: var(--amber); }
details { margin-top: .9rem; padding-top: .3rem; border-top: 1px solid var(--edge); }
summary { min-height: 2.75rem; align-content: center; color: var(--cyan); font-weight: 800; font-size: .92rem; cursor: pointer; }
table { width: 100%; border-collapse: collapse; font-size: .86rem; font-variant-numeric: tabular-nums; }
th { font-weight: 700; text-align: left; }
thead th { color: var(--muted); font-size: .8rem; }
td, thead th:not(:first-child) { text-align: right; }
:is(td, th) { padding: .25rem 0; }
.exact td { padding: 0 0 .45rem; border-bottom: 1px solid var(--edge); color: var(--muted); text-align: left; }
.exact b { color: white; }
details p { margin: .5rem 0 0; color: var(--muted); font-size: .84rem; line-height: 1.42; }
</style>
