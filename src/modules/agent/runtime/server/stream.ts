import { createError, defineEventHandler, readBody } from 'h3'
import { useRuntimeConfig } from '#imports'
import {
  createMockProvider,
  enableMock,
  provider,
  models,
  skills,
} from '#blokkli-build/agent-server'
import {
  FieldStreamParser,
  type ParserEvent,
} from './classes/FieldStreamParser'
import { resolveTemplate, type TemplateCall } from './templates'
import { validateAuthToken } from '#blokkli/server/helpers/authToken'
import { getStreamModel, createUsageTurn, outputLimit } from './helpers/models'
import type { MockStreamEntry, PageContext, UsageTurn } from '../shared/types'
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

  const parser = new FieldStreamParser()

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
    const stream = streaming.createStream(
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
        signal: abortController.signal,
      },
    )

    const emitParserEvents = (parserEvents: ParserEvent[]) => {
      for (const pe of parserEvents) {
        const field = fields[pe.index]
        if (!field) continue

        switch (pe.type) {
          case 'field_start':
            writeSSE(res, 'field_start', {
              uuid: field.uuid,
              fieldName: field.fieldName,
              mode: pe.mode,
            })
            break
          case 'full_delta':
            writeSSE(res, 'field_delta', {
              uuid: field.uuid,
              fieldName: field.fieldName,
              value: pe.value,
            })
            break
          case 'replace_delta':
            writeSSE(res, 'replace_delta', {
              uuid: field.uuid,
              fieldName: field.fieldName,
              search: pe.search,
              value: pe.value,
            })
            break
          case 'operation_end':
            writeSSE(res, 'operation_end', {
              uuid: field.uuid,
              fieldName: field.fieldName,
              search: pe.search,
              replace: pe.replace,
            })
            break
          case 'field_end':
            writeSSE(res, 'field_end', {
              uuid: field.uuid,
              fieldName: field.fieldName,
            })
            break
        }
      }
    }

    let usage: UsageTurn | undefined

    for await (const streamEvent of stream) {
      if (abortController.signal.aborted) break

      if (streamEvent.type === 'text_delta') {
        emitParserEvents(parser.feed(streamEvent.text))
      }

      if (streamEvent.type === 'message_end') {
        usage = createUsageTurn(streamEvent, streamModel) ?? usage
      }

      if (streamEvent.type === 'error') {
        writeSSE(res, 'error', {
          message: streamEvent.error.message,
        })
        break
      }
    }

    // Flush the last field and emit its events.
    emitParserEvents(parser.flush())

    // Send done event with usage.
    writeSSE(res, 'done', { usage })
  } catch (error) {
    if (!abortController.signal.aborted) {
      writeSSE(res, 'error', {
        message: error instanceof Error ? error.message : 'Unknown error',
      })
    }
  }

  res.end()
})
