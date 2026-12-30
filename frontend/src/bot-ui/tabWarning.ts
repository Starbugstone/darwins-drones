import { watch } from 'vue'
import type { MemoryView } from './memory'

// Some browsers, especially on mobile, can close a tab without firing this
// event. The panel also explains the risk while the tab is still open.
export function useTabWarning(session: { memory: MemoryView; checkpointMissed: boolean; active: boolean }) {
  // Once training has stopped, a missed generation is gone whatever happens to the tab.
  const unsaved = () => !!(session.memory.saving || session.memory.unsaved?.length || (session.checkpointMissed && session.active))
  watch(unsaved, (atRisk, _, cleanup) => {
    if (!atRisk || typeof window === 'undefined') return
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    cleanup(() => window.removeEventListener('beforeunload', warn))
  }, { immediate: true, flush: 'sync' })
}
