<template>
  <DropHandler
    v-if="hasBeenReady"
    class="bk flex flex-col h-full min-h-[200px] select-text relative bk-agent-panel"
    :takes-images="agent.images.isAvailable"
    @mousedown.capture.stop
    @pointerdown.capture.stop
    @pointerup.capture.stop
    @mouseup.capture.stop
    @contextmenu.capture.stop
    @drop="onFileDrop"
    @drop-images="onImageDrop"
  >
    <div
      ref="scrollContainer"
      class="bk-agent-panel-inner bk-scrollbar-light flex-1 overflow-y-scroll flex flex-col"
      :class="{ 'bk-is-pending-approval': isPlanPendingApproval }"
      @scroll="onScroll"
    >
      <div ref="conversationContainer" class="p-10 flex-1 relative">
        <Welcome
          v-if="showWelcome"
          :agent-name
          :disabled="isStartingPrompt"
          @prompt="onWelcomePrompt"
          @prompt-definition="onWelcomePromptDefinition"
        />
        <Conversation
          v-if="conversation.length || activeItem || isThinking"
          :history="conversation"
          :active-item="activeItem"
          :is-thinking="isThinking"
          :thinking-label
          :tool-details
          @retry="agent.retry"
        />
        <component
          :is="pendingToolComponent"
          v-if="pendingToolComponent && pendingToolCall"
          :context="toolContext"
          :params="pendingToolCall.params"
          @done="agent.tools.onComponentDone"
        />
        <PendingMutation
          v-else-if="pendingMutation && !autoApprove"
          :action="pendingMutation.action"
          @approve="agent.tools.approve"
          @reject="agent.tools.reject"
          @always-approve="onAlwaysApprove"
        />
        <TransitionHeight opacity :duration="300">
          <Feedback
            v-if="
              supportsFeedback &&
              !isProcessing &&
              !pendingMutation &&
              !pendingToolCall &&
              conversation.length > 0 &&
              conversation[conversation.length - 1]?.type === 'assistant' &&
              !feedbackItemIds.has(conversation[conversation.length - 1]!.id)
            "
            @submit="onSubmitFeedback"
            @done="onFeedbackDone"
          />
        </TransitionHeight>
      </div>

      <SidebarFloater>
        <AgentInput
          ref="inputEl"
          v-model="draft"
          v-model:attachments="draftAttachments"
          :is-processing="isProcessing"
          :is-ready
          :is-attaching
          :takes-images="agent.images.isAvailable"
          :has-pending-approval="!!(pendingMutation || pendingToolCall)"
          :has-conversation="conversation.length > 0"
          :usage-turns
          :has-active-plan="!!plan"
          :plan-awaits-answer
          @submit="onSubmit"
          @attach-images="agent.attachImages"
          @cancel="agent.cancel"
          @new-conversation="onNewConversation"
          @show-transcript="agent.getTranscript"
          @show-conversations="onShowConversations"
        >
          <TransitionHeight opacity :duration="300">
            <div
              v-if="isConnecting"
              data-test="agent-reconnecting"
              class="border-b border-b-mono-300 border-dashed flex items-center gap-8 text-sm bg-red-light font-medium text-red-normal p-10"
            >
              <Icon name="loader" class="size-18" />
              <span>{{
                $t('aiAgentDisconnected', 'Connection lost. Reconnecting', {
                  more: true,
                })
              }}</span>
            </div>
          </TransitionHeight>
          <TransitionHeight :duration="600" opacity>
            <Plan
              v-if="plan"
              :plan
              :pending-approval="isPlanPendingApproval"
              :can-answer="planAwaitsAnswer && isReady"
              @approve="agent.plan.approve"
              @reject="agent.plan.reject"
            />
          </TransitionHeight>
        </AgentInput>
      </SidebarFloater>
    </div>
    <BlokkliTransition name="panel-sheet">
      <PanelSheet
        v-if="showConversationList"
        :title="$t('aiAgentPastConversations', 'Past conversations')"
        @close="onHideConversations"
      >
        <ConversationList
          :conversations="conversationList"
          @switch="agent.switchConversation"
          @delete="agent.deleteConversation"
          @close="onHideConversations"
        />
      </PanelSheet>
    </BlokkliTransition>
  </DropHandler>
  <div v-else-if="connectionError" class="bk p-10">
    <ConversationError v-bind="connectionError" @retry="connect" />
  </div>
  <div v-else class="flex items-center justify-center gap-8 p-20 text-mono-500">
    <Icon name="loader" />
    <span>{{ $t('aiAgentConnecting', 'Connecting', { more: true }) }}</span>
  </div>
