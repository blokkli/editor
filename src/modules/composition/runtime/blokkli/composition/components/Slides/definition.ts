import { defineCompositionComponent } from '../../../../types'

export default defineCompositionComponent('Slides', {
  props: {
    // Next after the last slide goes to the first, previous before the first
    // to the last.
    loop: { type: 'boolean' },
  },
  slots: {
    default: { content: 'flow' },
    // What the previous and next buttons show (an icon): their name is built
    // in.
    prev: { content: 'trigger' },
    next: { content: 'trigger' },
  },
  children: ['Slide'],
  root: 'div',
})
