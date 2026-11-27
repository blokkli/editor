import { defineCompositionComponent } from '../../../../types'

export default defineCompositionComponent('Choice', {
  props: {
    default: { type: 'string' },
    // The group's accessible name.
    label: { type: 'string', required: true },
  },
  slots: { default: { content: 'flow' } },
  children: ['Option'],
  root: 'div',
})
