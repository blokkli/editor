import type { Peer, Message } from 'crossws'
import { defineWebSocketHandler } from 'h3'
import { useRuntimeConfig } from '#imports'
import { clientMessageSchema } from '../shared/types'
import { SessionManager } from './classes/SessionManager'
import { send } from './helpers/socket'
import { enableMock, toolDefinitions } from '#blokkli-build/agent-server'

const sessionManager = new SessionManager(toolDefinitions)

const config = useRuntimeConfig()
const authSecret = config.blokkli?.authSecret || ''
const apiKey = config.blokkli?.agent?.apiKey || ''

export default defineWebSocketHandler({
  open(_peer: Peer) {},

  async message(peer: Peer, message: Message) {
    try {
      const parsed = clientMessageSchema.safeParse(JSON.parse(message.text()))
      if (!parsed.success) {
        send(peer, {
          type: 'error',
          errorType: 'bad_request',
          message: 'Invalid message format',
        })
        return
      }
      const data = parsed.data

      // Handle authentication before any other message.
      if (data.type === 'authenticate') {
        if (
          !authSecret ||
          !sessionManager.authenticate(data.authToken, authSecret)
        ) {
          send(peer, {
            type: 'error',
            errorType: 'unauthorized',
            message: 'Authentication required.',
          })
          peer.close()
          return
        }
        // Cleanup existing session if re-authenticating.
        if (sessionManager.get(peer.id)) {
          sessionManager.cleanup(peer.id)
        }
        sessionManager.create(peer)
        send(peer, { type: 'authenticated' })
        return
      }

      // Reject all other messages if no session exists (not authenticated).
      const session = sessionManager.get(peer.id)
      if (!session) {
        send(peer, {
          type: 'error',
          errorType: 'unauthorized',
          message: 'Authentication required.',
        })
        peer.close()
        return
      }

      // Update activity timestamp for idle timeout.
      sessionManager.touch(peer.id)

      if (data.type === 'ping') {
        return
      }

      // The page and its tools can't change under a response.
      // `new_conversation` is intentionally allowed through: it ends the
      // conversation with what runs of it, which is exactly what the user
      // wants when they hit "new conversation" mid-approval. A restore
      // says itself that the agent is busy.
      if (session.isProcessing && data.type === 'init') {
        send(peer, {
          type: 'error',
          errorType: 'bad_request',
          message: 'Cannot perform this action while the agent is processing.',
        })
        return
      }

      switch (data.type) {
        case 'init':
          if (enableMock && data.mockScript) {
            session.useMockProvider(data.mockScript)
          }
          session.init(data.toolNames, data.pageContext)
          break

        case 'start':
          // Mock-driven sessions don't need a real API key. Require BOTH the
          // build-time `enableMock` flag AND the session having actually
          // installed a mock provider — never trust just one side. In a
          // production build `enableMock` is `false`, so this whole branch is
          // dead code and the apiKey check always fires.
          if (!(enableMock && session.isMocked) && !apiKey) {
            send(peer, {
              type: 'error',
              errorType: 'authentication',
              message: 'API key not configured',
            })
            return
          }
          session.start(peer, {
            prompt: data.prompt,
            images: data.images,
            apiKey,
            authSecret,
            selectedBlocks: data.selectedBlocks,
            pageState: data.pageState,
            autoLoadTools: data.autoLoadTools,
            autoLoadSkills: data.autoLoadSkills,
            userLanguage: data.userLanguage,
            preSeededResults: data.preSeededResults,
            autoExecuteTools: data.autoExecuteTools,
            replaces: data.replaces,
            pageChanges: data.pageChanges,
          })
          break

        case 'tool_result':
          session.resolveToolResult(data.callId, {
            result: data.result,
            error: data.error,
            skipLlmResponse: data.skipLlmResponse,
            pageChanges: data.pageChanges,
          })
          break

        case 'cancel':
          session.cancel(peer)
          break

        case 'get_transcript':
          session.getTranscript(peer)
          break

        case 'new_conversation':
          // Another session: what still runs of the conversation before
          // can't reach this one. The answer tells the editor that every
          // message from here on is the new conversation's.
          sessionManager.replace(peer.id, session.successor())
          send(peer, { type: 'conversation_started' })
          break

        case 'restore_image':
          session.receiveImage(data.image)
          break

        case 'restore_conversation': {
          // The stored conversation gets a session of its own, or the
          // connection keeps the one it has.
          const restored = session.successorFrom(data.state, authSecret)
          if (typeof restored === 'string') {
            send(peer, {
              type: 'conversation_restore_failed',
              reason: restored,
            })
            break
          }
          sessionManager.replace(peer.id, restored)
          send(peer, { type: 'conversation_restored' })
          // The plan that ran when the conversation was stored, or none:
          // the client may still show another conversation's.
          restored.sendPlan(peer)
          break
        }

        case 'plan_approve':
          session.approvePlan()
          break

        case 'plan_reject':
          session.rejectPlan()
          break
      }
    } catch (error) {
      console.error('WebSocket message error:', error)
      send(peer, {
        type: 'error',
        errorType: 'unknown',
        message: 'Failed to process message',
        detail: error instanceof Error ? error.message : undefined,
      })
    }
  },

  close(peer: Peer) {
    sessionManager.cleanup(peer.id)
  },

  error(peer: Peer, error: Error) {
    console.error(`[WebSocket] Error for ${peer.id}:`, error)
    sessionManager.cleanup(peer.id)
  },
})
