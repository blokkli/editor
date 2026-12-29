import { createError, defineEventHandler, readBody } from 'h3'
import { useRuntimeConfig } from '#imports'
import {
  createMockProvider,
  enableMock,
  provider,
  models,
  skills,
} from '#blokkli-build/agent-server'
import { fieldStreamEvents } from './helpers/fieldStream'
import { logRefusal } from './helpers/refusal'
import { resolveTemplate, type TemplateCall } from './templates'
import { validateAuthToken } from '#blokkli/server/helpers/authToken'
import { getStreamModel, createUsageTurn, outputLimit } from './helpers/models'
import type {
  FieldStreamRecord,
  MockStreamEntry,
  PageContext,
} from '../shared/types'
import type { StreamEvent } from './providers/types'
import { stablePageContext } from '../shared/types'

const config = useRuntimeConfig()
const authSecret = config.blokkli?.authSecret || ''
const apiKey = config.blokkli?.agent?.apiKey || ''

/**
 * Write an SSE event to the response.
 */
function writeSSE(
  res: { write: (data: string) => void },
  event: string,
  data: unknown,
): void {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
}

/** A model's stream as it is, with each piece of its text also for `onText`. */
async function* withText(
  stream: AsyncIterable<StreamEvent>,
  onText: (text: string) => void,
): AsyncIterable<StreamEvent> {
  for await (const event of stream) {
    if (event.type === 'text_delta') onText(event.text)
    yield event
  }
}

/** A model's stream as it is, with a request that was declined logged. */
async function* withRefusalLogged(
  stream: AsyncIterable<StreamEvent>,
  model: string,
): AsyncIterable<StreamEvent> {
  for await (const event of stream) {
    if (event.type === 'message_end' && event.stop_reason === 'refusal') {
      logRefusal('rewrite', model, event.refusalCategory)
    }
    yield event
  }
}

export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  const {
    authToken,
    template,
    templateParams,
    fields,
    pageContext,
    mockStream,
  } = body as {
    authToken?: string
    template?: string
    templateParams?: Record<string, unknown>
    fields?: Array<{
      uuid: string
      fieldName: string
      currentValue: string
      fieldType: 'plain' | 'markup'
    }>
    pageContext?: Record<string, unknown>
    mockStream?: Omit<MockStreamEntry, 'type'>
  }

  // Validate required fields.
  if (!authToken || !template || !fields?.length) {
    throw createError({
      statusCode: 400,
      message: 'Missing required fields: authToken, template, fields',
    })
  }

  if (!validateAuthToken(authToken, authSecret, 'agent')) {
    throw createError({
      statusCode: 401,
      message: 'Unauthorized',
    })
  }

  // Mock mode: a client with a mock script always sends `mockStream` (empty
  // when the script has no stream entry), and the stream replays it instead of
  // calling the configured LLM. So the E2E suites are safe to run alongside a
  // populated `.env`.
  const mockProvider =
    enableMock && createMockProvider && typeof mockStream?.content === 'string'
      ? createMockProvider([
          {
            type: 'agent',
            content: mockStream.content,
            usage: mockStream.usage,
            cutOff: mockStream.cutOff,
            error: mockStream.error,
            refused: mockStream.refused,
          },
        ])
      : null

  if (!mockProvider && !apiKey) {
    throw createError({
      statusCode: 500,
      message: 'API key not configured',
    })
  }

  // The stream's model, which also prices its usage. The client can't name
  // one: the request runs on the server's key.
  const streamModel = getStreamModel(models)
  if (!streamModel) {
    throw createError({
      statusCode: 500,
      message: 'No model configured',
    })
  }

  // Set SSE headers.
  const res = event.node.res
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'X-Accel-Buffering': 'no',
  })

  // Handle client disconnect.
  const abortController = new AbortController()
  event.node.req.on('close', () => {
    abortController.abort()
  })

  // Collect additional context from skills that provide stream templates.
  let skillContext: string | undefined
  if (pageContext) {
    // As for a conversation: a skill is written from what stays as it is
    // while the editor is open.
    const context = stablePageContext(pageContext as unknown as PageContext)
    const skillContextParts: string[] = []
    for (const skill of skills) {
      if (skill.streamTemplates?.includes(template as never)) {
        const content = skill.getContents(context)
        if (content) {
          skillContextParts.push(content)
        }
      }
    }
    if (skillContextParts.length > 0) {
      skillContext = skillContextParts.join('\n\n')
    }
  }

  // Build the prompt server-side from template + params.
  const templateCall = {
    template,
    templateParams: templateParams || {},
  } as TemplateCall

  const { systemPrompt, userMessage } = resolveTemplate(
    templateCall,
    fields,
    skillContext,
  )

  try {
    const streaming = mockProvider ?? provider
    const response = streaming.createStream(
      { apiKey, model: streamModel.name },
      {
        systemPrompt: [{ text: systemPrompt }],
        messages: [{ role: 'user', content: userMessage }],
        tools: [],
        // Every field's new text has to fit in the one response.
        maxTokens: outputLimit(
          streamModel,
          streaming.capabilities(streamModel.name),
        ),
        effort: streamModel.effort,
        signal: abortController.signal,
      },
    )

    const stream = withRefusalLogged(response, streamModel.name)

    // The response's text is kept where it's shown: the dev server logs one
    // that the editor can't use, and with the mock on, the editor gets the
    // request's record.
    let text = ''
    const events = fieldStreamEvents(
      import.meta.dev || enableMock
        ? withText(stream, (delta) => (text += delta))
        : stream,
      fields,
      (end) => createUsageTurn(end, streamModel),
      abortController.signal,
    )
    for await (const { event: name, data } of events) {
      if (import.meta.dev && name === 'done' && data.unusedText) {
        console.warn(
          `[blokkli agent] A field edit response had text that is no edit of a field of the request (template "${template}", ${fields.length} field(s)):\n${text}`,
        )
      }
      writeSSE(res, name, data)
    }
    // What the model got and what it wrote, for the model test's files and
    // the E2E specs. Never from a hosted build: it has the site's prompts.
    if (enableMock && !abortController.signal.aborted) {
      const record: FieldStreamRecord = {
        at: Date.now(),
        template,
        model: streamModel.name,
        system: systemPrompt,
        message: userMessage,
        response: text,
      }
      writeSSE(res, 'record', record)
    }
  } catch (error) {
    if (!abortController.signal.aborted) {
      writeSSE(res, 'error', {
        message: error instanceof Error ? error.message : 'Unknown error',
      })
    }
  }

  res.end()
})
