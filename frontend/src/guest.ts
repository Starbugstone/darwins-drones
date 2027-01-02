import './bot-ui/colours'
import '../../workshop-preview/portrait.js'
import '../../workshop-preview/workshop.js'
import '../../workshop-preview/workshop.css'
import '../../profile-preview/profile.js'
import '../../profile-preview/profile.css'

import type { Lang } from './types'
import type { Chassis } from './bot-ui/chassis'
export type { Lang }
export type Preferences = { lang: Lang; large: boolean; reduced: boolean }
export interface Look {
  name: string
  palette: string
  expression: string
  accessory: string
  scarf?: string
  badge?: string
  /** The selected body belongs to a bot. A profile stores cosmetics alone. */
  chassis?: Chassis
}

type Profile = { saveLook(look: Look): unknown; read(): { look: Look | null; alias: string; persistent: boolean } }
type Editor = {
  mount(root: HTMLElement, ctx: Preferences & { store: Profile }): {
    refresh(resetOutfit?: boolean): void
    destroy(): void
  }
}

/** Elements the Workshop leaves empty for the turntable, the reward shelf and the bot. */
export interface WorkshopPlaces {
  view: HTMLElement
  scene: HTMLElement
  portrait: HTMLElement
  controls: HTMLElement
  rewards: HTMLElement
  roster?: HTMLElement
  /** Under the name field, and part of its description. */
  nameNote: HTMLElement
  /** The button that saves the look. */
  save: HTMLElement
  /** Ends the status line. Like `wear`, hidden unless the look on screen is saved. */
  wearing: HTMLElement
  /** Below the status line. */
  wear: HTMLElement
}
export interface WorkshopContext extends Preferences {
  store: Profile
  editable?(): boolean
  current?(): Look
  dress?(look: Look): void
  /** A suggestion for a new profile, never part of a stored flight plan. */
  defaultName?(): string
  /** Accessories this player was granted. */
  earned?: readonly string[]
  /** The look to draw. Without it only starter looks appear. */
  shownLook?(look: Look): Look
  onLook?(look: Look, change: 'open' | 'edit' | 'undo' | 'save'): void
}
type Workshop = {
  mount(root: HTMLElement, ctx: WorkshopContext): ReturnType<Editor['mount']> & { places: WorkshopPlaces }
  /** Trusted markup for a choice's picture, and its name. */
  artwork(group: string, value: string): string
  label(lang: Lang, key: string): string
}

declare global {
  var DDLook: { render(look: Look, allowedAccessory?: string): string }
  var DDProfile: Editor & { KEY: string; openStore(): Profile }
  var DDWorkshop: Workshop
}

// Both editors own their drafts and share one opt-in profile. The game reads
// only its accepted look and keeps all training data separate.
export const profile = globalThis.DDProfile.openStore()
