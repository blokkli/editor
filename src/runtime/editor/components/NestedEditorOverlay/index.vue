<template>
  <Teleport :to="ui.mainLayoutElement.value">
    <Transition name="bk-library-edit-header">
      <div
        v-show="isLoaded"
        class="bk bk-nested-editor-overlay bg-scheme-light text-scheme-dark fixed top-0 left-0 size-full pointer-events-auto z-nested-editor-overlay-bg"
        :class="'bk-scheme-' + theme"
      >
        <Icon
          :name="icon"
          class="size-120 -rotate-12 absolute -left-15 -top-30 text-scheme-normal opacity-10"
        />
        <header class="flex items-center h-40 3xl:h-50 relative pl-10">
          <h2 class="text-lg 3xl:text-xl leading-none font-bold">
            <span>{{ title }}</span>
          </h2>
          <button
            :data-test="'nested-editor-overlay-close-' + id"
            class="h-40 3xl:h-50 flex items-center px-10 gap-10 font-semibold leading-none ml-auto hover:bg-scheme-light-hover text-sm 3xl:text-base disabled:opacity-50 disabled:cursor-not-allowed"
            :disabled="isClosing"
            @click.prevent="closeOverlay"
          >
            <Icon name="bk_mdi_arrow_left_alt" class="size-[1.25em]" />
            <span>{{ backLabel }}</span>
          </button>
        </header>
      </div>
    </Transition>
    <Transition
      :css="false"
      @before-enter="onBeforeEnter"
      @enter="onEnter"
      @after-enter="onAfter"
      @enter-cancelled="onAfter"
      @before-leave="onBeforeLeave"
      @leave="onLeave"
      @after-leave="onAfterLeave"
      @leave-cancelled="onAfterLeave"
    >
      <PopupHost
        v-show="isLoaded"
        class="bk bk-library-edit-overlay fixed top-40 3xl:top-50 left-0 w-screen bottom-0 flex flex-col pointer-events-auto z-nested-editor-overlay-iframe"
        :class="'bk-is-' + theme"
        :data-test="'nested-editor-overlay-' + id"
      >
        <div class="relative top-0 left-0 bg-white overflow-hidden size-full">
          <slot>
            <div class="flex flex-col h-full">
              <NotEditStateInfo />
              <iframe
                v-if="url"
                ref="iframe"
                :src="url"
                class="block size-full"
                @load="onLoad"
              />
            </div>
          </slot>
        </div>
      </PopupHost>
    </Transition>
  </Teleport>
</template>

<script lang="ts" setup>
import {
  computed,
  onBeforeUnmount,
  onMounted,
  onUnmounted,
  ref,
  useBlokkli,
  useTemplateRef,
} from '#imports'
import { Icon, NotEditStateInfo, PopupHost } from '#blokkli/editor/components'
import { onBroadcastEvent } from '#blokkli/editor/composables'
import { getUrlOrigin } from '#blokkli/editor/helpers/url'
import { isMessageFrom } from '#blokkli/editor/helpers/message'
import type { BlokkliIcon } from '#blokkli-build/icons'
import type { ThemeColorName } from '../../../../global/types/theme'

export type NestedEditorOverlayProps = {
  id: string
  url?: string
  uuid: string
  title: string
  theme: ThemeColorName
  icon: BlokkliIcon
  blockUuid?: string
  element?: HTMLElement | null
  autoSave?: boolean

  /**
   * Runs when the user closes the overlay, before it hides: it stays open
   * when this resolves to `false`, e.g. because what it saves was refused.
   */
  beforeClose?: () => Promise<boolean>
}

const props = defineProps<NestedEditorOverlayProps>()

const { $t, ui, dom, blocks, state } = useBlokkli()
const DURATION = 600
const emit = defineEmits(['submit', 'close'])

function getOriginatingElement(): HTMLElement | null {
  if (props.element) {
    return props.element
  }
  if (props.blockUuid) {
    const block = blocks.getBlock(props.blockUuid)
    if (block) {
      return dom.getDragElement(block) ?? null
    }
  }

  return null
}

const backLabel = computed(() => {
  const entityLabel = state.entity.value.label
  if (!entityLabel) {
    return $t('libraryItemEditOverlayBack', 'Back to page')
  }

  const entityLabelShort =
    entityLabel.length > 40 ? entityLabel.substring(0, 37) + '...' : entityLabel
  if (props.autoSave) {
    return $t(
      'libraryItemEditOverlayBackWithPage',
      'Save and go back to "@label"',
    ).replace('@label', entityLabelShort)
  }
  return $t(
    'libraryItemEditOverlayBackWithPageNoSave',
    'Go back to "@label"',
  ).replace('@label', entityLabelShort)
})

