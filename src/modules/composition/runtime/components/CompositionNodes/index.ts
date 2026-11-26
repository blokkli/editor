import {
  computed,
  defineAsyncComponent,
  defineComponent,
  h,
  inject,
  provide,
} from '#imports'
import type { PropType, VNodeChild } from 'vue'
import type {
  CompositionChildNode,
  CompositionNode,
  CompositionStyle,
} from '../../shared/format'
import type { FieldListItem } from '#blokkli/types'
import { tokens } from '#blokkli-build/composition-definitions'
import { CHILD_KEY_OPTION } from '../../shared/markup'
import { computePlacement } from '../../shared/placement'
import type { CompositionImagePlacement } from '../../shared/placement'
import {
  INJECT_FIELD_PARENT_TYPE,
  INJECT_IS_EDITING,
} from '#blokkli/helpers/injections'
import BlokkliItem from '../../../../../runtime/components/BlokkliItem.vue'
import { INJECT_COMPOSITION_CHILD } from '../../composables/useCompositionChild'

// The editor's variant, which registers the block: only loaded while editing.
const EditingBlokkliItem = defineAsyncComponent(
  () =>
    import('../../../../../runtime/components/BlokkliItem.vue?blokkliEditing=true'),
)

/**
 * A child of the composition: its key and its placement, for the paragraph
 * type's component for compositions.
 */
const CompositionChild = defineComponent({
  name: 'CompositionChild',
  props: {
    childKey: { type: String, required: true },
    placement: {
      type: Object as PropType<CompositionImagePlacement | null>,
      default: null,
    },
  },
  setup(props, { slots }) {
    provide(
      INJECT_COMPOSITION_CHILD,
      computed(() => ({ key: props.childKey, placement: props.placement })),
    )
    return () => slots.default?.()
  },
})

/** Declarations as a style object, the form Vue's `style` binding takes. */
function toStyle(
  style: CompositionStyle | undefined,
): Record<string, string> | undefined {
  return style ? Object.fromEntries(style) : undefined
}

/**
 * Renders a composition's tree, already checked again by the renderer. The
 * CSS reaches it through the wrapper's scope: no attribute per element.
 */
export default defineComponent({
  name: 'CompositionNodes',
  props: {
    nodes: {
      type: Array as PropType<CompositionNode[]>,
      required: true,
    },
    /** The paragraphs of the composition's field. */
    children: {
      type: Array as PropType<FieldListItem[]>,
      default: () => [],
    },
  },
  setup(props) {
    const isEditing = inject(INJECT_IS_EDITING, false)
    const parentType = inject(INJECT_FIELD_PARENT_TYPE, '')

    /**
     * A placed paragraph, found by its key: no box around it. Its class, its
     * id and its key pass through `BlokkliItem` to the root of the paragraph's
     * component, the element the markup placed. Without its paragraph,
     * nothing.
     */
    function renderChild(node: CompositionChildNode): VNodeChild {
      const index = props.children.findIndex(
        (child) => child.options?.[CHILD_KEY_OPTION] === node.key,
      )
      const item = props.children[index]
      if (!item || item.bundle !== node.bundle) return null
      const placement = node.imageStyle
        ? computePlacement(node.imageStyle, tokens.layout, tokens.breakpoints)
        : null
      const attrs = { id: node.id, 'data-bkc-child': node.key }
      return h(CompositionChild, { childKey: node.key, placement }, () =>
        isEditing
          ? h(EditingBlokkliItem, {
              ...attrs,
              key: item.uuid,
              uuid: item.uuid,
              bundle: item.bundle,
              options: item.options,
              props: item.props,
              isEditing: true,
              index,
              parentType,
              class: [node.class, 'bk-field-list-item'],
              'data-bk-uuid': item.uuid,
            })
          : h(BlokkliItem, {
              ...attrs,
              key: item.uuid,
              uuid: item.uuid,
              bundle: item.bundle,
              options: item.options,
              props: item.props,
              index,
              parentType,
              class: node.class,
            }),
      )
    }

    function render(nodes: CompositionNode[]): VNodeChild[] {
      return nodes.map((node) => {
        if (node.kind === 'text') return node.text
        if (node.kind === 'child') return renderChild(node)
        if (node.kind === 'element') {
          const attrs: Record<string, unknown> = { ...node.attrs }
          // While editing, every panel can be reached: all of them open, and
          // none closes another (an exclusive group shares a name).
          if (isEditing && node.tag === 'details') {
            attrs.open = ''
            delete attrs.name
          }
          const children = render(node.children)
          return h(
            node.tag,
            {
              ...attrs,
              class: node.class,
              id: node.id,
              style: toStyle(node.style),
            },
            children.length ? children : undefined,
          )
        }
        // Primitives and mechanics: none is defined yet, so the renderer's
        // check drops them before they get here.
        return null
      })
    }

    return () => render(props.nodes)
  },
})
