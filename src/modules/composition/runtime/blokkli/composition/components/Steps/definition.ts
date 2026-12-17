import { defineCompositionComponent } from '../../../../types'

// Any markup, with <Step>s anywhere inside: the one at the line is active.
export default defineCompositionComponent('Steps', {
  props: {
    // The line, from the viewport's top (0) to its bottom (1).
    offset: { type: 'number', min: 0, max: 1, default: 0.5 },
  },
  slots: { default: { content: 'flow' } },
  root: 'div',
})