const FADE_DURATION = 150
const EASING = 'cubic-bezier(0.56, 0.04, 0.25, 1)'

let pendingTimeouts: number[] = []
let raf: number | null = null

function cancelPendingTimeouts() {
  pendingTimeouts.forEach((id) => window.clearTimeout(id))
  pendingTimeouts = []
}

function withTimeout(callback: () => void, duration: number) {
  const id = window.setTimeout(callback, duration)
  pendingTimeouts.push(id)
}

// Called before the element is inserted/shown.
// Use this to set initial styles before any paint.
function onBeforeEnter(el: Element) {
  cancelPendingTimeouts()
  if (el instanceof HTMLElement) {
    // Set transition to none so styles apply instantly
    el.style.transition = 'none'
    el.style.opacity = '0'
  }
}

// called one frame after the element is inserted.
// use this to start the entering animation.
function onEnter(el: Element, done: () => void) {
  isLoading.value = false
  if (raf) {
    window.cancelAnimationFrame(raf)
  }

  if (!(el instanceof HTMLElement)) {
    done()
    return
  }

  const originating = getOriginatingElement()
  if (!originating) {
    done()
    return
  }

  const originatingRect = originating.getBoundingClientRect()
  const overlayRect = el.getBoundingClientRect()

  // Use uniform scale that covers the originating rect (no distortion).
  const scaleX = originatingRect.width / overlayRect.width
  const scaleY = originatingRect.height / overlayRect.height
  const scale = Math.max(scaleX, scaleY)

  // Position the scaled overlay so its center aligns with the originating
  // element's center, then clip to the originating rect.
  const scaledW = overlayRect.width * scale
  const scaledH = overlayRect.height * scale
  const centerX = originatingRect.x + originatingRect.width / 2
  const centerY = originatingRect.y + originatingRect.height / 2
  const offsetX = centerX - scaledW / 2 - overlayRect.x
  const offsetY = centerY - scaledH / 2 - overlayRect.y

  // Clip-path inset values in local (pre-transform) coordinates.
  const clipY = (overlayRect.height - originatingRect.height / scale) / 2
  const clipX = (overlayRect.width - originatingRect.width / scale) / 2

  // Set initial state with no transition
  el.style.transition = 'none'
  el.style.opacity = '0'
  el.style.transformOrigin = '0px 0px'
  el.style.transform = `translate(${offsetX}px, ${offsetY}px) scale(${scale})`
  el.style.clipPath = `inset(${clipY}px ${clipX}px ${clipY}px ${clipX}px round 4px)`

  // Force reflow to ensure initial state is painted
  el.getBoundingClientRect()

  // Start animation in next frame
  raf = requestAnimationFrame(() => {
    // First: fade in
    el.style.transition = `opacity ${FADE_DURATION}ms ease-out`
    el.style.opacity = '1'

    // After fade completes, animate transform and clip-path together
    withTimeout(() => {
      el.style.transition = `transform ${DURATION}ms ${EASING}, clip-path ${DURATION}ms ${EASING}`
      el.style.transform = 'translate(0px, 0px) scale(1)'
      el.style.clipPath = 'inset(0px 0px 0px 0px round 0px)'

      withTimeout(() => {
        pendingTimeouts = []
        done()
      }, DURATION)
    }, FADE_DURATION)
  })
}

// called when the enter transition has finished.
function onAfter(el: Element) {
  if (el instanceof HTMLElement) {
    el.style.transform = ''
    el.style.transition = ''
    el.style.opacity = ''
    el.style.transformOrigin = ''
    el.style.clipPath = ''
  }
  pendingTimeouts = []
}

function onBeforeLeave(el: Element) {
  cancelPendingTimeouts()
  if (el instanceof HTMLElement) {
    // Start from visible state with explicit clip-path so it can interpolate.
    el.style.transform = 'none'
    el.style.opacity = '1'
    el.style.clipPath = 'inset(0px 0px 0px 0px round 0px)'
  }
}

