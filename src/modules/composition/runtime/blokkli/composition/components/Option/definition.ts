import { defineCompositionComponent } from '../../../../types'

// Rendered by its <Choice>: a radio button in the list, and a panel.
export default defineCompositionComponent('Option', {
  props: {
    value: { type: 'string', required: true },
    label: { type: 'string' },
  },
  slots: {
    default: { content: 'flow' },
    trigger: { content: 'trigger', replaces: 'label' },
  },
  parent: 'Choice',
  root: 'div',
  panel: true,
})
