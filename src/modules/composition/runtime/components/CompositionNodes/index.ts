import {
  computed,
  defineAsyncComponent,
  defineComponent,
  h,
  inject,
  provide,
} from '#imports'
import { resolveDirective, withDirectives } from 'vue'
import type { PropType, VNode, VNodeChild } from 'vue'
import type {
  CompositionChildNode,
  CompositionComponentNode,
  CompositionElementNode,
  CompositionNode,
  CompositionStyle,
} from '../../shared/format'
import type { FieldListItem } from '#blokkli/types'
import { components } from '#blokkli-build/composition-definitions'
import { componentRenderers } from '#blokkli-build/composition-components'
import { compositionChildren } from '#blokkli-build/composition-children'
import type {
  CompositionComponentDefinition,
  CompositionComponentItem,
  CompositionPropValue,
  CompositionText,
} from '../../types'
import { markedName, renderedTexts, textProp } from './texts'
import type { CompositionTextValue } from './texts'
import { CHILD_KEY_OPTION, containers } from '../../shared/markup'
import { countInside } from '../../shared/inside'
import type { CompositionImagePlacement } from '../../shared/placement'
import {
  INJECT_FIELD_PARENT_TYPE,
  INJECT_IS_EDITING,
  INJECT_IS_PREVIEW,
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
      type: Object as PropType<CompositionImagePlacement>,
      required: true,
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
    /** The paragraph's texts, by key. */
    texts: {
      type: Object as PropType<ReadonlyMap<string, CompositionTextValue>>,
      default: () => new Map(),
    },
    /**
     * The paragraph's field of texts (`field_blokkli_composition_texts` in
     * Drupal): its texts are marked for editing as `<field>:<key>`. Without
     * it, they aren't.
     */
    textsField: {
      type: String,
      default: '',
    },
    /**
     * Where each placed paragraph is shown: an image's sizes, crops and
     * loading (`placeImages`).
     */
    placementOf: {
      type: Function as PropType<
        (node: CompositionChildNode) => CompositionImagePlacement
      >,
      required: true,
    },
    /**
     * In the editor's measuring: each placed paragraph renders as a stand-in,
     * its component's root (its root tag, else a `div`) with the class, the id
     * and the key, and only its label (a link's), by key. Its paragraphs may
     * not exist yet.
     */
    standIns: {
      type: Object as PropType<Record<string, string> | null>,
      default: null,
    },
  },
  setup(props) {
    const isEditing = inject(INJECT_IS_EDITING, false)
    const isPreview = inject(INJECT_IS_PREVIEW, null)
    const parentType = inject(INJECT_FIELD_PARENT_TYPE, '')
    // Registered by blökkli's plugin; a no-op outside the editor.
    const editable = resolveDirective('blokkli-editable')

    const texts = computed(() => renderedTexts(props.texts, props.textsField))

    /**
     * A component's props, with its definition's defaults; a text prop, a
     * literal or a text of the paragraph, as a `CompositionText`.
     */
    function propsOf(
      definition: CompositionComponentDefinition,
      node: CompositionComponentNode,
    ): Record<string, CompositionPropValue | CompositionText> {
      const result: Record<string, CompositionPropValue | CompositionText> = {}
      for (const [name, prop] of Object.entries(definition.props)) {
        const value = node.props[name] ?? prop.default
        if (prop.type === 'text') {
          const text = textProp(texts.value, value, node.texts?.[name])
          if (text) result[name] = text
        } else if (value !== undefined) {
          result[name] = value
        }
      }
      return result
    }

    /**
     * Each item's index in its container (a `<Step>` in its `<Steps>`), set
     * when the container renders, before its slots do.
     */
    const insideIndex = new WeakMap<CompositionComponentNode, number>()

    /**
     * A placed paragraph, found by its key: no box around it. Its class, its
     * id and its key pass through `BlokkliItem` to the root of the paragraph's
     * component, the element the markup placed. Without its paragraph,
     * nothing; in the editor's measuring, its stand-in.
     */
    function renderChild(node: CompositionChildNode): VNodeChild {
      if (props.standIns) {
        const label = Object.hasOwn(props.standIns, node.key)
          ? props.standIns[node.key]
          : undefined
        return h(
          compositionChildren[node.bundle]?.rootTag ?? 'div',
          { id: node.id, class: node.class, 'data-bkc-child': node.key },
          label || undefined,
        )
      }
      const index = props.children.findIndex(
        (child) => child.options?.[CHILD_KEY_OPTION] === node.key,
      )
      const item = props.children[index]
      if (!item || item.bundle !== node.bundle) return null
      const placement = props.placementOf(node)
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
              // As a field marks its blocks in the preview, which finds a
              // paragraph by it.
              'data-bk-uuid': isPreview?.value ? item.uuid : undefined,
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
              props: propsOf(childDefinition, child),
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
          ...propsOf(definition, node),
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
      // How many of these nodes have shown each text so far.
      const shown = new Map<string, number>()

      /**
       * An element whose whole content is a text: marked, so editors edit it
       * where it is. The directive reads the text's name once, when the element
       * is created. So its key has the name: when the composition changes, an
       * element that shows another text is another element.
       */
      function textElement(
        node: CompositionElementNode,
        attrs: Record<string, unknown>,
        content: VNodeChild[] | undefined,
      ): VNode {
        const name = editable
          ? markedName(texts.value, node.children)
          : undefined
        if (!editable || !name) return h(node.tag, attrs, content)
        const index = shown.get(name) ?? 0
        shown.set(name, index + 1)
        return withDirectives(
          h(node.tag, { ...attrs, key: `${name}#${index}` }, content),
          [[editable, { name }]],
        )
      }

      return nodes.map((node) => {
        if (node.kind === 'text') return node.text
        if (node.kind === 'reference') return texts.value.get(node.key)
        // Only as an element's whole content, rendered there.
        if (node.kind === 'markup') return null
        if (node.kind === 'child') return renderChild(node)
        if (node.kind === 'element') {
          const attrs: Record<string, unknown> = { ...node.attrs }
          for (const [name, key] of Object.entries(node.texts ?? {})) {
            attrs[name] = texts.value.get(key)
          }
          // While editing, every panel can be reached: all of them open, and
          // none closes another (an exclusive group shares a name).
          if (isEditing && node.tag === 'details') {
            attrs.open = ''
            delete attrs.name
          }
          const common = {
            ...attrs,
            class: node.class,
            id: node.id,
            style: toStyle(node.style),
          }
          // A markup text: the HTML the backend filtered, the element's whole
          // content. The tree check keeps it only there.
          const only = node.children[0]
          if (only?.kind === 'markup') {
            return textElement(
              node,
              { ...common, innerHTML: texts.value.html(only.key) },
              undefined,
            )
          }
          const children = render(node.children)
          return textElement(
            node,
            common,
            children.length ? children : undefined,
          )
        }
        return renderComponent(node)
      })
    }

    return () => render(props.nodes)
  },
})
