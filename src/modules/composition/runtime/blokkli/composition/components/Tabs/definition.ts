import { defineCompositionComponent } from '../../../../types'

export default defineCompositionComponent('Tabs', {
  props: { default: { type: 'string' } },
  slots: { default: { content: 'flow' } },
  children: ['Tab'],
  root: 'div',
})
