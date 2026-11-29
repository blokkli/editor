import { defineCompositionComponent } from '../../../../types'

export default defineCompositionComponent('Slides', {
  props: {
    // Next after the last slide goes to the first, previous before the first
    // to the last.
    loop: { type: 'boolean' },
    // The buttons and dots are the agent's, not the site's.
    unstyled: { type: 'boolean' },
  },
  slots: {
    default: { content: 'flow' },
    // What the previous and next buttons show (an icon), only when they're
    // the agent's: the site's show the site's icon. Their name is built in.
    prev: { content: 'trigger', requires: 'unstyled' },
    next: { content: 'trigger', requires: 'unstyled' },
  },
  children: ['Slide'],
  root: 'div',
})
