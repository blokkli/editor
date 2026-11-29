import { defineCompositionComponent } from '../../../../types'

// A modal dialog. The root is a <div>: a <dialog> is a block, and the parser
// closes a <p> before it.
export default defineCompositionComponent('Dialog', {
  props: {
    label: { type: 'string' },
    // The close button and the backdrop are the agent's, not the site's.
    unstyled: { type: 'boolean' },
  },
  slots: {
    default: { content: 'flow' },
    trigger: { content: 'trigger', replaces: 'label' },
    // What the close button shows (an icon), only when it's the agent's: the
    // site's shows the site's icon. Its name is built in.
    close: { content: 'trigger', requires: 'unstyled' },
  },
  root: 'div',
})
