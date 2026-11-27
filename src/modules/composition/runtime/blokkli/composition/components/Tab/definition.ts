import { defineCompositionComponent } from '../../../../types'

// Rendered by its <Tabs>: a trigger in the list, and a panel.
export default defineCompositionComponent('Tab', {
  props: {
    value: { type: 'string', required: true },
    label: { type: 'string' },
  },
  slots: {
    default: { content: 'flow' },
    trigger: { content: 'trigger', replaces: 'label' },
  },
  parent: 'Tabs',
  root: 'div',
  panel: true,
})
