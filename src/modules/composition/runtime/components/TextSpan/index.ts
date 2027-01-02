import { defineComponent, h } from '#imports'
import { resolveDirective, withDirectives } from 'vue'
import type { PropType } from 'vue'
import type { CompositionText } from '../../types'

/**
 * Shows a text prop (a trigger's label) in a `<span>`: marked for editing when
 * it's a text of the paragraph, so editors edit it where it is. Nothing
 * without a text.
 */
export default defineComponent({
  name: 'TextSpan',
  props: {
    text: {
      type: Object as PropType<CompositionText | undefined>,
      default: undefined,
    },
  },
  setup(props) {
    // Registered by blökkli's plugin; a no-op outside the editor.
    const editable = resolveDirective('blokkli-editable')
    return () => {
      const text = props.text
      if (!text) return null
      if (!editable || !text.name) return h('span', text.value)
      // The directive reads the name once, when the element is created: with
      // another text, it's another element.
      return withDirectives(h('span', { key: text.name }, text.value), [
        [editable, { name: text.name }],
      ])
    }
  },
})
