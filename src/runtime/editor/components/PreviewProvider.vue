<template>
  <slot :mutated-entity="mutatedEntity" />
</template>

<script lang="ts" setup generic="T">
import {
  ref,
  reactive,
  computed,
  inject,
  provide,
  onMounted,
  onBeforeUnmount,
  useRouter,
  useAsyncData,
  useState,
} from '#imports'
import type { MutatedOptions } from '#blokkli/editor/types/state'
import '#blokkli-build/styles.css'
import getAdapter from '#blokkli-build/edit-adapter'
import {
  INJECT_EDIT_CONTEXT,
  INJECT_IS_PREVIEW,
  INJECT_MUTATED_FIELDS_MAP,
  INJECT_PROVIDER_KEY,
} from '#blokkli/helpers/injections'
import broadcastProvider from '#blokkli/editor/providers/broadcast'
import { getFieldKey } from '#blokkli/helpers'
import { intersects } from '#blokkli/editor/helpers/geometry'
import { isMessageFrom } from '#blokkli/editor/helpers/message'
import type { AdapterContext } from '../../editor/adapter'
import {
  eventBus,
  frameEventBus,
  type UpdatePreviewStateEvent,
} from '#blokkli/editor/events'
import definitionProvider from '#blokkli/editor/providers/definition'
import { addElementClasses } from '#blokkli/editor/composables'
import type { UpdateBlockOptionEvent } from '../features/options/types'
import type { MutatedField } from '../types/state'
import type { ValidProviderTypes } from '#blokkli-build/generated-types'

const props = defineProps<{
  entity?: T
  entityType: string
  entityUuid: string
  entityBundle: string
  language: string
  providerType: ValidProviderTypes
}>()

defineSlots<{
  default(props: { mutatedEntity: T }): any
}>()

const emit = defineEmits<{
  (e: 'ready'): void
}>()

const context = computed<AdapterContext>(() => {
  return {
    entityType: props.entityType,
    entityBundle: props.entityBundle,
    entityUuid: props.entityUuid,
    language: props.language,
  }
})
const interfaceLanguage = computed(() => context.value.language)

/**
 * The changed options of the page itself. The page reads them from this state
 * (`defineBlokkliProvider`), in place of its published ones.
 */
const overrideHostOptions = useState<Record<string, string> | null>(
  'options:' + inject(INJECT_PROVIDER_KEY, ''),
)

const adapter = await getAdapter(context)
const fieldConfig = await adapter.getFieldConfig()
const router = useRouter()
const broadcast = broadcastProvider()
const definitions = definitionProvider(props.providerType, interfaceLanguage)

let timeout: any = null
const mutatedFieldsMap = reactive<Record<string, MutatedField | undefined>>({})
const mutatedOptions = reactive<MutatedOptions>({})
const mutatedEntityFromState = ref<T | null>(null)

const mutatedEntity = computed(
  () => mutatedEntityFromState.value || props.entity,
)

const { data, refresh, error } = await useAsyncData(() =>
  adapter.loadState().then((v) => adapter.mapState(v)),
)

/**
 * When the edit state was last changed, as far as the preview knows. It starts
 * from the loaded state, so that a change made before the first poll is loaded
 * as well.
 */
let lastChanged: string | null = data.value?.lastChanged ?? null

function onUpdatePreviewState(e: UpdatePreviewStateEvent) {
  const existingKeys = Object.keys(mutatedFieldsMap)
  const newKeys = new Set<string>()

  for (let i = 0; i < e.fields.length; i++) {
    const field = e.fields[i]!
    const key = getFieldKey(field.entityUuid, field.name)
    mutatedFieldsMap[key] = field
    newKeys.add(key)
  }

  for (let i = 0; i < existingKeys.length; i++) {
    const key = existingKeys[i]!
    if (!newKeys.has(key)) {
      mutatedFieldsMap[key] = undefined
    }
  }

  for (const [uuid, options] of Object.entries(e.mutatedOptions)) {
    if (JSON.stringify(mutatedOptions[uuid]) !== JSON.stringify(options)) {
      mutatedOptions[uuid] = options
    }
  }

  overrideHostOptions.value = e.mutatedHostOptions
  mutatedEntityFromState.value = e.mutatedEntity
}

const updateState = () => {
  onUpdatePreviewState({
    fields: data.value?.mutatedState?.fields || [],
    mutatedOptions: data.value?.mutatedState?.mutatedOptions || {},
    mutatedHostOptions: data.value?.mutatedState?.mutatedHostOptions || {},
    mutatedEntity: data.value?.mutatedEntity || {},
  })
}

updateState()

