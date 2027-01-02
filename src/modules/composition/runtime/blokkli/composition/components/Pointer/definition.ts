import { defineCompositionComponent } from '../../../../types'

export default defineCompositionComponent('Pointer', {
  props: {},
  slots: { default: { content: 'flow' } },
  root: 'div',
})
