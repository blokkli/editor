<template>
  <AgentPanel :is-shown />

  <Teleport :to="ui.mainLayoutElement.value">
    <BlokkliTransition name="slide-up">
      <DialogModal
        v-if="conversation.showTranscript.value"
        id="agent-transcript"
        :title="$t('aiAgentTranscriptTitle', 'Agent Transcript')"
        :width="1200"
        hide-buttons
        mono
        @cancel="conversation.showTranscript.value = false"
      >
        <AgentTranscript
          v-if="conversation.transcriptContent.value"
          :transcript="conversation.transcriptContent.value"
        />
      </DialogModal>
    </BlokkliTransition>
  </Teleport>
</template>

<script lang="ts" setup>
import {
  useBlokkli,
  onBeforeUnmount,
  onMounted,
  watch,
  provide,
  defineAsyncComponent,
} from '#imports'
import { enableMock } from '#blokkli-build/agent-client'
import {
  installAgentTestSeam,
  uninstallAgentTestSeam,
} from '#blokkli/agent/app/helpers/testSeam'
import { DialogModal, BlokkliTransition } from '#blokkli/editor/components'
import socketProvider from '#blokkli/agent/app/providers/socketProvider'
import conversationProvider from '#blokkli/agent/app/providers/conversationProvider'
import imagesProvider from '#blokkli/agent/app/providers/imagesProvider'
import planProvider from '#blokkli/agent/app/providers/planProvider'
import toolsProvider from '#blokkli/agent/app/providers/toolsProvider'
import agentProvider from '#blokkli/agent/app/providers/agentProvider'
import { INJECT_AGENT_APP } from '#blokkli/agent/app/helpers/injections'
import { createPageChangesTracker } from '#blokkli/agent/app/helpers/pageChanges'
import type { AgentApp } from '#blokkli/agent/app/types'
import AgentPanel from './Panel/index.vue'
import type { PendingPromptRequest } from './types'
import type { FullBlokkliAdapter } from '#blokkli/editor/adapter'
import { agentName } from '#blokkli-build/agent-prompts'
import { runAgentPrompt } from '#blokkli/agent/app/helpers/runAgentPrompt'

const AgentTranscript = defineAsyncComponent(
  () => import('./Transcript/index.vue'),
)

const props = defineProps<{
  isShown: boolean
  adapter: FullBlokkliAdapter<any>
  pendingPromptRequest: PendingPromptRequest | null
}>()

const emit = defineEmits<{
  (e: 'consumed'): void
}>()

const blokkli = useBlokkli()
const { ui, $t } = blokkli

const socket = socketProvider(
  async () => (await props.adapter.getAuthToken?.('agent')) ?? null,
)
// What changed on the page between two reports to the server, read from
// the editor's history.
const pageChanges = createPageChangesTracker(() => ({
  mutations: blokkli.state.mutations.value,
  index: blokkli.state.currentMutationIndex.value,
}))
const images = imagesProvider()
const conversation = conversationProvider({
  $t,
  adapter: props.adapter,
  pageChanges,
})
const plan = planProvider({ socket, conversation })
const tools = toolsProvider({
  app: blokkli,
  adapter: props.adapter,
  socket,
  conversation,
  images,
  pageChanges,
})
const agent = agentProvider({
  app: blokkli,
  adapter: props.adapter,
  agentName,
  socket,
  conversation,
  plan,
  tools,
  images,
  pageChanges,
})

const agentApp: AgentApp = {
  socket,
  conversation,
  plan,
  tools,
  images,
  ...agent,
}
provide(INJECT_AGENT_APP, agentApp)

// Run a prompt request queued by the outer feature component's item-dropdown
// callback (see `features/agent/index.vue`). The request is consumed (cleared
// in the parent) before the async `preExecute`/`sendPrompt` so it can't re-run.
function consumePromptRequest(request: PendingPromptRequest) {
  emit('consumed')

  return runAgentPrompt({
    app: blokkli,
    agent: agentApp,
    prompt: request.prompt,
    selectedBlocks: request.selectedBlocks,
  })
}

// The request is commonly queued *before* this lazy container mounts (the user
// clicks a dropdown action which opens the sidebar for the first time), so
// drain any pending value on mount.
onMounted(() => {
  if (enableMock) {
    installAgentTestSeam(agent, conversation)
  }
  if (props.pendingPromptRequest) {
    consumePromptRequest(props.pendingPromptRequest)
  }
})

// Handle a request queued while the sidebar is already open. The initial value
// is owned by `onMounted` above, so this does not fire for it (no double-send).
watch(
  () => props.pendingPromptRequest,
  (request) => {
    if (request) consumePromptRequest(request)
  },
)

onBeforeUnmount(() => {
  if (enableMock) {
    uninstallAgentTestSeam()
  }
  agent.disconnect()
  images.dispose()
})
</script>

<script lang="ts">
export default {
  name: 'AgentContainer',
}
</script>
