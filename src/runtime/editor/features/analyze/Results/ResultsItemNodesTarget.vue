<template>
  <div
    class="bk-analyze-results-item-nodes-target relative flex items-center gap-5 pr-5"
    :class="{
      'bg-accent-700': isFocused,
    }"
    data-test="analyze-target"
  >
    <button
      ref="elButton"
      class="flex-1 min-w-0 text-mono-600 flex items-center gap-5 hover:underline underline-offset-[3px] py-[7px] px-10 hover:text-accent-700 scroll-mt-50"
      :class="{
        'text-accent-50!': isFocused,
      }"
      data-test="analyze-target-button"
      @click.prevent="onClick"
    >
      <div v-if="node.score != null && node.scoreLabel">
        <Pill :text="readability.formatScore(node.score)" />
      </div>
      <span class="truncate w-full inline-block font-mono">{{
        getLabel()
      }}</span>
    </button>
    <a
      v-if="node.link"
      :href="node.link"
      target="_blank"
      class="shrink-0 size-25 flex items-center justify-center rounded group/tooltip relative"
      :class="
        isFocused
          ? 'text-accent-200 hover:text-accent-700 hover:bg-white'
          : 'text-mono-500 hover:bg-accent-700 hover:text-accent-50'
      "
      data-test="analyze-target-link"
    >
      <Icon name="bk_mdi_open_in_new" class="size-15" />
      <Tooltip
        placement="center-before"
        small
        :label="$t('analyzeNodeLink', 'Open')"
      />
    </a>
    <button
      v-if="node.identifier"
      class="shrink-0 size-25 flex items-center justify-center rounded group/tooltip relative"
      :class="
        isFocused
          ? 'text-accent-200 hover:text-accent-700 hover:bg-white'
          : 'text-mono-500 hover:bg-accent-700 hover:text-accent-50'
      "
      data-test="analyze-target-ignore"
      @click.prevent="
        eventBus.emit(node.ignored ? 'analyze:unignore' : 'analyze:ignore', {
          resultId,
          identifier: node.identifier!,
        })
      "
    >
      <Icon
        :name="node.ignored ? 'bk_mdi_visibility' : 'bk_mdi_visibility_off'"
        class="size-15"
      />
      <Tooltip
        placement="center-before"
        small
        :label="
          node.ignored
            ? $t('analyzeUnignore', 'Restore')
            : $t('analyzeIgnore', 'Ignore')
        "
      />
    </button>
  </div>
</template>

<script setup lang="ts">
import {
  computed,
  onMounted,
  useBlokkli,
  useTemplateRef,
  watch,
} from '#imports'
import { renderCycle } from '#blokkli/editor/helpers/vue'
import type {
  AnalyzeNodeMapped,
  AnalyzeNodeTargetMapped,
} from '#blokkli/analyzer/types'
import { Icon, Tooltip, Pill } from '#blokkli/editor/components'
import { notShownFieldBlock } from '#blokkli/helpers/notShown'

const props = defineProps<{
  resultId: string
  node: AnalyzeNodeMapped
  target: AnalyzeNodeTargetMapped
}>()

const { $t, ui, eventBus, dom, blocks, element, readability } = useBlokkli()

const activeIndex = computed(() => {
  const index = ui.activeHighlightId.value.split('_____')[1]
  if (index === undefined) {
    return -1
  }
  const indexNumber = Number.parseInt(index)

  if (Number.isNaN(indexNumber)) {
    return -1
  }

  return indexNumber
})

const elButton = useTemplateRef('elButton')

const isFocused = computed(() => activeIndex.value === props.target.globalIndex)

function getElement(): HTMLElement | null {
  if (props.target.target) {
    if (typeof props.target.target === 'string') {
      return element.query(
        document.documentElement,
        props.target.target,
        'Find analyze result item node target.',
      )
    } else if (props.target.target instanceof HTMLElement) {
      return props.target.target
    } else if (
      typeof props.target.target === 'object' &&
      'uuid' in props.target.target
    ) {
      const item = blocks.getBlock(props.target.target.uuid)
      if (item) {
        return dom.getDragElement(item) ?? null
      }
    }
  }

  return null
}

function getElementLabel(tagName: string): string {
  return `<${tagName.toLowerCase()}>`
}

function getLabel() {
  if (props.target.target) {
    if (typeof props.target.target === 'string') {
      return props.target.target
    } else if (props.target.target instanceof HTMLElement) {
      if (props.target.target instanceof HTMLImageElement) {
        if (props.target.target.alt) {
          return props.target.target.alt.slice(0, 50)
        }
      }
      const textContent = (props.target.target.textContent ?? '').slice(0, 50)
      if (textContent) {
        return textContent
      }

      return getElementLabel(props.target.target.tagName)
    } else if (
      typeof props.target.target === 'object' &&
      'uuid' in props.target.target
    ) {
      return props.target.target.uuid
    }
  }
}

function findClosestUuid(element: HTMLElement): string | undefined {
  const closestBlock = element.closest('[data-bk-uuid]')

  if (closestBlock instanceof HTMLElement) {
    const uuid = closestBlock.dataset.bkUuid
    if (uuid) {
      return uuid
    }
  }
}

async function onClick() {
  if (activeIndex.value === props.target.globalIndex) {
    ui.activeHighlightId.value = ''
    return
  }

  const element = getElement()
  if (!element) {
    return
  }

  // A target in a block that its field doesn't show has no place on the page.
  // Selecting the block shows it.
  const notShown = notShownFieldBlock(element)
  const closestUuid = notShown ?? findClosestUuid(element)

  if (closestUuid) {
    eventBus.emit('select', closestUuid)
  } else {
    eventBus.emit('select:unselect')
  }

  await renderCycle()

  eventBus.emit('scrollIntoView', notShown ? { uuid: notShown } : { element })
  ui.activeHighlightId.value =
    props.resultId + '_____' + props.target.globalIndex
}

function scrollFocusedIntoView() {
  if (elButton.value) {
    elButton.value.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
    })
  }
}

watch(isFocused, (isFocused) => {
  if (isFocused) {
    scrollFocusedIntoView()
  }
})

// Cold-load path: the row mounts already focused (the highlight click set
// `activeHighlightId` BEFORE the target existed). `isFocused` doesn't
// transition, so the watcher never fires — scroll explicitly on mount, when
// `elButton` is guaranteed populated.
onMounted(() => {
  if (isFocused.value) {
    scrollFocusedIntoView()
  }
})
</script>
