<template>
  <div ref="box" data-test="composition-measure-box">
    <CompositionRenderer
      :value
      :texts
      :stand-ins="labels ?? {}"
      @ready="onShown"
    />
  </div>
</template>

<script setup lang="ts">
// What the editor measures a composition in, on the page in its measuring
// mode: the composition as a visitor sees it, each placed paragraph as a
// stand-in, in a box whose width the editor sets for each sample.
import { useTemplateRef } from '#imports'
import { componentLoaders } from '#blokkli-build/composition-components'
import CompositionRenderer from '../../components/CompositionRenderer/index.vue'
import type { CompositionTextValue } from '../../components/CompositionNodes/texts'
import { asStoredComposition } from '../../shared/verify'
import { readCompiled } from '../../shared/convert'
import { nodesInOrder } from '../../shared/format'

const props = defineProps<{
  /** The stored value: the compiled composition and its signature. */
  value: unknown
  /**
   * Its texts in the editor's language, as the renderer takes them: a markup
   * text's HTML sanitized.
   */
  texts?: Array<CompositionTextValue & { key: string }> | null
  /** The label of each placed paragraph that has one (a link's), by key. */
  labels?: Record<string, string> | null
}>()

const emit = defineEmits<{
  (e: 'ready', el: HTMLElement): void
}>()

const box = useTemplateRef('box')

/**
 * The render components the composition uses, loading: each is a chunk of
 * its own, which renders only once loaded, after the composition shows.
 */
function loadComponents(): Promise<unknown> {
  const stored = asStoredComposition(props.value)
  const compiled = stored ? readCompiled(stored.compiled) : null
  if (!compiled || compiled === 'newer') return Promise.resolve()
  const names = new Set(
    nodesInOrder(compiled.tree).flatMap((node) =>
      node.kind === 'component' ? [node.name] : [],
    ),
  )
  return Promise.all([...names].map((name) => componentLoaders[name]?.()))
}

const loaded = loadComponents()

/** The next task: what the loaded components render has rendered by then. */
function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    const channel = new MessageChannel()
    channel.port1.onmessage = () => resolve()
    channel.port2.postMessage(null)
  })
}

// Shown with its CSS, its components and the site's fonts, which decide the
// widths too.
async function onShown() {
  await loaded
  await document.fonts.ready
  await nextTask()
  if (box.value) emit('ready', box.value)
}
</script>
