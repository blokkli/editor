import { defineCompositionComponent } from '../../../../types'

export default defineCompositionComponent('CountTo', {
  props: {
    to: { type: 'number', required: true },
    from: { type: 'number', default: 0 },
    duration: { type: 'time', default: '1.5s' },
  },
  root: 'span',
})
