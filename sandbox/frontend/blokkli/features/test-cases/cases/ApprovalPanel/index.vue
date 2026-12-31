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
       sidebar stays mounted below. The boundary keeps the wheel from the page,
       as a sidebar does. -->
  <Teleport
    v-if="isOpen && ui.mainLayoutElement.value"
    :to="ui.mainLayoutElement.value"
  >
    <ScrollBoundary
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
        class="shrink-0 px-15 py-10 text-sm text-mono-700 border-b border-b-mono-300"
      >
        Accept or reject each change. A click on one shows it on the page.
      </p>

      <ul class="flex-1 min-h-0 overflow-y-auto bk-scrollbar-light">
        <ApprovalPanelGroup
          v-for="state in groups"
          :key="state.group.id"
          v-bind="state.group"
          v-model:accepted="state.accepted"
          v-model:reason="state.reason"
          :current
          @activate="current = $event"
        />
      </ul>

      <div class="shrink-0 p-15 bg-mono-100 border-t border-t-mono-300">
        <button
          type="button"
          class="bk-button bk-scheme-lime bk-is-fullwidth"
          @click.prevent="close"
        >
          Apply {{ acceptedCount }} of {{ total }}
        </button>
      </div>
    </ScrollBoundary>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useBlokkli } from '#imports'
import { Icon, ScrollBoundary } from '#blokkli/editor/components'
import ApprovalPanelGroup from './Group/index.vue'
import { MOCK_GROUPS, type MockGroup } from './mock'

type GroupState = {
  group: MockGroup
  /** Per change, in the order of the group's changes. */
  accepted: boolean[]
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
const groups = ref<GroupState[]>([])

const total = computed<number>(() =>
  groups.value.reduce((sum, state) => sum + state.accepted.length, 0),
)

const acceptedCount = computed<number>(() =>
  groups.value.reduce(
    (sum, state) => sum + state.accepted.filter(Boolean).length,
    0,
  ),
)

function open() {
  groups.value = MOCK_GROUPS.map((group) => ({
    group,
    accepted: group.changes.map((change) => !change.rejected),
    reason: group.reason ?? '',
  }))
  current.value = MOCK_GROUPS[0]?.changes[0]?.id ?? ''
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
