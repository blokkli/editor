<template>
  <CompositionNotice v-if="isEditing && notice" :reason="notice" />
  <div
    v-if="rendered"
    ref="root"
    class="bk-analyze-full"
    :data-bkc="rendered.scope"
    :style="frameStyle"
  >
    <CompositionNodes
      :nodes="rendered.tree"
      :children="childList"
      :texts="textMap"
      :texts-field
      :placement-of
      :stand-ins
    />
  </div>
</template>

<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  inject,
  onBeforeUnmount,
  provide,
  reactive,
  useAsyncData,
  useBlokkli,
  useHead,
  useRuntimeConfig,
  useTemplateRef,
  watch,
} from '#imports'
import type { FieldListItem } from '#blokkli/types'
import type { FieldListItemTyped } from '#blokkli-build/generated-types'
import { components, tokens } from '#blokkli-build/composition-definitions'
import { compositionChildren } from '#blokkli-build/composition-children'
import { reservedIds } from '#blokkli-build/composition-config'
import {
  INJECT_EDIT_CONTEXT,
  INJECT_ENTITY_CONTEXT,
  INJECT_FIELD_LIST_BLOCKS,
  INJECT_FIELD_LIST_TYPE,
  INJECT_FIELD_PARENT_TYPE,
  INJECT_IS_EDITING,
  INJECT_IS_NESTED,
  INJECT_IS_PREVIEW,
  INJECT_MUTATED_FIELDS_MAP,
  INJECT_NESTING_LEVEL,
} from '#blokkli/helpers/injections'
import { getTokenProperties } from '../../helpers'
import { headHasStyle } from '../../helpers/headStyle'
import { asStoredComposition, verifyComposition } from '../../shared/verify'
import type { CompositionPublicKey, VerifyOutcome } from '../../shared/verify'
import { readCompiled } from '../../shared/convert'
import { checkCss, checkTree, writeCss } from '../../shared/check'
import type { CheckContext } from '../../shared/check'
import { moduleCss } from '../../shared/styles'
import { resolveFrame } from '../../shared/frame'
import { nodesInOrder } from '../../shared/format'
import { readMeasured } from '../../shared/measured'
import { placeImages } from '../../shared/placement'
import { controlCss } from '../../shared/controls'
import { useCompositionAdapter } from '../../composables/useCompositionAdapter'
import { INJECT_COMPOSITION_SELECTION } from '../../mechanics/reveal'
import { INJECT_COMPOSITION_FRAME } from '../../mechanics/overlay'
import type { SelectionHandler } from '../../mechanics/reveal'
import CompositionNodes from '../CompositionNodes'

// Only while editing: it brings the editor's icon and texts.
const CompositionNotice = defineAsyncComponent(
  () => import('../CompositionNotice/index.vue'),
)

const props = defineProps<{
  /** The stored value: the compiled composition and its signature. */
  value: unknown
  /** The paragraphs the composition places: its field's list. */
  children?: Array<FieldListItem | null | undefined> | null
  /** The field that holds them. */
  fieldName?: string
  /**
   * The paragraph's texts (`{{ texts.title }}`), in the page's language: the
   * words, and for a markup text (`v-html="texts.intro"`) the HTML the
   * backend filtered with its field's format (`processed`). A text that isn't
   * here renders empty, and so does a markup text without `processed`.
   */
  texts?: Array<
    { key: string; value: string; processed?: string | null } | null | undefined
  > | null
  /**
   * The paragraph's field of texts (`field_blokkli_composition_texts` in
   * Drupal): while editing, each text is edited as `<field>:<key>`.
   */
  textsField?: string
  /**
   * The value of the paragraph's option that picks the frame around it, when
   * `tokens.ts` has a frame per value (`frame.option`). Its images are sized
   * for that frame; without it, for the widest.
   */
  frame?: string
  /**
   * The composition comes first on the page (the first paragraph of the
   * page's field): the images in its first screen load with the page, the
   * largest first. Without it, all lazily.
   */
  atTop?: boolean
  /**
   * In the editor's measuring: each placed paragraph renders as a stand-in,
   * an empty root with only its label (a link's), by key.
   */
  standIns?: Record<string, string> | null
  /**
   * Called once the composition shows, with its CSS in the page's head: the
   * editor's measurement waits for it.
   */
  onReady?: (root: HTMLElement) => void
}>()

/** The module's own rules, the same on every page. */
const MODULE_CSS = moduleCss(getTokenProperties(tokens))

/** What the renderer checks against: the current definitions. */
const CHECK_CONTEXT: CheckContext = {
  bundles: Object.keys(compositionChildren),
  components,
  reservedIds,
}

