import { watch } from '#imports'
import type { ConversationProvider } from '../providers/conversationProvider'
import type { AgentOrchestrator } from '../providers/agentProvider'
import type {
  FieldStreamRecord,
  RoutingResponse,
  Transcript,
} from '../../shared/types'

/**
 * Dedicated window global where E2E tests reach into the running agent to
 * fetch a transcript without going through the dropdown UI. Mirrors the
 * `__BLOKKLI_AGENT_MOCK_SCRIPT__` pattern: installed by the agent Container
 * only when `enableMock` is true at build time, so it's entirely absent from
 * production bundles.
 */
const GLOBAL_KEY = '__BLOKKLI_AGENT_TEST_GET_TRANSCRIPT__' as const

/**
 * A second one: what the routing would load for a message that began a
 * conversation now, with paragraphs of the given types selected, without
 * sending it (`agent.route`). The sandbox's model test asks it about each of
 * its cases. Null until the agent has the page's context.
 */
const ROUTE_KEY = '__BLOKKLI_AGENT_TEST_ROUTE__' as const

/**
 * A third one: the records of the conversation's field edit streams, which
 * are requests of their own and so no part of the transcript.
 */
const STREAMS_KEY = '__BLOKKLI_AGENT_TEST_GET_STREAMS__' as const

declare global {
  interface Window {
    [GLOBAL_KEY]?: () => Promise<Transcript>
    [STREAMS_KEY]?: () => FieldStreamRecord[]
    [ROUTE_KEY]?: (
      prompt: string,
      selectedBundles?: string[],
    ) => Promise<RoutingResponse | null>
  }
}

/**
 * Round-trip a `get_transcript` request and resolve when the next transcript
 * payload lands. Clears the current transcript first so the watcher only fires
 * for the fresh response (Vue's `watch` doesn't fire on already-set values).
 */
export function installAgentTestSeam(
  agent: AgentOrchestrator,
  conversation: ConversationProvider,
): void {
  window[GLOBAL_KEY] = () => {
    conversation.transcriptContent.value = null
    return new Promise<Transcript>((resolve) => {
      const stop = watch(conversation.transcriptContent, (value) => {
        if (value) {
          stop()
          // The test asked for the data, not for the dialog that shows it:
          // open, it would take the clicks of what the test does next.
          conversation.showTranscript.value = false
          resolve(value)
        }
      })
      agent.getTranscript()
    })
  }
  window[STREAMS_KEY] = () => conversation.streams()
  window[ROUTE_KEY] = (prompt, selectedBundles) =>
    agent.route(prompt, selectedBundles)
}

export function uninstallAgentTestSeam(): void {
  // Spelled out rather than `delete window[GLOBAL_KEY]`: a computed key trips
  // oxlint's `no-dynamic-delete`, even though the const is a literal type.
  delete window.__BLOKKLI_AGENT_TEST_GET_TRANSCRIPT__
  delete window.__BLOKKLI_AGENT_TEST_ROUTE__
  delete window.__BLOKKLI_AGENT_TEST_GET_STREAMS__
}
