import { describe, it, expect } from 'vitest'
import type {
  ConversationItem,
  UserConversationItem,
} from '#blokkli/agent/app/types'
import { lostMessages, messageToReturn } from './lostMessage'

const user = (
  id: string,
  content: string,
  more: Partial<UserConversationItem> = {},
): UserConversationItem => ({
  id,
  timestamp: 0,
  type: 'user',
  content,
  ...more,
})

const assistant = (id: string, content: string): ConversationItem => ({
  id,
  timestamp: 0,
  type: 'assistant',
  content,
})

describe('the messages a stored conversation lacks', () => {
  it('are the ones of the user that the panel showed and the store has not', () => {
    const stored = [user('u1', 'First'), assistant('a1', 'One.')]
    const shown = [
      ...stored,
      user('u2', 'Second'),
      assistant('a2', 'Two.'),
      user('u3', 'Third'),
    ]
    expect(lostMessages(shown, stored).map((item) => item.id)).toEqual([
      'u2',
      'u3',
    ])
  })

  it('are none when the store has every message of the user', () => {
    const stored = [user('u1', 'First'), assistant('a1', 'One.')]
    // A reply that the store lacks isn't a message of the user.
    expect(lostMessages([...stored, assistant('a2', 'Two.')], stored)).toEqual(
      [],
    )
    expect(lostMessages([], stored)).toEqual([])
  })

  it('are all of them when nothing is stored', () => {
    const shown = [user('u1', 'First'), assistant('a1', 'One.')]
    expect(lostMessages(shown, []).map((item) => item.id)).toEqual(['u1'])
  })

  it('go by the item, not by its text', () => {
    // A retry sends the same text as a new message.
    const stored = [user('u1', 'Again')]
    expect(
      lostMessages([user('u2', 'Again')], stored).map((item) => item.id),
    ).toEqual(['u2'])
  })
})

describe('the message the user gets back', () => {
  const lost = [user('u2', 'Second'), user('u3', 'Third')]

  it('is the one that the agent worked on', () => {
    expect(messageToReturn(lost, 'u3')?.id).toBe('u3')
  })

  it('is the first one when the agent worked on none of them', () => {
    expect(messageToReturn(lost, null)?.id).toBe('u2')
    expect(messageToReturn(lost, 'u1')?.id).toBe('u2')
  })

  it('is none when nothing was lost', () => {
    expect(messageToReturn([], 'u3')).toBeNull()
  })

  it('is none for a message that a prompt of the editor sent', () => {
    // Its text is the prompt's label: not what was sent.
    const prompted = user('u2', 'Summarise', {
      sendContext: { promptId: 'summarise' },
    })
    expect(messageToReturn([prompted], 'u2')).toBeNull()
    // Nor another one in its place.
    expect(messageToReturn([prompted, user('u3', 'Third')], 'u2')).toBeNull()
  })
})
