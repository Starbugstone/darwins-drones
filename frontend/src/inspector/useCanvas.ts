import { onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'

/** Redraws a full-width canvas when its size, pixel ratio or data changes, at most once per frame. */
export function useCanvas(
  canvas: Ref<HTMLCanvasElement | undefined>,
  height: (width: number) => number,
  data: () => unknown,
  draw: (context: CanvasRenderingContext2D, width: number, colours: (name: string) => string) => void,
) {
  const width = ref(0)
  let observer: ResizeObserver | undefined
  let frame = 0

  function paint() {
    frame = 0
    const element = canvas.value
    const context = element?.getContext('2d')
    if (!element || !context || !width.value) return
    const ratio = Math.min(3, window.devicePixelRatio || 1)
    const tall = height(width.value)
    element.width = Math.round(width.value * ratio)
    element.height = Math.round(tall * ratio)
    element.style.height = tall + 'px'
    context.scale(ratio, ratio)
    const style = getComputedStyle(element)
    // System colours keep the marks visible when the browser forces its own palette.
    const forced = matchMedia('(forced-colors: active)').matches
    draw(context, width.value, name => forced ? 'CanvasText' : style.getPropertyValue(name).trim())
  }
  function request() { frame ||= requestAnimationFrame(paint) }

  onMounted(() => {
    observer = new ResizeObserver(([entry]) => {
      width.value = Math.floor(entry?.contentRect.width ?? 0)
      request()
    })
    observer.observe(canvas.value!.parentElement!)
  })
  watch(data, request, { flush: 'post' })
  onBeforeUnmount(() => {
    observer?.disconnect()
    cancelAnimationFrame(frame)
  })
  return width
}
