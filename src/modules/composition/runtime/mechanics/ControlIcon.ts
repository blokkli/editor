import { cloneVNode } from 'vue'
import { defineComponent } from '#imports'
import type { PropType } from 'vue'
import { useCompositionAdapter } from '../composables/useCompositionAdapter'
import type { CompositionControl } from '../runtimeAdapter'

/**
 * The icon of one of the site's controls, from the composition adapter, or
 * nothing: blökkli's look then draws it in CSS (on `:empty`).
 */
export default defineComponent({
  name: 'CompositionControlIcon',
  props: {
    control: { type: String as PropType<CompositionControl>, required: true },
  },
  setup(props) {
    const adapter = useCompositionAdapter()
    return () => {
      const name = adapter.controlIcons?.[props.control]
      const node = name ? adapter.icon?.(name) : null
      return node ? cloneVNode(node, { 'aria-hidden': 'true' }) : null
    }
  },
})
