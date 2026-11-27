import { defineCompositionComponent } from '../../../../types'

// Rendered by its <Slides>: a slide in the track, and a dot. The trigger is the
// dot's content (a thumbnail), `label` its name.
export default defineCompositionComponent('Slide', {
  props: { label: { type: 'string' } },
  slots: {
    default: { content: 'flow' },
    trigger: { content: 'trigger', replaces: 'label' },
  },
  parent: 'Slides',
  root: 'div',
})
