import { defineComponent } from '#imports'
import type { PropType, VNodeChild } from 'vue'

/**
 * Renders a slot of an item (a `<Tab>`'s trigger or content) where its parent
 * places it. A component of its own, so that a new render function patches
 * what's there instead of mounting it again.
 */
export default defineComponent({
  name: 'ItemSlot',
  props: {
    render: {
      type: Function as PropType<() => VNodeChild[]>,
      default: undefined,
    },
  },
  setup(props) {
    return () => props.render?.()
  },
})
