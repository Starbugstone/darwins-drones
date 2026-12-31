import { h, type FunctionalComponent } from 'vue'

/** Text with **bold** words. It never reads HTML, so a number or a name can't add any. */
const Rich: FunctionalComponent<{ text: string }> = ({ text }) =>
  text.split('**').map((part, i) => i % 2 ? h('b', part) : part)
Rich.props = ['text']
export default Rich
