import '../../workshop-preview/portrait.js'
import '../../workshop-preview/workshop.js'
import '../../workshop-preview/workshop.css'
import '../../profile-preview/profile.js'
import '../../profile-preview/profile.css'

import type { Lang } from './types'
export type { Lang }
export type Preferences = { lang: Lang; large: boolean; reduced: boolean }
export type Look = { name: string; palette: string; expression: string; accessory: string }

type Profile = { saveLook(look: Look): unknown; read(): { look: Look | null; alias: string; persistent: boolean } }
type Editor = {
  mount(root: HTMLElement, ctx: Preferences & { store: Profile }): {
    refresh(): void
    destroy(): void
  }
}

declare global {
  var DDLook: { render(look: Look): string }
  var DDProfile: Editor & { openStore(): Profile }
  var DDWorkshop: Editor
}

// Both editors own their drafts and share one opt-in profile. The game reads
// only its accepted look and keeps all training data separate.
export const profile = globalThis.DDProfile.openStore()
