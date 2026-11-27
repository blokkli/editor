import { allSymbolNames } from '#nuxt-svg-icon-sprite/runtime'
import { defineCompositionComponent } from '#blokkli/composition/types'

// Every symbol of the site's sprite (app/assets/symbols): the list follows it.
export default defineCompositionComponent('Icon', {
  props: {
    name: { type: 'enum', values: [...allSymbolNames], required: true },
  },
  root: 'svg',
})