const isPreview = computed(() => !error.value)

provide(INJECT_MUTATED_FIELDS_MAP, mutatedFieldsMap)
provide(INJECT_IS_PREVIEW, isPreview)
provide(INJECT_EDIT_CONTEXT, {
  mutatedOptions,
  eventBus,
  definitions,
  selectedUuids: computed<string[]>(() => {
    return []
  }),
  isFieldEditable: (entityType, entityBundle, fieldName) =>
    fieldConfig.find(
      (field) =>
        field.entityType === entityType &&
        field.entityBundle === entityBundle &&
        field.name === fieldName,
    )?.canEdit !== false,
})

/**
 * Listen to window messages and emit the matching frameEventBus event.
 *
 * Only the editor's messages are accepted: they change what the preview
 * renders. The editor is the parent window, on the same origin.
 */
function onMessage(e: MessageEvent) {
  if (!isMessageFrom(e, window.parent, window.location.origin)) {
    return
  }
  if (
    e.data &&
    typeof e.data === 'object' &&
    e.data.name &&
    typeof e.data.name === 'string' &&
    e.data.name.startsWith('blokkli__')
  ) {
    const name = e.data.name.replace('blokkli__', '')
    const data = e.data.data
    frameEventBus.emit(name, data)
  }
}

const onMouseDown = () => {
  broadcast.emit('previewFocused')
}

/**
 * Check the last changed date and update the mutated state if there is an
 * update.
 */
function checkChangedDate() {
  // State loading has failed, so we can return here; no need to poll.
  if (!isPreview.value) {
    return
  }

  clearTimeout(timeout)

  const delay = adapter.getLastChanged ? 1000 : 5000

  timeout = setTimeout(async () => {
    const changed = adapter.getLastChanged
      ? await adapter.getLastChanged()
      : new Date().toISOString()
    if (changed) {
      if (lastChanged !== null && lastChanged !== changed) {
        await refresh()
        updateState()
      }
      lastChanged = changed
      checkChangedDate()
    }
  }, delay)
}

const onWheel = (e: WheelEvent) => {
  if (e.ctrlKey) {
    e.preventDefault()
  }
}

const isInIframe = () => window.parent !== window

const onFocusItem = (uuid: string) => {
  const el = document.querySelector(`[data-bk-uuid="${uuid}"]`)
  if (el) {
    const elRect = el.getBoundingClientRect()
    if (
      !intersects(elRect, {
        x: 0,
        y: 0,
        width: window.innerWidth,
        height: window.innerHeight,
      })
    ) {
      el.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
        inline: 'center',
      })
    }
  }
}
const onUpdateOption = (option: UpdateBlockOptionEvent) => {
  const { uuid, key, value } = option

  if (uuid === 'HOST') {
    overrideHostOptions.value = { ...overrideHostOptions.value, [key]: value }
    return
  }

  if (!mutatedOptions[uuid]) {
    mutatedOptions[uuid] = {}
  }

  mutatedOptions[uuid][key] = value
}

addElementClasses(document.body, 'bk-body-preview')
addElementClasses(document.documentElement, 'bk-html-preview')

onMounted(() => {
  if (isInIframe()) {
    frameEventBus.on('updatePreviewState', onUpdatePreviewState)
    frameEventBus.on('focus', onFocusItem)
    frameEventBus.on('updateOption', onUpdateOption)
    // We are a preview inside the iframe of the main editing app.
    // In this case updated state is passed in via postMessage from the main
    // editing app.
    window.addEventListener('message', onMessage)
    window.addEventListener('wheel', onWheel, { passive: false })
    document.documentElement.addEventListener('mousedown', onMouseDown)

    // Prevent navigating away from the preview when clicking Nuxt links.
    router.push = () => Promise.resolve()
    router.replace = () => Promise.resolve()
  } else {
    // We are a standalone page in preview mode. Setup polling for changes.
    checkChangedDate()
  }
  emit('ready')
})

onBeforeUnmount(() => {
  clearTimeout(timeout)
  // The state outlives the preview: without this, the next page of the same
  // bundle, opened within the app, would take these options too.
  overrideHostOptions.value = null
  window.removeEventListener('wheel', onWheel)
  window.removeEventListener('message', onMessage)
  document.documentElement.removeEventListener('mousedown', onMouseDown)
  frameEventBus.off('updatePreviewState', onUpdatePreviewState)
  frameEventBus.off('focus', onFocusItem)
  frameEventBus.off('updateOption', onUpdateOption)
})
</script>

<style lang="postcss">
.bk-body-preview {
  @apply overflow-hidden;
  @apply overflow-y-auto;
}
</style>