</template>

<script lang="ts" setup>
import {
  ref,
  computed,
  useTemplateRef,
  nextTick,
  watch,
  onBeforeUnmount,
  useBlokkli,
} from '#imports'
import {
  Icon,
  TransitionHeight,
  BlokkliTransition,
} from '#blokkli/editor/components'
import Conversation from '#blokkli/agent/app/components/Conversation/index.vue'
import ConversationError from '#blokkli/agent/app/components/Conversation/Item/Error/index.vue'
import PendingMutation from './PendingMutation/index.vue'
import Welcome from './Welcome/index.vue'
import AgentInput from './Input/index.vue'
import ConversationList from './ConversationList/index.vue'
import Feedback from './Feedback/index.vue'
import type { AgentConversationFeedbackRating } from '../types'
import type {
  AgentPromptDefinition,
  Attachment,
} from '#blokkli/agent/app/types'
import Plan from './Plan/index.vue'
import DropHandler from './DropHandler/index.vue'
import { mcpTools } from '#blokkli-build/agent-client'
import { agentName } from '#blokkli-build/agent-prompts'
import PanelSheet from '#blokkli/editor/components/Panel/Sheet/index.vue'
import SidebarFloater from '#blokkli/editor/components/SidebarFloater/index.vue'
import { useAgent } from '#blokkli/agent/app/composables/useAgent'
import { promptWithAttachments } from '#blokkli/agent/app/helpers/attachments'
import { snapshotSelectedBlocks } from '#blokkli/agent/app/helpers/snapshotSelectedBlocks'
import { runAgentPrompt } from '#blokkli/agent/app/helpers/runAgentPrompt'

const props = defineProps<{
  isShown: boolean
}>()

const app = useBlokkli()
const { $t } = app

const agent = useAgent()
const {
  isThinking,
  thinkingLabel,
  isProcessing,
  isReady,
  hasBeenReady,
  draft,
  draftAttachments,
  isAttaching,
} = agent
const { isConnecting } = agent.socket
const {
  items: conversation,
  activeItem,
  conversationList,
  showConversationList,
  usageTurns,
  feedbackItemIds,
  toolDetails,
} = agent.conversation
const { pendingToolCall, pendingMutation, autoApprove } = agent.tools
const { plan } = agent.plan

const supportsFeedback = computed(
  () => !!app.adapter.agentConversations?.submitFeedback,
)

// Why the agent was never ready: the conversation, which has the errors
// afterwards, isn't shown before.
const connectionError = computed(() =>
  hasBeenReady.value
    ? undefined
    : conversation.value.findLast((item) => item.type === 'error'),
)

function connect() {
  if (connectionError.value) agent.conversation.clearAll()
  agent.connect()
}

// Connect when sidebar first becomes visible (provider guards against duplicate calls)
watch(
  () => props.isShown,
  (isShown) => {
    if (isShown) {
      connect()
    }
  },
  { immediate: true },
)

// Recomputed when the page context changes.
const toolContext = computed(() => agent.tools.createToolContext())

const pendingToolComponent = computed(() => {
  if (!pendingToolCall.value) return null
  const tool = mcpTools.find((t) => t.name === pendingToolCall.value!.toolName)
  return tool?.component || null
})

const inputEl = useTemplateRef('inputEl')
const scrollContainer = useTemplateRef('scrollContainer')

// Track if user is at the bottom of the scroll container
const isAtBottom = ref(true)
const SCROLL_THRESHOLD = 50 // pixels from bottom to consider "at bottom"

function onScroll() {
  if (!scrollContainer.value) return
  const { scrollTop, scrollHeight, clientHeight } = scrollContainer.value
  isAtBottom.value = scrollHeight - scrollTop - clientHeight < SCROLL_THRESHOLD
}

function scrollToBottom() {
  if (!scrollContainer.value) return
  scrollContainer.value.scrollTop = scrollContainer.value.scrollHeight
}

// Auto-scroll using ResizeObserver on the conversation container.
// Any content change (new messages, streaming text, thinking indicator, tool
// results) causes the container to grow, which the observer catches.
const conversationContainer = useTemplateRef('conversationContainer')
let resizeObserver: ResizeObserver | null = null

