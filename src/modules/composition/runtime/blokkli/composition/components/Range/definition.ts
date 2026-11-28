import { defineCompositionComponent } from '../../../../types'

// A native slider: its value as --value, from 0 to 1, for the content.
export default defineCompositionComponent('Range', {
  props: {
    // The slider's accessible name.
    label: { type: 'string', required: true },
    min: { type: 'number', default: 0 },
    max: { type: 'number', default: 100 },
    step: { type: 'number', default: 1 },
    // The start; the middle without one.
    value: { type: 'number' },
  },
  slots: { default: { content: 'flow' } },
  root: 'div',
})
