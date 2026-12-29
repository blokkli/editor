import { describe, it, expect } from 'vitest'
import { ToolResult } from '../../../shared/toolResult'
import { validateMessages } from '../../helpers/messages'
import { ConversationLog } from '../ConversationLog'
import type { ServerPlan } from '../../helpers/plan'
import { Round } from '.'

const text = (value: string) => ({ type: 'text' as const, text: value })
const call = (id: string, name: string, input = {}) =>
  ({ type: 'tool_use', id, name, input }) as const
/** A thinking block of Anthropic's API, as it was received. */
const thought = (signature: string) => ({
  type: 'reasoning' as const,
  provider: 'anthropic',
  block: { type: 'thinking', thinking: '', signature },
})

function logWithPrompt(): ConversationLog {
  const log = new ConversationLog()
  log.append({ kind: 'prompt', blocks: [text('Change the page.')] })
  return log
}

describe('Round', () => {
  it('appends a response and the results of its calls in one step', () => {
    const log = logWithPrompt()
    const round = new Round()
    round.received(text('Reading and writing.'))
    round.received(call('t1', 'read_page'))
    round.result('t1', ToolResult.of({ text: 'Old' }))
    round.received(call('t2', 'write_page', { text: 'New' }))
    // Nothing is in the log before the round is complete.
    expect(log.length).toBe(1)
    round.result('t2', ToolResult.error('Not allowed.'))

    round.appendTo(log)
    expect(log.entries.slice(1)).toEqual([
      {
        id: 'e2',
        kind: 'response',
        blocks: [
          text('Reading and writing.'),
          call('t1', 'read_page'),
          call('t2', 'write_page', { text: 'New' }),
        ],
      },
      {
        id: 'e3',
        kind: 'results',
        blocks: [
          { type: 'tool_result', tool_use_id: 't1', content: '{"text":"Old"}' },
          {
            type: 'tool_result',
            tool_use_id: 't2',
            content: '{"error":"Not allowed."}',
            is_error: true,
          },
        ],
      },
    ])
    expect(validateMessages(log.messages())).toEqual([])
  })

  it('keeps the blocks as they were received, in their order', () => {
    const log = logWithPrompt()
    const round = new Round()
    round.received(thought('s1'))
    round.received(text('Die Straße.\n'))
    round.received(thought('s2'))
    round.received(call('t1', 'read_page'))
    round.result('t1', ToolResult.of({}))
    round.appendTo(log)
    expect(log.entries[1]!.blocks).toEqual([
      thought('s1'),
      text('Die Straße.\n'),
      thought('s2'),
      call('t1', 'read_page'),
    ])
  })

  it('leaves out reasoning that nothing follows', () => {
    const log = logWithPrompt()
    const round = new Round()
    round.received(thought('s1'))
    round.received(text('Reading.'))
    // The user stopped the response here.
    round.received(thought('s2'))
    round.received(thought('s3'))
    round.stop()
    round.appendTo(log)
    expect(log.last?.blocks).toEqual([thought('s1'), text('Reading.')])
  })

  it('keeps reasoning before the text that a stop ended', () => {
    const log = logWithPrompt()
    const round = new Round()
    round.received(thought('s1'))
    round.streamed('Rea')
    round.stop()
    round.appendTo(log)
    expect(log.last?.blocks).toEqual([thought('s1'), text('Rea')])
  })

  it('records nothing of a response that is only reasoning', () => {
    const log = logWithPrompt()
    const round = new Round()
    round.received(thought('s1'))
    expect(round.isEmpty).toBe(true)
    expect(round.last).toBeUndefined()
    round.stop()
    round.appendTo(log)
    expect(log.length).toBe(1)
  })

  it('leaves out an empty text block, which a request may not have', () => {
    const log = logWithPrompt()
    const round = new Round()
    round.received(text(''))
    round.received(call('t1', 'read_page'))
    round.result('t1', ToolResult.of({}))
    round.appendTo(log)
    expect(log.entries[1]!.blocks).toEqual([call('t1', 'read_page')])
  })

  it('orders the results by their calls', () => {
    const log = logWithPrompt()
    const round = new Round()
    round.received(call('t1', 'read_page'))
    round.received(call('t2', 'read_page'))
    round.result('t2', ToolResult.of({ n: 2 }))
    round.result('t1', ToolResult.of({ n: 1 }))
    round.appendTo(log)
    expect(
      log.last!.blocks.map((b) => b.type === 'tool_result' && b.tool_use_id),
    ).toEqual(['t1', 't2'])
  })

  it("records a call's last result", () => {
    const log = logWithPrompt()
    const round = new Round()
    round.received(call('t1', 'write_page'))
    round.result('t1', ToolResult.error('Malformed.'))
    round.result('t1', ToolResult.error('Cut off.'))
    round.appendTo(log)
    expect(log.last!.blocks).toEqual([
      {
        type: 'tool_result',
        tool_use_id: 't1',
        content: '{"error":"Cut off."}',
        is_error: true,
      },
    ])
  })

  it('puts the attached text after the results', () => {
    const log = logWithPrompt()
    const round = new Round()
    round.received(call('t1', 'load_skills', { names: ['searching'] }))
    round.attach({ type: 'skill', name: 'searching', text: '# Searching' })
    round.result('t1', ToolResult.of({ loaded: ['searching'] }))
    round.appendTo(log)
    expect(log.last!.blocks.map((b) => b.type)).toEqual([
      'tool_result',
      'skill',
    ])
  })

  it('gives a call that never got a result an error for one', () => {
    const log = logWithPrompt()
    const round = new Round()
    round.received(call('t1', 'read_page'))
    round.appendTo(log)
    expect(log.last!.blocks).toEqual([
      {
        type: 'tool_result',
        tool_use_id: 't1',
        content: '{"error":"The tool call wasn\'t run."}',
        is_error: true,
      },
    ])
    expect(validateMessages(log.messages())).toEqual([])
  })

  it('appends only the response when it has no calls', () => {
    const log = logWithPrompt()
    const round = new Round()
    round.received(text('Done.'))
    expect(round.hasResults).toBe(false)
    round.appendTo(log)
    expect(log.entries.map((e) => e.kind)).toEqual(['prompt', 'response'])
  })

  it('appends nothing for a response without blocks', () => {
    const log = logWithPrompt()
    new Round().appendTo(log)
    expect(log.length).toBe(1)
  })

  describe('the plan', () => {
    const plan: ServerPlan = {
      title: 'Two changes',
      steps: [
        {
          label: 'First',
          description: 'Write the first.',
          status: 'in_progress',
        },
        {
          label: 'Second',
          description: 'Write the second.',
          status: 'pending',
        },
      ],
      stepHasWork: false,
    }

    function roundWithCall(id: string): Round {
      const round = new Round()
      round.received(call(id, 'write_page', { text: 'New' }))
      round.result(id, ToolResult.of({ success: true }))
      return round
    }

    it('is recorded with the results when the round changed it', () => {
      const log = logWithPrompt()
      roundWithCall('t1').appendTo(log, plan)
      expect(log.entries.map((e) => e.plan)).toEqual([
        undefined,
        undefined,
        plan,
      ])
      expect(log.plan).toEqual(plan)
    })

    it('is recorded as it was then', () => {
      const log = logWithPrompt()
      const working = structuredClone(plan)
      roundWithCall('t1').appendTo(log, working)
      working.stepHasWork = true
      expect(log.plan).toEqual(plan)
    })

    it('is not recorded again while it stays what it was', () => {
      const log = logWithPrompt()
      roundWithCall('t1').appendTo(log, plan)
      roundWithCall('t2').appendTo(log, structuredClone(plan))
      roundWithCall('t3').appendTo(log, { ...plan, stepHasWork: true })
      roundWithCall('t4').appendTo(log, null)
      roundWithCall('t5').appendTo(log, null)
      expect(
        log.entries.filter((e) => e.kind === 'results').map((e) => e.plan),
      ).toEqual([
        plan,
        undefined,
        { ...plan, stepHasWork: true },
        null,
        undefined,
      ])
    })

    it('is not recorded for a conversation that never had one', () => {
      const log = logWithPrompt()
      roundWithCall('t1').appendTo(log, null)
      expect(log.entries.every((e) => !('plan' in e))).toBe(true)
    })
  })

  it('has the text of the response', () => {
    const round = new Round()
    round.received(text('One.'))
    round.received(call('t1', 'read_page'))
    round.received(text('Two.\n'))
    expect(round.text).toBe('One.\nTwo.')
    expect(new Round().text).toBe('')
  })

  describe('a response that ends early', () => {
    it('keeps the text that was written of its last block', () => {
      const log = logWithPrompt()
      const round = new Round()
      round.streamed('One.')
      round.received(text('One.'))
      round.streamed('Die Stra')
      round.streamed('ße')
      round.stop()
      round.appendTo(log)
      expect(log.last?.blocks).toEqual([text('One.'), text('Die Straße')])
    })

    it('has no block for text that is only space', () => {
      const log = logWithPrompt()
      const round = new Round()
      round.received(call('t1', 'read_page'))
      round.result('t1', ToolResult.of({}))
      round.streamed('\n\n')
      round.stop()
      round.appendTo(log)
      expect(log.entries[1]!.blocks).toEqual([call('t1', 'read_page')])
    })

    it("doesn't repeat the text of a complete block", () => {
      const log = logWithPrompt()
      const round = new Round()
      round.streamed('Done.')
      round.received(text('Done.'))
      round.stop()
      round.appendTo(log)
      expect(log.last?.blocks).toEqual([text('Done.')])
    })

    it('can leave out a call that was never complete', () => {
      const log = logWithPrompt()
      const round = new Round()
      round.received(call('t1', 'read_page'))
      round.result('t1', ToolResult.of({ text: 'Old' }))
      round.received(call('t2', 'write_page'))
      round.result('t2', ToolResult.error('Malformed.'))
      round.drop('t2')
      round.appendTo(log)
      expect(log.entries.slice(1).map((e) => e.blocks)).toEqual([
        [call('t1', 'read_page')],
        [{ type: 'tool_result', tool_use_id: 't1', content: '{"text":"Old"}' }],
      ])
      expect(validateMessages(log.messages())).toEqual([])
    })

    it('knows whether it has anything to record', () => {
      const round = new Round()
      expect(round.isEmpty).toBe(true)
      round.streamed('  ')
      expect(round.isEmpty).toBe(true)
      round.streamed('Wri')
      expect(round.isEmpty).toBe(false)

      const other = new Round()
      other.received(call('t1', 'read_page'))
      expect(other.isEmpty).toBe(false)
      other.drop('t1')
      expect(other.isEmpty).toBe(true)
      expect(other.hasResults).toBe(false)
    })
  })

  it('knows whether a tool has returned', () => {
    const round = new Round()
    round.received(call('t1', 'read_page'))
    expect(round.hasResults).toBe(false)
    round.result('t1', ToolResult.of({}))
    expect(round.hasResults).toBe(true)
  })

  it('counts the calls it refused with a handle', () => {
    const round = new Round()
    round.received(call('t1', 'write_page'))
    round.received(call('t2', 'write_page'))
    round.received(call('t3', 'write_page'))
    expect(round.refusals).toBe(0)
    round.result('t1', ToolResult.error('No.'))
    round.result('t2', ToolResult.error('No.').refusedAs({ handle: 'r1' }, ''))
    round.result('t3', ToolResult.error('No.').refusedAs({ handle: 'r2' }, ''))
    expect(round.refusals).toBe(2)
    // A call that is left out isn't counted.
    round.drop('t3')
    expect(round.refusals).toBe(1)
  })

  describe("the images of its calls' results", () => {
    const ref = (name: string) => ({ id: name.repeat(64), width: 4, height: 3 })

    it('are recorded with which of them the model can not get', () => {
      const log = logWithPrompt()
      const round = new Round()
      round.received(call('t1', 'look'))
      round.received(call('t2', 'look'))
      round.result(
        't1',
        ToolResult.of({}).withImages([ref('a'), ref('b')], [ref('b').id]),
      )
      // What the round has taken of the conversation's room, so far.
      expect(round.keptImages).toEqual([ref('a')])
      round.result(
        't2',
        ToolResult.of({}).withImages([ref('c')], [ref('c').id]),
      )
      expect(round.keptImages).toEqual([ref('a')])

      round.appendTo(log)
      expect(log.entries.at(-1)).toMatchObject({
        kind: 'results',
        lostImages: [ref('b').id, ref('c').id],
      })
      expect(log.images.map((image) => image.id)).toEqual([ref('a').id])
      expect(validateMessages(log.messages())).toEqual([])
    })

    it('are recorded without a word when the model gets all of them', () => {
      const log = logWithPrompt()
      const round = new Round()
      round.received(call('t1', 'look'))
      round.result('t1', ToolResult.of({}).withImages([ref('a')]))
      round.appendTo(log)
      expect(log.entries.at(-1)).not.toHaveProperty('lostImages')
      expect(log.images.map((image) => image.id)).toEqual([ref('a').id])
    })

    it("are not those of a call's earlier result", () => {
      const round = new Round()
      round.received(call('t1', 'look'))
      round.result('t1', ToolResult.of({}).withImages([ref('a')]))
      round.result('t1', ToolResult.error('The user stopped.'))
      expect(round.keptImages).toEqual([])
    })
  })
})
