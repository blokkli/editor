import { defineCompositionComponent } from '../../../../types'

// One passage of a <Steps>, at any depth inside it.
export default defineCompositionComponent('Step', {
  props: {},
  slots: { default: { content: 'flow' } },
  inside: 'Steps',
  root: 'div',
})
