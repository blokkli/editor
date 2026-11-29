import { SpriteSymbol } from '#components'
import { defineCompositionAdapter } from '#blokkli/composition/runtime-adapter'
import slides from './controls/slides.css?inline'
import dialog from './controls/dialog.css?inline'
import compare from './controls/compare.css?inline'

// How the site's compositions render: the sprite's icons, and the look of the
// mechanics' controls (controls/), the same in every composition.
export default defineCompositionAdapter(() => ({
  icon: (name) =>
    h(SpriteSymbol, {
      name,
      width: '1em',
      height: '1em',
      fill: 'currentColor',
    }),
  controlIcons: {
    prev: 'arrow-left',
    next: 'arrow-right',
    close: 'close',
    handle: 'arrows-horizontal',
  },
  styles: { Slides: slides, Dialog: dialog, Compare: compare },
}))
