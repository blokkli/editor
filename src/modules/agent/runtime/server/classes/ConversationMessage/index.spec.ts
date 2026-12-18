import { describe, it, expect } from 'vitest'
import type { GenericMessage } from '../../../shared/types'
import { ToolResult } from '../../../shared/toolResult'
import { ConversationMessage, ToolRelayMessage } from './index'

describe('ConversationMessage.fromWire dispatch', () => {
  it('classifies a plain user prompt', () => {
    const m = ConversationMessage.fromWire({ role: 'user', content: 'hello' })
    expect(m.kind).toBe('userPrompt')
  })

  it('classifies a skill+text user prompt as a prompt (not a relay)', () => {
    const m = ConversationMessage.fromWire({
      role: 'user',
      content: [
        { type: 'skill', name: 'writing', text: '# Skill' },
        { type: 'text', text: 'rewrite' },
      ],
    })
    expect(m.kind).toBe('userPrompt')
  })

  it('classifies a user message with a tool_result as a relay', () => {
    const m = ConversationMessage.fromWire({
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: 'tu_0', content: '{}' }],
    })
    expect(m.kind).toBe('toolRelay')
  })

  it('classifies an assistant message', () => {
    const m = ConversationMessage.fromWire({
      role: 'assistant',
      content: [{ type: 'text', text: 'hi' }],
    })
    expect(m.kind).toBe('assistant')
  })
})

describe('toWire round-trips', () => {
  const cases: GenericMessage[] = [
    { role: 'user', content: 'plain prompt' },
    {
      role: 'user',
      content: [
        { type: 'skill', name: 'writing', text: '# Skill' },
        { type: 'text', text: 'rewrite the intro' },
      ],
    },
    {
      role: 'assistant',
      content: [
        {
          type: 'reasoning',
          id: 'r0',
          text: 'thinking',
          encryptedContent: 'e',
        },
        { type: 'tool_use', id: 'tu_0', name: 'find', input: { q: 1 } },
      ],
    },
    {
      role: 'user',
      content: [
        { type: 'tool_result', tool_use_id: 'tu_0', content: '{"label":"x"}' },
        { type: 'text', text: 'aux' },
      ],
    },
    {
      role: 'user',
      content: [
        {
          type: 'tool_result',
          tool_use_id: 'tu_1',
          content: '{"error":"boom"}',
          is_error: true,
        },
      ],
    },
  ]

  it.each(cases)('round-trips %#', (msg) => {
    expect(ConversationMessage.fromWire(msg).toWire()).toEqual(msg)
  })
})

describe('ToolRelayMessage', () => {
  function relay(): ToolRelayMessage {
    return new ToolRelayMessage(
      [
        {
          toolUseId: 'tu_0',
          result: ToolResult.fromWire(JSON.stringify({ data: 'x'.repeat(40) })),
        },
      ],
      [{ type: 'text', text: 'aux text' }],
    )
  }

  it('replaceResult swaps one result immutably', () => {
    const r = relay()
    const swapped = r.replaceResult('tu_0', ToolResult.error('rejected'))
    const [result, aux] = swapped.toWire().content as any[]
    expect(JSON.parse(result.content)).toEqual({ error: 'rejected' })
    expect(result.is_error).toBe(true)
    expect(aux).toEqual({ type: 'text', text: 'aux text' })
    // The original is unchanged.
    expect(JSON.parse((r.toWire().content as any[])[0].content).data).toBe(
      'x'.repeat(40),
    )
  })

  it('appendAux adds a block after the results', () => {
    const wire = relay().appendAux({ type: 'text', text: 'more' }).toWire()
    expect((wire.content as any[]).map((b) => b.type)).toEqual([
      'tool_result',
      'text',
      'text',
    ])
  })
})
