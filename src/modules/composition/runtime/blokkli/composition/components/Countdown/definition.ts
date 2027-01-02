import { defineCompositionComponent } from '../../../../types'

// The time left to a moment, in days down to the smallest unit; in the
// browser only.
export default defineCompositionComponent('Countdown', {
  props: {
    // In the site's time zone, unless it has an offset.
    to: { type: 'datetime', required: true, future: true },
    smallest: {
      type: 'enum',
      values: ['days', 'hours', 'minutes', 'seconds'],
      default: 'seconds',
    },
    labels: {
      type: 'enum',
      values: ['long', 'short', 'none'],
      default: 'long',
    },
  },
  // Before the moment nothing in it renders: no paragraphs there.
  slots: { ended: { content: 'flow', paragraphs: false } },
  root: 'span',
})
