import { allSymbolNames } from '#nuxt-svg-icon-sprite/runtime'
import { defineCompositionIcons } from '#blokkli/composition/types'

// Every symbol of the site's sprite (app/assets/symbols): the list follows it.
// The server's compiler loads this file too: the sprite module provides its
// runtime to Nitro.
export default defineCompositionIcons({ names: [...allSymbolNames] })