// The wrapper has the class "bk-analyze-full": the markup and the styles in it
// are content, so the editor's axe analyzer applies every rule inside it
// (src/runtime/editor/features/analyze/analyzers/helpers/place.ts).
const root = useTemplateRef('root')
/** The look of the site's controls: the project's, or blökkli's. */
const controlStyles = controlCss(useCompositionAdapter().styles)
const entity = inject(INJECT_ENTITY_CONTEXT, null)
const isEditing = inject(INJECT_IS_EDITING, false)
const isPreview = inject(INJECT_IS_PREVIEW, null)
const mutatedFields = inject(INJECT_MUTATED_FIELDS_MAP, null)
const editContext = inject(INJECT_EDIT_CONTEXT, null)
const nestingLevel = inject(INJECT_NESTING_LEVEL, 0)
const fieldKey =
  entity && props.fieldName ? entity.uuid + ':' + props.fieldName : ''

const config = useRuntimeConfig().public.blokkli?.composition as
  | { publicKeys?: CompositionPublicKey[]; revokedKeys?: string[] }
  | undefined
const publicKeys = config?.publicKeys ?? []
const revokedKeys = config?.revokedKeys ?? []

// A map: a key can be any identifier, `constructor` too.
const textMap = computed(
  () =>
    new Map(
      (props.texts ?? []).flatMap((text) =>
        text
          ? [
              [
                text.key,
                { value: text.value, processed: text.processed },
              ] as const,
            ]
          : [],
      ),
    ),
)

const stored = computed(() => {
  if (typeof props.value !== 'string') return asStoredComposition(props.value)
  try {
    return asStoredComposition(JSON.parse(props.value))
  } catch {
    return null
  }
})

// The signature is verified without a request: on the server, whose answer
// the payload carries to the browser, or in the browser (the SPA, the editor).
// Only the outcome is in the payload, not the composition again.
const { data: outcome } = useAsyncData<VerifyOutcome | null>(
  () => 'bkc:' + (stored.value?.signature ?? ''),
  async () => {
    if (!stored.value) return null
    const result = await verifyComposition(
      stored.value,
      publicKeys,
      revokedKeys,
    )
    if (import.meta.client && result === 'unsupported') warnUnsupported()
    return result
  },
)

const compiled = computed(() =>
  stored.value ? readCompiled(stored.value.compiled) : null,
)

/** What renders: the checked tree, and the CSS unless the key was revoked. */
const rendered = computed(() => {
  const value = compiled.value
  if (
    !value ||
    value === 'newer' ||
    (outcome.value !== 'verified' && outcome.value !== 'revoked')
  ) {
    return null
  }
  return {
    scope: value.scope,
    tree: checkTree(value.tree, CHECK_CONTEXT),
    css:
      outcome.value === 'verified'
        ? writeCss(checkCss(value.css), {
            scope: value.scope,
            editing: isEditing,
          })
        : '',
  }
})

/**
 * Where each placed paragraph is shown: its image's sizes, crops and loading,
 * from the boxes the editor measured when it wrote the composition (if they
 * are of this output), in the frame around it.
 */
const placementOf = computed(() => {
  const tree = rendered.value?.tree ?? []
  const keys = nodesInOrder(tree).flatMap((node) =>
    node.kind === 'child' ? [node.key] : [],
  )
  return placeImages({
    tree,
    measured: stored.value
      ? readMeasured(stored.value.measured, stored.value.signature, keys)
      : null,
    frame: resolveFrame(tokens.frame, props.frame),
    atTop: props.atTop,
  })
})

/** Why it isn't shown (or shown without its CSS), for the editor's notice. */
const notice = computed(() => {
  if (!stored.value || !outcome.value) return null
  if (outcome.value === 'unsupported') return 'unsupported'
  if (outcome.value === 'invalid' || !compiled.value) return 'invalid'
  if (compiled.value === 'newer') return 'newer'
  if (outcome.value === 'revoked') return 'revoked'
  return null
})

// While editing and in the preview, the field's blocks as the edit state has
// them; else the visible ones.
const childList = computed<FieldListItem[]>(() => {
  if (
    (isEditing || isPreview?.value) &&
    mutatedFields &&
    editContext &&
    fieldKey
  ) {
    return (mutatedFields[fieldKey]?.list ?? []).map((item) => ({
      ...item,
      options: {
        ...item.options,
        ...(editContext.mutatedOptions[item.uuid] ?? {}),
      },
    }))
  }
  return (props.children ?? []).filter(
    (item): item is FieldListItem => !!item && item.isVisible !== false,
  )
})

// What a field gives its blocks: they're nested in the composition.
provide(INJECT_IS_NESTED, true)
provide(INJECT_NESTING_LEVEL, nestingLevel + 1)
provide(
  INJECT_FIELD_LIST_TYPE,
  computed(() => 'default' as const),
)
provide(
  INJECT_FIELD_LIST_BLOCKS,
  childList as unknown as typeof childList & {
    value: FieldListItemTyped[]
  },
)
provide(INJECT_FIELD_PARENT_TYPE, entity?.bundle ?? '')

