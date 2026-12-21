import { describe, it, expect } from 'vitest'
import { z } from 'zod'
import { buildDefinition } from '..'
import type { ServerToolContext } from '..'
import { isWorthRetrying, retryHint, RETRY_MIN_INPUT_CHARS } from './offer'
import retryTool from '.'

const LONG = 'A tram line. '.repeat(200)

/** The context of a conversation with one refused call, "r1". */
function context(rest: Partial<ServerToolContext> = {}): ServerToolContext {
  return {
    resolvedSkills: [],
    deferredTools: [],
    send: () => {},
    toolNames: ['write_page', 'read_page'],
    loadedSkills: new Set(),
    loadedTools: new Set(),
    plan: null,
    setPlan: () => {},
    toClientPlan: () => null,
    waitForPlanApproval: async () => 'approved',
    markPlanStepWork: () => {},
    refusedCall: (handle) =>
      handle === 'r1'
        ? { name: 'write_page', input: { text: LONG, version: 5 } }
        : undefined,
    ...rest,
  }
}

describe('retry_tool_call', () => {
  it('is declared for every conversation, as the model was shown it', () => {
    const definition = buildDefinition(retryTool, {
      resolvedSkills: [],
      deferredTools: [],
    })
    expect(definition).toEqual({
      name: 'retry_tool_call',
      description:
        "Run a refused tool call again with changes, instead of sending its whole input again. A refused call's error names its handle (r1, r2, …). Give only what changes: `set` replaces properties of the refused input, `edits` replaces text inside one of its string properties. The tool then runs with the changed input, and this call's result is that tool's result.",
      input_schema: {
        type: 'object',
        properties: {
          call: {
            type: 'string',
            description:
              'The handle of the refused call, from its error (for example "r1").',
          },
          set: {
            type: 'object',
            description:
              'Properties to replace: the path of each (property names joined by ".", for example "parent.field" or "texts.title") and its new value. A property that isn\'t there yet is added.',
          },
          edits: {
            type: 'array',
            description:
              'Replacements of text inside string properties, applied in order.',
            items: {
              type: 'object',
              properties: {
                path: {
                  type: 'string',
                  description:
                    'The path of the string property, for example "source".',
                },
                old_string: {
                  type: 'string',
                  description:
                    'The exact text to replace. It must occur exactly once in the property, unless replace_all is set.',
                },
                new_string: {
                  type: 'string',
                  description: 'The text to put in its place.',
                },
                replace_all: {
                  type: 'boolean',
                  description: 'Replace every occurrence.',
                },
              },
              required: ['path', 'old_string', 'new_string'],
            },
          },
        },
        required: ['call'],
      },
    })
  })

  it('answers with the refused call, changed', async () => {
    const answer = await retryTool.handle(context(), {
      call: 'r1',
      set: { version: 'a1b2' },
      edits: [
        {
          path: 'text',
          old_string: 'A tram line. ',
          new_string: '',
          replace_all: true,
        },
      ],
    })
    expect(answer).toEqual({
      call: { name: 'write_page', input: { text: '', version: 'a1b2' } },
    })
  })

  it('answers with the refused call as it was, without changes', async () => {
    expect(await retryTool.handle(context(), { call: 'r1' })).toEqual({
      call: { name: 'write_page', input: { text: LONG, version: 5 } },
    })
  })

  it("refuses a handle that the conversation doesn't have", async () => {
    const answer = await retryTool.handle(context(), { call: 'r2' })
    expect('result' in answer && JSON.parse(answer.result.toWire())).toEqual({
      error:
        'There is no refused call "r2" to run again. Make the call itself, with its whole input.',
    })
  })

  it('refuses the call of a tool that the page no longer has', async () => {
    const answer = await retryTool.handle(
      context({ toolNames: ['read_page'] }),
      { call: 'r1' },
    )
    expect('result' in answer && JSON.parse(answer.result.toWire())).toEqual({
      error: 'The tool "write_page" is no longer available.',
    })
  })

  it("says which changes don't apply, and runs nothing", async () => {
    const answer = await retryTool.handle(context(), {
      call: 'r1',
      edits: [{ path: 'text', old_string: 'A bus line.', new_string: '' }],
    })
    expect('result' in answer && JSON.parse(answer.result.toWire())).toEqual({
      error:
        'Nothing was changed: old_string was not found. Copy the text exactly from the refused call, whitespace included.',
    })
  })

  it('takes the changes it describes, and no others', () => {
    const schema = retryTool.inputSchema({
      resolvedSkills: [],
      deferredTools: [],
    })
    expect(schema.safeParse({ call: 'r1' }).success).toBe(true)
    expect(schema.safeParse({ set: { a: 1 } }).success).toBe(false)
    expect(
      schema.safeParse({ call: 'r1', edits: [{ path: 'a', old_string: 'b' }] })
        .success,
    ).toBe(false)
    expect(schema instanceof z.ZodType).toBe(true)
  })
})

describe('the offer of a retry', () => {
  it('is made for a call with a long input', () => {
    expect(RETRY_MIN_INPUT_CHARS).toBe(2000)
    expect(isWorthRetrying({ text: LONG })).toBe(true)
    expect(isWorthRetrying({ text: 'Five' })).toBe(false)
    // The input as the model wrote it, in JSON.
    expect(isWorthRetrying({ text: 'x'.repeat(1989) })).toBe(false)
    expect(isWorthRetrying({ text: 'x'.repeat(1990) })).toBe(true)
  })

  it('names the handle, in the words the model was shown', () => {
    expect(retryHint('r3')).toBe(
      '\nTo fix this without sending the whole call again: retry_tool_call with call "r3" and only what changes.',
    )
  })
})
