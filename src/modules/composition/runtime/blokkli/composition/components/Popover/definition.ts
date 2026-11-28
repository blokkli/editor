import { defineCompositionComponent } from '../../../../types'

// A popover next to its trigger. The root is a <span>, so it can sit in
// running text; the nesting check refuses a block in it there.
export default defineCompositionComponent('Popover', {
  props: { label: { type: 'string' } },
  slots: {
    default: { content: 'flow' },
    trigger: { content: 'trigger', replaces: 'label' },
  },
  root: 'span',
})
