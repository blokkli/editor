import { defineCompositionComponent } from '../../../../types'

// Before and after: two pictures on top of each other, and a handle that
// shows more of one or the other.
export default defineCompositionComponent('Compare', {
  props: {
    // The slider's name, for the keyboard and screen readers.
    label: { type: 'string', required: true },
    // Where the handle starts: 0 shows all of after, 100 all of before.
    value: { type: 'number', min: 0, max: 100, default: 50 },
    // The handle is the agent's, not the site's.
    unstyled: { type: 'boolean' },
  },
  slots: {
    // What lies on top of both: captions.
    default: { content: 'flow' },
    before: { content: 'flow' },
    after: { content: 'flow' },
  },
  root: 'div',
})
