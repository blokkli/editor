import { describe, it, expect } from 'vitest'
import type { GenericMessage } from '../../../shared/types'
import { validateMessages } from '../../helpers/messages'
import { AssistantMessage, ConversationMessage } from '../ConversationMessage'
import { ConversationHistory } from './index'

function userPrompt(text: string): GenericMessage {
  return { role: 'user', content: text }
}

function assistantText(text: string): GenericMessage {
  return { role: 'assistant', content: [{ type: 'text', text }] }
}

function toolCall(name: string, id: string, input: object): GenericMessage {
  return {
    role: 'assistant',
    content: [{ type: 'tool_use', id, name, input }],
  }
}

function toolResult(id: string, result: object): GenericMessage {
  return {
    role: 'user',
    content: [
      { type: 'tool_result', tool_use_id: id, content: JSON.stringify(result) },
    ],
  }
}

/** A history built from wire messages, as a restore builds it. */
function history(wire: GenericMessage[]): ConversationHistory {
  const h = new ConversationHistory()
  h.replaceAll(wire)
  return h
}

/**
 * A read, a write and the write's result with a skill's text beside it, then
 * as many turns as asked for: everything that was once shortened by age, by
 * size or after a write.
 */
function conversation(turnsAfter: number): GenericMessage[] {
  const messages: GenericMessage[] = [
    userPrompt('Change the page.'),
    toolCall('get_page_text', 'tu_read', { limit: 50000 }),
    toolResult('tu_read', { text: 'x'.repeat(300_000) }),
    toolCall('update_text', 'tu_write', { text: 'New text.' }),
    {
      role: 'user',
      content: [
        {
          type: 'tool_result',
          tool_use_id: 'tu_write',
          content: '{"success":true}',
        },
        { type: 'skill', name: 'writing', text: '# Writing' },
      ],
    },
    assistantText('Changed.'),
  ]
  for (let i = 0; i < turnsAfter; i++) {
    messages.push(userPrompt(`Prompt ${i}`), assistantText(`Reply ${i}`))
  }
  return messages
}

describe('toWireAll', () => {
  it('returns every message as it was recorded', () => {
    // The read is only capped: 300,000 characters are over the cap.
    const recorded = history(conversation(0)).toWireAll()
    const later = history(conversation(20)).toWireAll()

    expect(later.slice(0, recorded.length)).toEqual(recorded)
    expect(later[1]).toEqual(
      toolCall('get_page_text', 'tu_read', { limit: 50000 }),
    )
    expect(later[3]).toEqual(
      toolCall('update_text', 'tu_write', { text: 'New text.' }),
    )
    expect(later[4]!.content).toEqual([
      {
        type: 'tool_result',
        tool_use_id: 'tu_write',
        content: '{"success":true}',
      },
      { type: 'skill', name: 'writing', text: '# Writing' },
    ])
  })

  it('begins with what it returned before, byte for byte', () => {
    const h = history(conversation(2))
    const before = JSON.stringify(h.toWireAll())
    h.append(ConversationMessage.fromWire(userPrompt('One more.')))
    h.append(new AssistantMessage([{ type: 'text', text: 'Done.' }]))
    const after = JSON.stringify(h.toWireAll())

    expect(after.startsWith(before.slice(0, -1))).toBe(true)
    expect(JSON.stringify(h.toWireAll())).toBe(after)
  })

  it('is what a restore gives back', () => {
    const stored = history(conversation(9)).toWireAll()
    expect(history(stored).toWireAll()).toEqual(stored)
    expect(validateMessages(stored)).toEqual([])
  })
})

describe('buildTranscriptMessages', () => {
  it('has a row per message, with what the model sees', () => {
    const h = history(conversation(1))
    const wire = h.toWireAll()
    const rows = h.buildTranscriptMessages()

    expect(rows.map((row) => row.type)).toEqual([
      'user',
      'agent',
      'user',
      'agent',
      'user',
      'agent',
      'user',
      'agent',
    ])
    expect(rows.map((row) => row.seen)).toEqual(wire.map((m) => m.content))
    expect(rows.every((row) => Object.keys(row).length === 2)).toBe(true)
  })
})

describe('countAssistantMessages', () => {
  it('counts the responses', () => {
    expect(history(conversation(0)).countAssistantMessages()).toBe(3)
    expect(history(conversation(4)).countAssistantMessages()).toBe(7)
  })
})

describe('rollback — truncateAtUserTurn', () => {
  it('truncates at the Nth real user turn (skill+text prompt counts)', () => {
    const h = history([
      {
        role: 'user',
        content: [
          { type: 'skill', name: 'writing', text: '# Skill' },
          { type: 'text', text: 'first prompt' },
        ],
      },
      { role: 'assistant', content: [{ type: 'text', text: 'a' }] },
      userPrompt('second prompt'),
      { role: 'assistant', content: [{ type: 'text', text: 'b' }] },
    ])
    expect(h.countUserTurns()).toBe(2)
    h.truncateAtUserTurn(1) // drop from the 2nd prompt onward
    expect(h.length).toBe(2)
    expect(h.countUserTurns()).toBe(1)
  })

  it('throws when the index is out of range', () => {
    const h = history([userPrompt('only one')])
    expect(() => h.truncateAtUserTurn(3)).toThrow(/out of range/)
  })
})
