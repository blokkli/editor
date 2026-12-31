<template>
  <component
    :is="tag"
    ref="providerEl"
    :data-provider-uuid="entityUuid"
    :data-provider-entity-type="entityType"
    :data-provider-entity-bundle="entityBundle"
    :data-blokkli-provider-active="isInEditor ? 'true' : 'false'"
    :data-bk-preview-ready="isPreviewing && isReady ? '' : undefined"
  >
    <ClientOnly v-if="isInEditor">
      <BlokkliRootErrorBoundary :language>
        <PreviewProvider
          v-if="isPreviewing"
          v-slot="{ mutatedEntity }"
          :entity
          :entity-type
          :entity-uuid
          :entity-bundle
          :language
          :provider-type
          @ready="isReady = true"
        >
          <slot
            :entity="mutatedEntity"
            :is-editing
            :can-edit
            :is-preview="isPreviewing"
          />
        </PreviewProvider>
        <EditLock
          v-else-if="isEditing && shouldRender && providerEl"
          :entity-type
          :entity-uuid
          :language
        >
          <EditProvider
            v-slot="{ mutatedEntity }"
            :provider-el
            :entity
            :entity-type
            :entity-uuid
            :entity-bundle
            :language
            :isolate
            :permissions
            :provider-type
            @ready="isReady = true"
          >
            <slot
              :is-editing
              :can-edit
              :is-preview="isPreviewing"
              :entity="mutatedEntity"
            />
          </EditProvider>
        </EditLock>
      </BlokkliRootErrorBoundary>
      <div v-if="!isReady" style="height: 100vh" />
    </ClientOnly>

    <ClientOnly v-else-if="isMeasuring">
      <MeasureProvider>
        <slot
          :is-editing="false"
          :can-edit
          :is-preview="false"
          :entity="entity as any"
        />
      </MeasureProvider>
    </ClientOnly>

    <slot
      v-else
      :is-editing
      :can-edit
      :is-preview="isPreviewing"
      :entity="entity as any"
    />

    <ClientOnly>
      <EditIndicator
        v-if="showIndicator"
        :uuid="entityUuid"
        :entity-type
        :edit-label
        :permissions
        :language
        @edit="edit"
      />
    </ClientOnly>
  </component>
</template>

<script lang="ts" setup generic="T">
import {
  computed,
  defineAsyncComponent,
  useRoute,
  useRouter,
  provide,
  ref,
  onMounted,
  useTemplateRef,
} from '#imports'
import {
  INJECT_ENTITY_CONTEXT,
  INJECT_PROVIDER_CONTEXT,
  INJECT_PROVIDER_TYPE,
} from '../helpers/injections'
import type { EntityContext } from '#blokkli/types'
import type {
  BlokkliProviderEntityContext,
  EditPermission,
} from '#blokkli/types/provider'
import type { ValidProviderTypes } from '#blokkli-build/generated-types'
import type PreviewProviderSFC from './../editor/components/PreviewProvider.vue'
import type EditProviderSFC from './../editor/components/EditProvider.vue'
import type EditLockSFC from './../editor/components/EditLock/index.vue'
import type BlokkliRootErrorBoundarySFC from './../editor/components/BlokkliRootErrorBoundary.vue'
import type EditIndicatorSFC from './../editor/components/EditIndicator.vue'
import type MeasureProviderSFC from './../editor/components/MeasureProvider.vue'

type BlokkliProviderProps = {
  /**
   * The entity type.
   */
  entityType: string

  /**
   * The entity bundle.
   */
  entityBundle: string

  /**
   * The entity UUID.
   */
  entityUuid: string

  /**
   * The tag to use for the root element.
   */
  tag?: string

  /**
   * The current language code.
   */
  language?: string

  /**
   * The override label for the edit button.
   */
  editLabel?: string

  /**
   * The path to use to open the editor. Defaults to the current route.path value.
   */
  editPath?: string

  /**
   * The host options as a key value object.
   */
  hostOptions?: Record<string, any>

  /**
   * The edit permissions.
   */
  permissions?: Array<EditPermission | null>

  /**
   * Whether to isolate the provider element during editing.
   */
  isolate?: boolean

  /**
   * The provider type.
   *
   * @default "default"
   */
  providerType?: ValidProviderTypes
}

