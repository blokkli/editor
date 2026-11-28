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
  CompositionComponentNode,
  CompositionNode,
  CompositionStyle,
} from '../../shared/format'
import type { FieldListItem } from '#blokkli/types'
import { components, tokens } from '#blokkli-build/composition-definitions'
import { componentRenderers } from '#blokkli-build/composition-components'
import type {
  CompositionComponentDefinition,
  CompositionComponentItem,
  CompositionPropValue,
} from '../../types'
import { CHILD_KEY_OPTION, containers } from '../../shared/markup'
import { countInside } from '../../shared/inside'
import { computePlacement } from '../../shared/placement'
import type { CompositionImagePlacement } from '../../shared/placement'
import {
  INJECT_FIELD_PARENT_TYPE,
  INJECT_IS_EDITING,
} from '#blokkli/helpers/injections'
import BlokkliItem from '../../../../../runtime/components/BlokkliItem.vue'
import { INJECT_COMPOSITION_CHILD } from '../../composables/useCompositionChild'

/** The components others go inside, at any depth (`Steps`). */
const containerTags = containers(components)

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

/** A component's props, with its definition's defaults. */
function withDefaults(
  definition: CompositionComponentDefinition,
  props: Record<string, CompositionPropValue>,
): Record<string, CompositionPropValue> {
  const result: Record<string, CompositionPropValue> = {}
  for (const [name, prop] of Object.entries(definition.props)) {
    const value = props[name] ?? prop.default
    if (value !== undefined) result[name] = value
  }
  return result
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
     * Each item's index in its container (a `<Step>` in its `<Steps>`), set
     * when the container renders, before its slots do.
     */
    const insideIndex = new WeakMap<CompositionComponentNode, number>()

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

    function renderSlots(
      node: CompositionComponentNode,
    ): Record<string, () => VNodeChild[]> {
      return Object.fromEntries(
        Object.entries(node.slots).map(([name, nodes]) => [
          name,
          () => render(nodes),
        ]),
      )
    }

    /**
     * A component: its render component, with its props, its slots and, for
     * a component with children (`Tabs`), the children as `items`, which it
     * renders itself. A child without its parent renders nothing. A container
     * (`Steps`) gets the `count` of its items, each item its `index`: the
     * server renders them before the items' setup runs.
     */
    function renderComponent(node: CompositionComponentNode): VNodeChild {
      const definition = components[node.name]
      const renderer = componentRenderers[node.name]
      if (!definition || !renderer) return null

      const slots = renderSlots(node)
      let items: CompositionComponentItem[] | undefined
      if (definition.children) {
        // The tree check doesn't check what's inside: anything but the
        // children the definition names is left out.
        const children = definition.children
        items = (node.slots.default ?? []).flatMap((child) => {
          if (child.kind !== 'component' || !children.includes(child.name)) {
            return []
          }
          const childDefinition = components[child.name]
          if (!childDefinition) return []
          return [
            {
              tag: child.name,
              props: withDefaults(childDefinition, child.props),
              class: child.class,
              id: child.id,
              style: toStyle(child.style),
              slots: renderSlots(child),
            },
          ]
        })
        delete slots.default
      }

      let count: number | undefined
      if (containerTags.has(node.name)) {
        const inside = countInside(node, components)
        inside.indices.forEach((index, item) => insideIndex.set(item, index))
        count = inside.count
      }
      const index = definition.inside ? insideIndex.get(node) : undefined

      return h(
        renderer,
        {
          ...withDefaults(definition, node.props),
          class: node.class,
          id: node.id,
          style: toStyle(node.style),
          ...(items ? { items } : {}),
          ...(count !== undefined ? { count } : {}),
          ...(index !== undefined ? { index } : {}),
        },
        slots,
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
        return renderComponent(node)
      })
    }

    return () => render(props.nodes)
  },
})