watch(
  conversationContainer,
  (el, _oldEl, onCleanup) => {
    if (!el) return
    resizeObserver = new ResizeObserver(() => {
      if (isAtBottom.value) {
        scrollToBottom()
      }
    })
    resizeObserver.observe(el)
    onCleanup(() => {
      resizeObserver?.disconnect()
      resizeObserver = null
    })
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  resizeObserver = null
})

// Focus textarea when processing completes
watch(isProcessing, (isProcessing, wasProcessing) => {
  if (wasProcessing && !isProcessing) {
    nextTick(() => inputEl.value?.focus())
  }
})

const isPlanPendingApproval = computed(() => {
  return (
    plan.value !== null && plan.value.steps.every((s) => s.status === 'pending')
  )
})

/**
 * The agent waits for the user's answer to a plan. Not while the connection
 * is lost: the plan then stays in view until the conversation is restored,
 * and nothing waits for an answer.
 */
const planAwaitsAnswer = computed(
  () => isPlanPendingApproval.value && isProcessing.value,
)

const showWelcome = computed(() => {
  return !conversation.value.length && !activeItem.value && !isThinking.value
})

function onAlwaysApprove() {
  agent.tools.setAutoApprove(true)
}

function scrollToBottomOnSend() {
  isAtBottom.value = true
  nextTick(scrollToBottom)
}

function onWelcomePrompt(prompt: string) {
  agent.sendPrompt({ prompt, selectedBlocks: snapshotSelectedBlocks(app) })
  scrollToBottomOnSend()
}

// A pre-defined prompt may run an async `preExecute` before anything appears in
// the conversation, during which the welcome screen (and its buttons) are still
// visible. Guard against starting a second prompt in that window.
const isStartingPrompt = ref(false)

async function onWelcomePromptDefinition(prompt: AgentPromptDefinition) {
  if (isStartingPrompt.value) return
  isStartingPrompt.value = true
  scrollToBottomOnSend()
  try {
    await runAgentPrompt({
      app,
      agent,
      prompt,
      selectedBlocks: snapshotSelectedBlocks(app),
    })
  } finally {
    isStartingPrompt.value = false
  }
}

function onSubmit(submitAttachments: Attachment[]) {
  const text = draft.value.trim()
  // Not while the agent can't take it: the text stays in the input.
  if (
    (!text && !submitAttachments.length) ||
    isProcessing.value ||
    !isReady.value
  )
    return

  const prompt = promptWithAttachments(text, submitAttachments)
  if (!agent.checkLength(prompt)) return

  const selectedBlocks = snapshotSelectedBlocks(app)

  if (!submitAttachments.length) {
    agent.sendPrompt({ prompt: draft.value, selectedBlocks })
  } else {
    agent.sendPrompt({
      prompt,
      displayPrompt: text,
      attachments: submitAttachments,
      selectedBlocks,
    })
  }

  draft.value = ''
  draftAttachments.value = []
  scrollToBottomOnSend()
}

function onFileDrop(dropped: Attachment[]) {
  draftAttachments.value.push(...dropped)
  nextTick(() => inputEl.value?.focus())
}

function onImageDrop(files: File[]) {
  agent.attachImages(files)
  nextTick(() => inputEl.value?.focus())
}

function onNewConversation() {
  agent.newConversation()
}

async function onSubmitFeedback(
  rating: AgentConversationFeedbackRating,
  comment?: string,
) {
  if (!app.adapter.agentConversations?.submitFeedback) return
  const conversationId = agent.conversation.activeConversationId.value
  if (!conversationId) return
  const lastItem = conversation.value[conversation.value.length - 1]
  if (!lastItem) return

  try {
    await app.adapter.agentConversations.submitFeedback({
      conversationId,
      rating,
      lastItemId: lastItem.id,
      comment,
    })
  } catch (e) {
    console.warn('[blokkli agent] Failed to submit feedback:', e)
  }
}

function onFeedbackDone() {
  const lastItem = conversation.value[conversation.value.length - 1]
  if (lastItem) {
    agent.conversation.feedbackItemIds.value.add(lastItem.id)
  }
}

async function onShowConversations() {
  await agent.refreshConversationList()
  agent.conversation.showConversationList.value = true
}

function onHideConversations() {
  agent.conversation.showConversationList.value = false
}
</script>
