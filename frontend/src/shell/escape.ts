type Escape = Pick<KeyboardEvent, 'defaultPrevented' | 'isComposing' | 'preventDefault'>

/** Escape first takes back what the player typed in a field, and focus stays there. */
export function undoOnEscape(event: Escape, changed: boolean, undo: () => void) {
  if (!changed || event.isComposing) return
  event.preventDefault()
  undo()
}

/** True when no field, menu or text composition used this Escape, so the panel around it can close. */
export const idleEscape = (event: Escape) => !event.defaultPrevented && !event.isComposing