// While editing, the field is registered without a list: the composition
// places its blocks, so the editor offers no place before, after or between
// them.
if (isEditing && entity && props.fieldName) {
  const { dom } = useBlokkli()
  const fieldName = props.fieldName
  const data = {
    fieldListType: 'default' as const,
    allowedFragments: [],
    isNested: true,
    nestingLevel: nestingLevel + 1,
    dropAlignment: null,
    zIndex: 0,
    isPager: false,
    hostPlacesBlocks: true,
  }
  let registered = false
  watch(
    root,
    (el) => {
      if (!(el instanceof HTMLElement)) return
      if (registered) {
        dom.updateFieldElement(entity, fieldName, el, data)
      } else {
        dom.registerField(entity, fieldName, el, data)
        registered = true
      }
    },
    { immediate: true },
  )
  onBeforeUnmount(() => {
    if (registered) dom.unregisterField(entity, fieldName)
  })
}

// While editing, the mechanics follow the selection, as fields in proxy mode
// do, since it changes from anywhere: they show a block selected inside the
// composition (its tab, slide, overlay, step or side), and an overlay closes
// once nothing in it is selected. Before the render, so the editor measures
// the block shown. Not while dragging, which selects what it presses.
//
// They follow what the editor asks to be shown in the same way (its `reveal`
// event: a text whose change is being approved), as if that element were the
// selected block. Once nothing is asked for any more, the selection counts
// again.
if (isEditing) {
  const { dom, selection, eventBus } = useBlokkli()
  const handlers = new Set<SelectionHandler>()
  provide(INJECT_COMPOSITION_SELECTION, {
    add: (handler) => handlers.add(handler),
    remove: (handler) => handlers.delete(handler),
  })

  const notify = (shown: Element[]) => {
    for (const handler of handlers) handler(shown)
  }

  /** The selected blocks inside the composition. */
  const selectedBlocks = (): Element[] => {
    const el = root.value
    const selected: Element[] = []
    for (const uuid of selection.uuids.value) {
      const block = dom.registeredBlocks.value[uuid]
      if (block && el?.contains(block)) selected.push(block)
    }
    return selected
  }

  watch(
    () => (selection.isDragging.value ? null : selection.uuids.value.join(',')),
    (key) => {
      if (key === null) return
      notify(selectedBlocks())
    },
  )

  const onReveal = (e: { element: HTMLElement | null }) => {
    if (!e.element) {
      notify(selectedBlocks())
      return
    }
    notify(root.value?.contains(e.element) ? [e.element] : [])
  }
  eventBus.on('reveal', onReveal)
  onBeforeUnmount(() => eventBus.off('reveal', onReveal))
}

// While editing, an open dialog is centred over the composition, inside its
// containment: the composition grows to hold the tallest one, with some room
// around it.
const held = reactive(new Map<symbol, number>())
const frameStyle = computed(() => {
  if (!held.size) return undefined
  return { minHeight: `${Math.max(...held.values()) + 32}px` }
})
if (isEditing) {
  provide(INJECT_COMPOSITION_FRAME, {
    hold: (id, height) => held.set(id, height),
    release: (id) => held.delete(id),
  })
}

// Once the composition shows with its CSS in the page's head, for the
// editor's measurement. A revoked key's composition and one with only
// `@editing` rules have no CSS to wait for.
if (import.meta.client && props.onReady) {
  const onReady = props.onReady
  let observer: MutationObserver | null = null
  watch(
    () => [root.value, rendered.value?.css] as const,
    ([el, css]) => {
      observer?.disconnect()
      observer = null
      if (!(el instanceof HTMLElement)) return
      if (!css || headHasStyle(css)) {
        onReady(el)
        return
      }
      observer = new MutationObserver(() => {
        if (!headHasStyle(css)) return
        observer?.disconnect()
        observer = null
        onReady(el)
      })
      observer.observe(document.head, {
        childList: true,
        subtree: true,
        characterData: true,
      })
    },
    { immediate: true },
  )
  onBeforeUnmount(() => observer?.disconnect())
}

// The page's nonce, for the <style> elements made in the browser: under a
// strict Content-Security-Policy they need it. On the server, nuxt-security
// adds it to every <style> itself.
const nonce = import.meta.client
  ? document.querySelector<HTMLElement>('[nonce]')?.nonce || undefined
  : undefined

// One element per scope: copies of a composition share their CSS. Their
// order doesn't matter: the module's rules and the controls' look set other
// properties, and the composition's selectors outweigh both.
useHead({
  style: computed(() => {
    const styles: { key: string; textContent: string; nonce?: string }[] = [
      { key: 'bkc', textContent: MODULE_CSS, ...(nonce ? { nonce } : {}) },
      {
        key: 'bkc-controls',
        textContent: controlStyles,
        ...(nonce ? { nonce } : {}),
      },
    ]
    if (rendered.value?.css) {
      styles.push({
        key: 'bkc-' + rendered.value.scope,
        textContent: rendered.value.css,
        ...(nonce ? { nonce } : {}),
      })
    }
    return styles
  }),
})
</script>

<script lang="ts">
let warned = false

/** Once per page: on an http origin, the browser can't verify signatures. */
function warnUnsupported() {
  if (warned) return
  warned = true
  console.warn(
    'blökkli: compositions are not shown, because this browser has no crypto.subtle to verify their signatures. It only has it on https (or localhost).',
  )
}
</script>
