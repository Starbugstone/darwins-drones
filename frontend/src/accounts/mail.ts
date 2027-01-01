import { ref } from 'vue'

// Opening a private bot remounts Profile. Remember the opt-in only for this tab's current page.
export const requested = ref(false)

type Link = { action: 'confirm' | 'new-password'; token: string }
let pending: Link | undefined

// Fragments never go to the server. Remove the token from the address before routing or displaying anything.
export function takeLink() {
  const match = /^#\/(confirm|new-password)\/([A-Za-z0-9_-]{0,64})$/.exec(location.hash)
  if (match) {
    pending = { action: match[1] as Link['action'], token: match[2] }
    history.replaceState(history.state, '', '#/profile?accounts=1')
  }
}

export function readLink() {
  const link = pending
  pending = undefined
  return link
}
