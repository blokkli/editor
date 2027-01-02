import { describe, it, expect } from 'vitest'
import { cutOffNote, noteAsText } from './notes'

describe('notes', () => {
  it('says where the output limit cut a response off', () => {
    expect(cutOffNote(16384, null)).toBe(
      'Your response reached its limit of 16384 output tokens and ends where the limit cut it off.',
    )
    expect(cutOffNote(100, 'create_composition')).toContain(
      'limit of 100 output tokens while you wrote the input of a "create_composition" call, so that call wasn\'t made.',
    )
  })

  it("marks a note in a user message as not the user's words", () => {
    expect(noteAsText({ type: 'note', text: 'The user stopped you.' })).toBe(
      '[The user stopped you.]',
    )
  })
})
