<script setup lang="ts">
import { computed } from 'vue'
import Icon from '../components/Icon.vue'
import type { Look } from '../guest'
import { displayMultiplier, usual, type Reward } from '../setup/config'
import { labels } from '../setup/labels'
import { routeLength } from '../setup/course'
import type { Config, Lang } from '../types'
import { pose } from './art'
import CardArt from './CardArt.vue'
import CardSides from './CardSides.vue'
import PartIcon from './PartIcon.vue'
import { groups, inLang, pulls, type Face } from './list'
import { cardName, made, place, points, spreads, type Placed } from './plan'
import { words } from './words'

/** What a card pays for, what she could learn from it, and how she could cheat. */
const props = defineProps<{ of: Placed; lang: Lang; look: Look; edited?: boolean; fixed?: boolean; plan: Pick<Config, 'style' | 'route'> }>()
const emit = defineEmits<{ turn: [mark: Face['mark']]; plan: [] }>()
const t = computed(() => words[props.lang])
const route = computed(() => props.plan.route)
const moves = computed(() => Object.keys(props.of.face.moves) as Reward[])
const against = computed(() => pulls.flatMap(([a, b, why]) => {
  const other = place(a === props.of.ref ? b : b === props.of.ref ? a : undefined)
  return other ? [{ name: cardName(other, props.lang), why: inLang(why, props.lang) }] : []
}))
const say = (text: Parameters<typeof inLang>[0]) => inLang(text, props.lang)
const quote = (text: string) => props.lang === 'fr' ? '«\u202f' + text + '\u202f»' : '“' + text + '”'
</script>

<template>
  <div class="help" :style="{ '--tone': groups[of.card.group].color }">
    <div class="show"><CardArt :of :look /><p>{{ quote(say(of.face.say)) }}</p></div>
    <CardSides v-if="!fixed" class="sides" :of :lang @turn="emit('turn', $event)" />
    <p v-if="edited" class="note"><Icon name="pencil" /><span>{{ t.cardEdited }} <button v-if="!fixed" type="button" @click="emit('plan')">{{ t.toPlan }}</button></span></p>
    <dl>
      <dt><Icon class="good" name="check" />{{ t.counts }}</dt><dd>{{ say(of.face.pays) }}</dd>
      <dt><PartIcon of="fun" />{{ t.learn }}</dt><dd>{{ say(of.face.learn) }}</dd><dd v-if="of.face.known">{{ t.known }}</dd><dd v-if="of.face.gate && plan.style === 'starter'">{{ t.open }}</dd>
      <dt class="sly"><img v-if="pose(look, 'focus', 'wink')" :src="pose(look, 'focus', 'wink')" alt="" width="72" height="72">{{ t.cheat }}</dt><dd>{{ say(of.face.cheat) }}</dd>
      <template v-if="against.length"><dt class="against"><Icon name="apart" />{{ t.apart }}</dt><dd v-for="one in against" :key="one.name"><b>{{ one.name }}</b>. {{ one.why }}</dd></template>
    </dl>
    <details>
      <summary>{{ t.nerds }}</summary>
      <table>
        <thead><tr><th scope="col">{{ t.slider }}</th><th scope="col">{{ t.usual }}</th><th scope="col">{{ t.withCard }}</th></tr></thead>
        <tbody v-for="key in moves" :key="key">
          <tr><th scope="row">{{ labels[lang].terms[key] }}</th><td>×{{ displayMultiplier(usual(key), lang) }}</td><td><b>×{{ displayMultiplier(made(key, [of.ref]), lang) }}</b></td></tr>
          <tr class="exact"><td colspan="3">{{ points(key, usual(key), lang, route) }} → <b>{{ points(key, made(key, [of.ref]), lang, route) }}</b></td></tr>
        </tbody>
      </table>
      <p v-if="route && moves.some(spreads)">{{ t.length(routeLength(route), route.version === 5) }}</p>
      <p v-else-if="route && moves.includes('time')">{{ t.longer(routeLength(route), route.version === 5) }}</p>
      <p>{{ t.ranking }}</p>
    </details>
  </div>
</template>

<style scoped>
.show { position: relative; height: 9.4rem; overflow: hidden; border: 2px solid color-mix(in srgb, var(--tone) 55%, #14264a); border-radius: .9rem; }
.show p { position: absolute; inset: auto 0 0; margin: 0; padding: 1.5rem .8rem .5rem; background: linear-gradient(transparent, #071022f2 55%); font-weight: 700; text-align: center; text-wrap: balance; }
/* The buttons right below say it. */
.show :deep(.sign) { display: none; }
.sides { margin-top: .6rem; }
.sides :deep(button) { min-height: 2.6rem; font-size: .95rem; }
.note { display: flex; gap: .4rem; margin: .7rem 0 0; padding: .55rem .7rem; border-radius: .6rem; background: #2c2005; color: var(--amber); font-size: .9rem; line-height: 1.4; }
.note svg { flex: none; margin-top: .1em; }
.note button { min-height: 1.75rem; padding: 0; border: 0; background: none; color: var(--cyan); font: inherit; font-weight: 800; text-decoration: underline; }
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
