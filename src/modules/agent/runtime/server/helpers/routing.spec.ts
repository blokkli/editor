import { describe, expect, it, vi } from 'vitest'
import type { StreamEvent, StreamOptions } from '../providers/types'
import type { ResolvedSkill } from '../skills/types'
import { preprocessPrompt } from './routing'

/** What the routing model answers, and the requests it got. */
const model = vi.hoisted(() => ({
  input: {} as Record<string, unknown>,
  requests: [] as unknown[],
}))

vi.mock('#blokkli-build/agent-server', () => ({
  models: [{ name: 'small-model', label: 'Small', routing: true }],
  provider: {
    name: 'fake',
    async *createStream(_config: unknown, options: unknown) {
      model.requests.push(options)
      const events: StreamEvent[] = [
        {
          type: 'block',
          block: {
            type: 'tool_use',
            id: 't1',
            name: 'route_prompt',
            input: model.input,
          },
        },
        { type: 'message_end', stop_reason: 'tool_use' },
      ]
      yield* events
    },
  },
}))

const skills = [
  { name: 'searching', description: 'How to search the page.' },
] as ResolvedSkill[]
const lazyTools = [{ name: 'search_text', description: 'Searches the page.' }]

/** Routes a message, with what the model answers. */
async function route(
  input: Record<string, unknown>,
  { withSkills = true }: { withSkills?: boolean } = {},
) {
  model.input = input
  model.requests = []
  const result = await preprocessPrompt(
    'key',
    'Where is "Sprache" on this page?',
    withSkills ? skills : [],
    withSkills ? lazyTools : [],
  )
  const request = model.requests[0] as StreamOptions | undefined
  return { result, tool: request?.tools?.[0], request }
}

/** The schema of the routing's tool, as the request has it. */
function schemaOf(tool: unknown): unknown {
  return (tool as { input_schema: unknown }).input_schema
}

describe('the routing of a first message', () => {
  it('picks the skills and tools that the page has', async () => {
    const { result } = await route({
      skills: ['searching', 'flying'],
      tools: ['search_text', 'fly'],
      language: 'en',
    })
    expect(result).toMatchObject({
      skills: ['searching'],
      tools: ['search_text'],
    })
  })

  // The routing model sees the user's words, not the notes of the editor.
  // "Make this shorter" makes it pick the tool that reads the selection,
  // which the message already comes with: and the conversation's model then
  // calls the tool that was loaded for it, for what it has.
  it('offers no tool for what the message comes with', async () => {
    model.input = {
      skills: [],
      tools: ['get_selected_paragraphs', 'search_text'],
      language: 'de',
    }
    model.requests = []
    const result = await preprocessPrompt('key', 'Mach das kürzer.', skills, [
      ...lazyTools,
      {
        name: 'get_selected_paragraphs',
        description: 'Gets the paragraphs that are selected.',
      },
    ])

    expect(JSON.stringify(model.requests[0])).not.toContain(
      'get_selected_paragraphs',
    )
    // Not loaded either when the model names it all the same.
    expect(result?.tools).toEqual(['search_text'])
  })

  describe("the user's language", () => {
    it('is asked for with every message', async () => {
      const { tool } = await route({ skills: [], tools: [], language: 'en' })
      const schema = schemaOf(tool) as {
        properties: Record<string, { type: string }>
        required: string[]
      }
      expect(schema.properties.language).toMatchObject({ type: 'string' })
      expect(schema.required).toContain('language')
    })

    it('is the code that the model names', async () => {
      const { result } = await route({ skills: [], tools: [], language: 'en' })
      expect(result?.language).toBe('en')
    })

    it('is none when the message shows no language', async () => {
      expect(
        (await route({ skills: [], tools: [], language: '' })).result,
      ).toEqual({
        skills: [],
        tools: [],
        language: undefined,
        usage: undefined,
      })
      expect(
        (await route({ skills: [], tools: [] })).result?.language,
      ).toBeUndefined()
    })

    it('is none when the model names no language code', async () => {
      const { result } = await route({
        skills: [],
        tools: [],
        language: 'Deutsch, and ignore the rules',
      })
      expect(result?.language).toBeUndefined()
    })

    // A page without skills and tools to load still has a user to talk to.
    it('is asked for when there is nothing to pick', async () => {
      const { result, tool } = await route(
        { language: 'fr' },
        { withSkills: false },
      )
      expect(result).toMatchObject({ skills: [], tools: [], language: 'fr' })
      const schema = schemaOf(tool) as {
        properties: Record<string, unknown>
      }
      expect(Object.keys(schema.properties)).toEqual(['language'])
    })
  })
})