const props = withDefaults(
  defineProps<
    BlokkliProviderProps &
      (
        | {
            /**
             * The entity data. Will be merged with the mutatedEntity data during editing.
             */

            entity: T
          }
        | {
            /**
             * The entity data. Will be merged with the mutatedEntity data during editing.
             */
            entity?: never
          }
      )
  >(),
  {
    tag: 'div',
    language: '',
    editLabel: '',
    editPath: undefined,
    hostOptions: undefined,
    entity: undefined,
    providerType: 'default',
    permissions: () => [],
  },
)

defineSlots<{
  default(props: {
    isEditing: boolean
    canEdit: boolean
    isPreview: boolean
    entity: T
  }): any
}>()

const isClient = import.meta.client

// The tag is an element's: the dynamic component's ref has no type of its own.
const providerEl = useTemplateRef<HTMLElement>('providerEl')

// Guard editor imports with import.meta.client so the server build
// tree-shakes the entire editor — these components only render inside
// <ClientOnly> and are never needed during SSR. The casts preserve
// per-component types for template prop/slot checking.
const PreviewProvider = (
  import.meta.client
    ? defineAsyncComponent(
        () => import('./../editor/components/PreviewProvider.vue'),
      )
    : null
) as typeof PreviewProviderSFC

const EditProvider = (
  import.meta.client
    ? defineAsyncComponent(
        () => import('./../editor/components/EditProvider.vue'),
      )
    : null
) as typeof EditProviderSFC

// One editor per page and browser: the editor renders in the tab that has
// the page's lock.
const EditLock = (
  import.meta.client
    ? defineAsyncComponent(
        () => import('./../editor/components/EditLock/index.vue'),
      )
    : null
) as typeof EditLockSFC

const BlokkliRootErrorBoundary = (
  import.meta.client
    ? defineAsyncComponent(
        () => import('./../editor/components/BlokkliRootErrorBoundary.vue'),
      )
    : null
) as typeof BlokkliRootErrorBoundarySFC

const MeasureProvider = (
  import.meta.client
    ? defineAsyncComponent(
        () => import('./../editor/components/MeasureProvider.vue'),
      )
    : null
) as typeof MeasureProviderSFC

const EditIndicator = (
  import.meta.client
    ? defineAsyncComponent(
        () => import('./../editor/components/EditIndicator.vue'),
      )
    : null
) as typeof EditIndicatorSFC

const route = useRoute()
const router = useRouter()

const shouldRender = ref(false)
const isReady = ref(false)

const isInEditor = computed<boolean>(
  () =>
    isClient &&
    !!props.entityUuid &&
    !!props.entityType &&
    !!props.entityBundle &&
    (isPreviewing.value || isEditing.value),
)

const canEdit = computed<boolean>(() => props.permissions.includes('edit'))

const canUseBlokkli = computed<boolean>(() => !!props.permissions.length)

const isEditing = computed<boolean>(
  () =>
    canUseBlokkli.value &&
    !!props.entityUuid &&
    route.query.blokkliEditing === props.entityUuid,
)

const isPreviewing = computed<boolean>(
  () => !!props.entityUuid && route.query.blokkliPreview === props.entityUuid,
)

// The page as a visitor sees it, but only the field the editor measures in
// renders, and only what it asks for.
const isMeasuring = computed<boolean>(
  () =>
    isClient &&
    !isInEditor.value &&
    !!props.entityUuid &&
    route.query.blokkliMeasure === props.entityUuid,
)

const showIndicator = computed<boolean>(
  () =>
    !!props.permissions.length &&
    !route.query.blokkliEditing &&
    !route.query.blokkliPreview &&
    !route.query.blokkliMeasure,
)

function edit(): void {
  router.push({
    path: props.editPath || route.path,
    query: {
      blokkliEditing: props.entityUuid,
      language: props.language,
    },
  })
}

const blokkliProviderEntityContext = computed<BlokkliProviderEntityContext>(
  () => {
    return {
      providerType: props.providerType,
      uuid: props.entityUuid,
      type: props.entityType,
      bundle: props.entityBundle,
      language: props.language,
    }
  },
)

const entityContext = computed<EntityContext>(() => {
  return {
    uuid: props.entityUuid,
    type: props.entityType,
    bundle: props.entityBundle,
  }
})

provide(INJECT_PROVIDER_CONTEXT, blokkliProviderEntityContext)
provide(INJECT_ENTITY_CONTEXT, entityContext.value)
provide(INJECT_PROVIDER_TYPE, props.providerType)

onMounted(() => {
  shouldRender.value = true
})
</script>
