<script lang="ts">
import { cloneVNode } from 'vue'
import { defineComponent } from '#imports'
import type { CompositionIconName } from '#blokkli-build/composition-definitions'
import { useCompositionAdapter } from '../../../../composables/useCompositionAdapter'

// The adapter's icon, as one element: the composition's class, id and style
// fall through to it. Decoration: screen readers skip it.
export default defineComponent({
  props: {
    name: { type: String, required: true },
  },
  setup(props) {
    const adapter = useCompositionAdapter()
    return () => {
      const node = adapter.icon?.(props.name as CompositionIconName)
      return node ? cloneVNode(node, { 'aria-hidden': 'true' }) : null
    }
  },
})
</script>
