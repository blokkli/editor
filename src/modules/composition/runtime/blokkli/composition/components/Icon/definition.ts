import { defineCompositionComponent } from '../../../../types'

// One of the project's icons: blokkli/composition/icons.ts names them (the
// definitions' template fills them in), the composition adapter renders them.
// Without icons.ts there's no <Icon>.
export default defineCompositionComponent('Icon', {
  props: {
    name: { type: 'enum', values: [], required: true },
  },
  root: 'svg',
})
