import { defineCompositionComponent } from '#blokkli/composition/types'

// A card with two faces, one at a time: its button turns it over. A mechanic
// of the site's own, which shows a block selected on its hidden face while
// editing, as blökkli's do (#blokkli/composition/mechanics).
export default defineCompositionComponent('Flip', {
  props: {
    // The button's text.
    label: { type: 'string' },
  },
  slots: {
    front: { content: 'flow' },
    back: { content: 'flow' },
    trigger: { content: 'trigger', replaces: 'label' },
  },
  root: 'div',
})
