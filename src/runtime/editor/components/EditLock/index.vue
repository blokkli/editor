<template>
  <slot v-if="state === 'held'" />
  <Teleport v-else-if="state === 'taken'" to="body">
    <div
      class="bk fixed top-0 left-0 size-full z-init-overlay overflow-auto bg-mono-100 text-mono-900 font-sans flex flex-col items-center justify-center text-center p-20"
      data-test="edit-lock-notice"
    >
      <Icon name="bk_mdi_select_window" class="size-100 text-mono-400" />
      <h2 class="mt-20 max-w-[600px] text-3xl font-bold text-balance">
        {{ $t('editLockTitle', 'This page is being edited in another tab') }}
      </h2>
      <p class="mt-10 max-w-[600px] text-lg text-mono-600 text-pretty">
        {{
          $t(
            'editLockText',
            "The editor can only be open in one tab at a time. When you edit here, it closes in the other tab, and what is still open there, such as a form, isn't saved.",
          )
        }}
      </p>
      <div class="mt-30 flex flex-wrap justify-center gap-10">
        <button
          class="bk-button bk-scheme-accent"
          data-test="edit-lock-take"
          @click="lock.take"
        >
          {{ $t('editLockTake', 'Edit here') }}
        </button>
        <button
          class="bk-button bk-is-light"
          data-test="edit-lock-close"
          @click="close"
        >
          {{ $t('editLockClose', 'Close editor') }}
        </button>
      </div>
    </div>
  </Teleport>
</template>

<script lang="ts" setup>
import { ref, onMounted, onBeforeUnmount, useRoute } from '#imports'
import { Icon } from '#blokkli/editor/components'
import textProvider from '#blokkli/editor/providers/texts'
import broadcastProvider from '#blokkli/editor/providers/broadcast'
import {
  createEditLock,
  editLockName,
  type EditLockState,
} from '#blokkli/editor/helpers/editLock'
// The notice is shown without the editor, which brings the styles otherwise.
import '#blokkli-build/styles.css'

/**
 * Renders the editor only in the tab that has the page's lock: one editor per
 * page and browser (`helpers/editLock`). A tab without it shows a notice, from
 * which its user takes the lock or leaves.
 */
const props = defineProps<{
  entityType: string
  entityUuid: string
  language: string
}>()

defineSlots<{
  default(): any
}>()

const route = useRoute()
const broadcast = broadcastProvider()

const state = ref<EditLockState>('pending')

const lock = createEditLock(
  editLockName(props.entityType, props.entityUuid),
  (next) => {
    state.value = next
  },
)

/** As the menu's "Close": the page without the editor. */
function close() {
  // A nested editor's frame is closed by the editor around it.
  broadcast.emit('closeEditor', { uuid: props.entityUuid })
  window.location.href = route.path
}

/**
 * The user comes back to a tab that was told that another one has the lock:
 * that one may be closed by now.
 */
function onVisibilityChange() {
  if (state.value === 'taken' && !document.hidden) {
    lock.retry()
  }
}

/**
 * A page that the browser keeps for "back" (its back/forward cache) is
 * frozen, not closed: it gives the lock up, and asks again when it's shown
 * again.
 */
function onPageHide() {
  lock.release()
}

function onPageShow(event: PageTransitionEvent) {
  if (event.persisted && state.value === 'held') {
    lock.retry()
  }
}

onMounted(() => {
  document.addEventListener('visibilitychange', onVisibilityChange)
  window.addEventListener('pagehide', onPageHide)
  window.addEventListener('pageshow', onPageShow)
  lock.request()
})

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisibilityChange)
  window.removeEventListener('pagehide', onPageHide)
  window.removeEventListener('pageshow', onPageShow)
  lock.release()
})

const $t = await textProvider(props.language)
</script>

<script lang="ts">
export default {
  name: 'EditLock',
}
</script>
