<template>
  <button
    type="button"
    class="bk-button bk-scheme-mono bk-is-small"
    :disabled="isOpen"
    @click.prevent="open"
  >
    Approval panel (mockup)
  </button>

  <!-- In the right sidebar's place in the layout's grid, on top of it: the
       sidebar stays mounted below. -->
  <Teleport
    v-if="isOpen && ui.mainLayoutElement.value"
    :to="ui.mainLayoutElement.value"
  >
    <div
      class="bk [grid-area:viewport] md:[grid-area:sidebar-right] justify-self-end w-sidebar-right relative z-sidebar pointer-events-auto min-h-0 overflow-hidden flex flex-col bg-white border-l border-l-mono-400"
    >
      <div
        class="shrink-0 h-40 pl-15 flex items-center bg-mono-900 text-white text-sm font-semibold select-none"
      >
        <span>Review changes</span>
        <button
          type="button"
          class="ml-auto h-full px-10 flex items-center gap-5 hover:bg-mono-800"
          @click.prevent="close"
        >
          <span>Cancel</span>
          <Icon name="bk_mdi_close" class="size-20" />
        </button>
      </div>

      <p
        class="shrink-0 px-15 py-10 text-sm text-mono-700 bg-mono-100 border-b border-b-mono-300"
      >
        Accept or reject each change. A click on one shows it on the page.
      </p>

      <ul class="flex-1 min-h-0 overflow-y-auto bk-scrollbar-light">
        <ApprovalPanelRow
          v-for="row in rows"
          :key="row.change.id"
          v-bind="row.change"
          v-model:accepted="row.accepted"
          v-model:reason="row.reason"
          :current="current === row.change.id"
          @activate="current = row.change.id"
        />
      </ul>

      <div class="shrink-0 p-15 bg-mono-100 border-t border-t-mono-300">
        <button
          type="button"
          class="bk-button bk-scheme-lime bk-is-fullwidth"
          @click.prevent="close"
        >
          Apply {{ acceptedCount }} of {{ rows.length }}
        </button>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useBlokkli } from '#imports'
import { Icon } from '#blokkli/editor/components'
import ApprovalPanelRow from './Row/index.vue'
import { MOCK_CHANGES, type MockChange } from './mock'

type Row = {
  change: MockChange
  accepted: boolean
  reason: string
}

/**
 * A mockup of the approval of text changes as a panel in the right sidebar's
 * place, with a list of all changes: to settle its look. It changes nothing on
 * the page (plans/features/agent-approval-unseen-text.md).
 */
const { ui } = useBlokkli()

const isOpen = ref(false)
const current = ref('')
const rows = ref<Row[]>([])

const acceptedCount = computed<number>(
  () => rows.value.filter((row) => row.accepted).length,
)

function open() {
  rows.value = MOCK_CHANGES.map((change) => ({
    change,
    accepted: !change.rejectedFor,
    reason: change.rejectedFor ?? '',
  }))
  current.value = MOCK_CHANGES[0]?.id ?? ''
  isOpen.value = true
  // As the real approval does: the rest of the editor is dimmed and takes no
  // input.
  ui.setIsApproving(true)
}

function close() {
  isOpen.value = false
  ui.setIsApproving(false)
}

onBeforeUnmount(() => {
  if (isOpen.value) {
    ui.setIsApproving(false)
  }
})
</script>
