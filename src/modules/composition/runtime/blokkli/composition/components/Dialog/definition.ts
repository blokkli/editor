import { defineCompositionComponent } from '../../../../types'

// A modal dialog. The root is a <div>: a <dialog> is a block, and the parser
// closes a <p> before it.
export default defineCompositionComponent('Dialog', {
  props: { label: { type: 'string' } },
  slots: {
    default: { content: 'flow' },
    trigger: { content: 'trigger', replaces: 'label' },
    // What the close button shows (an icon): its name is built in.
    close: { content: 'trigger' },
  },
  root: 'div',
})
