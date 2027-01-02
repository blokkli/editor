import { afterEach, describe, expect, it, vi } from 'vitest'
import type { StreamEvent, StreamOptions } from '../providers/types'
import type { ResolvedSkill } from '../skills/types'
import { preprocessPrompt, type RoutingTool } from './routing'

/**
 * What the routing model answers, the requests it got, and what the provider
 * can do with it.
 */
const model = vi.hoisted(() => ({
  input: {} as Record<string, unknown>,
  /** A response without a call: where it stopped. */
  stoppedAt: null as 'end_turn' | 'max_tokens' | null,
  takesEffort: true,
  requests: [] as unknown[],
}))

vi.mock('#blokkli-build/agent-server', () => ({
  models: [{ name: 'small-model', label: 'Small', routing: true }],
  provider: {
    name: 'fake',
    capabilities: () => ({
      deferredTools: true,
      systemMessages: true,
      thinking: true,
      ...(model.takesEffort ? { effort: true } : {}),
    }),
    async *createStream(_config: unknown, options: unknown) {
      model.requests.push(options)
      const events: StreamEvent[] = model.stoppedAt
        ? [{ type: 'message_end', stop_reason: model.stoppedAt }]
        : [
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

afterEach(() => {
  model.stoppedAt = null
  model.takesEffort = true
  vi.restoreAllMocks()
})

const skills = [
  {
    name: 'searching',
    description: 'How to search the page.',
    tools: ['search_text'],
  },
  { name: 'writing', description: 'How to write.', tools: [] },
] as unknown as ResolvedSkill[]

/** The page's tools: two to load, and one that is always there. */
const pageTools: RoutingTool[] = [
  {
    name: 'search_text',
    description: 'Searches the page.\n\nWith a query, and options.',
    summary: 'Search the page.',
    category: 'query',
    lazy: true,
  },
  // Without a summary: its description, on a line.
  {
    name: 'move_paragraphs',
    description: 'Moves paragraphs\nto another place.',
    category: 'mutation',
    lazy: true,
  },
  {
    name: 'add_paragraphs',
    description: 'Adds paragraphs, with all that is in them.',
    category: 'mutation',
    lazy: false,
  },
]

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
    withSkills ? pageTools : [],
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
      ...pageTools,
      {
        name: 'get_selected_paragraphs',
        description: 'Gets the paragraphs that are selected.',
        category: 'query',
        lazy: true,
      },
    ])

    expect(JSON.stringify(model.requests[0])).not.toContain(
      'get_selected_paragraphs',
    )
    // Not loaded either when the model names it all the same.
    expect(result?.tools).toEqual(['search_text'])
  })

  // In the model test's check the routing picked find_paragraphs for any
  // paragraph that a message names by a word, and no conversation called it.
  it('offers no tool that the assistant has no use for at the start', async () => {
    model.input = {
      skills: [],
      tools: ['find_paragraphs', 'search_text'],
      language: 'de',
    }
    model.requests = []
    const result = await preprocessPrompt(
      'key',
      'Verschiebe den Hinweis zum schlechten Wetter nach oben.',
      skills,
      [
        ...pageTools,
        {
          name: 'find_paragraphs',
          description: 'Finds paragraphs by filters.',
          summary: 'Find paragraphs by bundle, place, text or options.',
          category: 'query',
          lazy: true,
        },
      ],
    )

    expect(JSON.stringify(model.requests[0])).not.toContain('find_paragraphs')
    // Not loaded either when the model names it all the same.
    expect(result?.tools).toEqual(['search_text'])
  })

  // The mark of an outdated translation is the user's to clear. In the model
  // test's check the routing picked the tool that clears it for a message
  // that only asked for a new translation, and the conversation's model
  // calls what was loaded for its message.
  it("offers no tool that the assistant takes only on the user's word", async () => {
    model.input = {
      skills: [],
      tools: ['mark_translations_up_to_date', 'search_text'],
      language: 'de',
    }
    model.requests = []
    const result = await preprocessPrompt(
      'key',
      'Die französische Übersetzung ist veraltet. Übersetze die Texte neu.',
      skills,
      [
        ...pageTools,
        {
          name: 'mark_translations_up_to_date',
          description: 'Clears the mark of an outdated translation.',
          summary: "Clear the editor's mark of an outdated translation.",
          category: 'mutation',
          lazy: true,
        },
      ],
    )

    expect(JSON.stringify(model.requests[0])).not.toContain(
      'mark_translations_up_to_date',
    )
    // Not loaded either when the model names it all the same.
    expect(result?.tools).toEqual(['search_text'])
  })

  describe('the request', () => {
    const text = (request: StreamOptions | undefined) =>
      request!.systemPrompt.map((block) => block.text).join('\n')

    // What every conversation of a site asks with is the same, and read from
    // the provider's cache: the lists are no part of the message, which
    // differs every time.
    it("has the lists in the system prompt, kept for an hour, and the user's words as its message", async () => {
      const { request } = await route({ skills: [], tools: [], language: '' })
      expect(request!.systemPrompt).toHaveLength(1)
      expect(request!.systemPrompt[0]!.cacheHint).toBe('1h')
      expect(request!.messages).toEqual([
        { role: 'user', content: 'Where is "Sprache" on this page?' },
      ])
      expect(text(request)).not.toContain('Sprache')
    })

    it('lists a tool to load by what it does, with its summary', async () => {
      const { request } = await route({ skills: [], tools: [], language: '' })
      expect(text(request)).toContain(
        'They read:\n\n- `search_text`: Search the page.\n',
      )
      // Not its whole description, which is for whoever calls the tool.
      expect(text(request)).not.toContain('With a query')
      expect(text(request)).toContain(
        'They change the page:\n\n- `move_paragraphs`: Moves paragraphs to another place.',
      )
    })

    it('lists a skill with the tools that come with it', async () => {
      const { request } = await route({ skills: [], tools: [], language: '' })
      expect(text(request)).toContain(
        '- `searching`: How to search the page. Loads search_text.\n',
      )
      expect(text(request)).toContain('- `writing`: How to write.\n')
    })

    it('names what the assistant always has, and offers it for no pick', async () => {
      const { request, result, tool } = await route({
        skills: [],
        tools: ['add_paragraphs', 'search_text'],
        language: '',
      })
      expect(text(request)).toContain(
        'The assistant always has: add_paragraphs.',
      )
      const schema = schemaOf(tool) as {
        properties: { tools: { items: { enum: string[] } } }
      }
      // By name: the request begins the same whatever order the editor
      // names its tools in.
      expect(schema.properties.tools.items.enum).toEqual([
        'move_paragraphs',
        'search_text',
      ])
      expect(result?.tools).toEqual(['search_text'])
    })

    // A forced call has no thinking (Anthropic's "Thinking with tool use":
    // the response "starts with the call and has no thinking block"), and the
    // model then picked by likeness: the skill for compositions for any
    // section. Claude Sonnet and Opus refuse a forced call from 5.5 on, too.
    it('asks for the call in words, so that the model thinks before it picks', async () => {
      const { request } = await route({ skills: [], tools: [], language: '' })
      expect(request).not.toHaveProperty('toolChoice')
      expect(text(request)).toContain('Answer with one call of route_prompt')
    })

    // The model's thinking counts as output, and an answer names what it
    // picks: one with a dozen tools was cut off at 256 tokens, and lost whole.
    it('leaves room for a long answer', async () => {
      const { request } = await route({ skills: [], tools: [], language: '' })
      expect(request!.maxTokens).toBeGreaterThanOrEqual(1024)
    })

    it('asks for the lowest effort of a model that takes one', async () => {
      expect(
        (await route({ skills: [], tools: [], language: '' })).request!.effort,
      ).toBe('low')
      model.takesEffort = false
      expect(
        (await route({ skills: [], tools: [], language: '' })).request!.effort,
      ).toBeUndefined()
    })
  })

  // Nothing is loaded then, and the conversation starts in the interface's
  // language: someone has to be able to see why.
  it('says so when the model gave no answer', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    model.stoppedAt = 'max_tokens'
    const { result } = await route({})
    expect(result).toBeNull()
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('no answer'),
      'max_tokens',
    )
  })

  // "Make this shorter" is about a text, an image or nothing, and only the
  // editor knows which. What it says comes after the user's words, as a note:
  // a provider sends it apart from them, as the system's.
  describe('what is selected', () => {
    const ask = async (selection?: string | null) => {
      model.input = { skills: [], tools: [], language: 'de' }
      model.requests = []
      await preprocessPrompt(
        'key',
        'Mach das kürzer.',
        skills,
        pageTools,
        selection,
      )
      return model.requests[0] as StreamOptions
    }

    it("comes with the message, after the user's words", async () => {
      const note = 'Selected in the editor: 1 paragraph of the type "text".'
      expect((await ask(note)).messages).toEqual([
        {
          role: 'user',
          content: [
            { type: 'text', text: 'Mach das kürzer.' },
            { type: 'note', text: note },
          ],
        },
      ])
    })

    it("leaves the message as the user's words when the editor didn't say", async () => {
      expect((await ask()).messages).toEqual([
        { role: 'user', content: 'Mach das kürzer.' },
      ])
      expect((await ask(null)).messages).toEqual([
        { role: 'user', content: 'Mach das kürzer.' },
      ])
    })

    // In the system prompt, which every message shares: that the note comes,
    // never what it says.
    it('is announced in the system prompt, which stays the same', async () => {
      const text = (request: StreamOptions) =>
        request.systemPrompt.map((block) => block.text).join('\n')
      const withNote = await ask('Nothing is selected in the editor.')
      const without = await ask()
      expect(text(withNote)).toContain('says what is selected in the editor')
      expect(text(withNote)).toBe(text(without))
      expect(text(withNote)).not.toContain('Nothing is selected')
    })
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
