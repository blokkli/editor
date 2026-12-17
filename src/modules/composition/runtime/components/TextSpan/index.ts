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
      const span = h('span', text.value)
      return editable && text.name
        ? withDirectives(span, [[editable, { name: text.name }]])
        : span
    }
  },
})