// called when the leave transition starts.
// use this to start the leaving animation.
function onLeave(el: Element, done: () => void) {
  if (raf) {
    window.cancelAnimationFrame(raf)
  }

  if (!(el instanceof HTMLElement)) {
    done()
    return
  }

  const originating = getOriginatingElement()
  if (!originating) {
    done()
    return
  }

  const originatingRect = originating.getBoundingClientRect()
  const overlayRect = el.getBoundingClientRect()

  // Same cover-scale + clip-path approach as the enter animation.
  const scaleX = originatingRect.width / overlayRect.width
  const scaleY = originatingRect.height / overlayRect.height
  const scale = Math.max(scaleX, scaleY)

  const scaledW = overlayRect.width * scale
  const scaledH = overlayRect.height * scale
  const centerX = originatingRect.x + originatingRect.width / 2
  const centerY = originatingRect.y + originatingRect.height / 2
  const offsetX = centerX - scaledW / 2 - overlayRect.x
  const offsetY = centerY - scaledH / 2 - overlayRect.y

  // Clip-path inset values in local (pre-transform) coordinates.
  const clipY = (overlayRect.height - originatingRect.height / scale) / 2
  const clipX = (overlayRect.width - originatingRect.width / scale) / 2

  // Animate transform and clip-path together
  el.style.transition = `transform ${DURATION}ms ${EASING}, clip-path ${DURATION}ms ${EASING}`
  el.style.transformOrigin = '0px 0px'
  el.style.transform = `translate(${offsetX}px, ${offsetY}px) scale(${scale})`
  el.style.clipPath = `inset(${clipY}px ${clipX}px ${clipY}px ${clipX}px round 4px)`

  // After transform completes, fade out
  withTimeout(() => {
    el.style.transition = `opacity ${FADE_DURATION}ms ease-out`
    el.style.opacity = '0'

    withTimeout(() => {
      pendingTimeouts = []
      done()
    }, FADE_DURATION)
  }, DURATION)
}

function onAfterLeave(el: Element) {
  onAfter(el)
  pendingTimeouts = []
  if (raf) {
    window.cancelAnimationFrame(raf)
    raf = null
  }
  if (hasPublished.value) {
    emit('submit')
  } else {
    emit('close')
  }
}

const iframe = useTemplateRef('iframe')
const isLoaded = ref(false)
const isLoading = ref(true)
const hasPublished = ref(false)
const isClosing = ref(false)

function onPublished({ uuid }: { uuid: string }) {
  if (props.uuid === uuid) {
    hasPublished.value = true
    isLoaded.value = false
  }
}

function onLoad() {
  if (!iframe.value) {
    return
  }

  iframe.value.focus()

  iframe.value.contentWindow?.focus()
}

async function closeOverlay() {
  if (isClosing.value) {
    return
  }
  if (props.beforeClose) {
    isClosing.value = true
    const canClose = await props.beforeClose().finally(() => {
      isClosing.value = false
    })
    if (!canClose) {
      return
    }
  }
  hasPublished.value = false
  isLoaded.value = false
}

function onClosed({ uuid }: { uuid: string }) {
  if (props.uuid === uuid) {
    closeOverlay()
  }
}

function onEditorLoaded({ uuid }: { uuid: string }) {
  if (props.uuid === uuid) {
    isLoaded.value = true
  }
}

onMounted(() => {
  isLoaded.value = true
  ui.setNestedEditor(props.uuid)
  if (!props.url) {
    isLoaded.value = true
  }
})

onBeforeUnmount(() => {
  ui.setNestedEditor(null)
})

// Only the frame's messages are accepted. Content in the slot has no frame,
// so nothing is.
const origin = computed(() => (props.url ? getUrlOrigin(props.url) : null))

function onMessage(e: MessageEvent): void {
  if (!isMessageFrom(e, iframe.value?.contentWindow, origin.value)) {
    return
  }
  if (!e.data || typeof e.data !== 'object') {
    return
  }
  if (e.data.event !== 'BLOKKLI') {
    return
  }

  const { action } = e.data

  if (action === 'SAVE') {
    emit('submit')
  } else if (action === 'CANCEL') {
    emit('close')
  }
}

onMounted(() => {
  window.addEventListener('message', onMessage)
})

onUnmounted(() => {
  window.removeEventListener('message', onMessage)
})

onBroadcastEvent('published', onPublished)
onBroadcastEvent('closeEditor', onClosed)
onBroadcastEvent('editorLoaded', onEditorLoaded)
</script>

<style lang="postcss">
.bk-use-animations {
  .bk-library-edit-header-enter-active,
  .bk-library-edit-header-leave-active {
    @apply transition duration-700 ease-swing;

    > header {
      @apply transition duration-700 ease-swing;
    }
  }
  .bk-library-edit-header-enter-from,
  .bk-library-edit-header-leave-to {
    @apply opacity-0;

    > header {
      @apply -translate-y-full;
    }
  }
}
</style>
