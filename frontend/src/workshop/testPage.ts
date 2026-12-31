import { vi } from 'vitest'
import { createRenderer } from 'vue'

/** For tests only. A page made of plain objects, so that components can be
 * mounted and clicked without a browser. */
export class Item extends EventTarget {
  parent?: Item
  children: Item[] = []
  props: Record<string, any> = {}
  style: Record<string, string> = {}
  clientWidth = 400
  clientHeight = 400
  classes = new Set<string>()
  classList = {
    toggle: (name: string, on: boolean) => { this.classes[on ? 'add' : 'delete'](name) },
    add: (name: string) => { this.classes.add(name) }, remove: (name: string) => { this.classes.delete(name) },
  }
  setPointerCapture = vi.fn()
  scrollIntoView = vi.fn()
  scrollTo = vi.fn()
  focus = vi.fn()
  setCustomValidity = vi.fn()
  constructor(readonly tag = 'div', public text = '') { super() }
  /** Taken off the page, with everything in it. */
  removed = false
  get isConnected(): boolean { return !this.removed && (this.parent?.isConnected ?? true) }
  matches() { return true }
  getRootNode() { return this }
  contains(item?: Item): boolean { return !!item && (item === this || this.contains(item.parent)) }
  closest(selector: string): Item | null {
    return this.props.class === selector.slice(1) ? this : this.parent?.closest(selector) ?? null
  }
  getBoundingClientRect() { return { left: 0, top: 0, width: 400, height: 400 } }
  replaceChildren(...items: Item[]) { this.children = items }
  querySelector(selector: string) {
    return this.find(item => selector.startsWith('.') ? item.props.class === selector.slice(1) : item.tag === selector)
  }
  /** Nothing has a place here, so code that measures many elements finds none. */
  querySelectorAll(): Item[] { return [] }
  find(test: (item: Item) => boolean): Item | undefined {
    for (const child of this.children) {
      const found = test(child) ? child : child.find(test)
      if (found) return found
    }
  }
  get id(): string | undefined { return this.props.id }
  get options() { return this.children }
  get content(): string { return this.text + this.children.map(child => child.content).join('') }
}

export const renderer = createRenderer<Item, Item>({
  createElement: tag => new Item(tag), createText: text => new Item('#text', text), createComment: () => new Item('#comment'),
  insert(item, parent, anchor) {
    item.parent?.children.splice(item.parent.children.indexOf(item), 1)
    item.parent = parent
    item.removed = false
    parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, item)
  },
  remove(item) {
    item.parent?.children.splice(item.parent.children.indexOf(item), 1)
    item.parent = undefined
    item.removed = true
  },
  patchProp(item, key, _, value) { item.props[key] = value },
  setText(item, text) { item.text = text },
  setElementText(item, text) { item.children = text ? [new Item('#text', text)] : [] },
  parentNode: item => item.parent ?? null,
  nextSibling: item => item.parent?.children[item.parent.children.indexOf(item) + 1] ?? null,
})
