import { describe, it, expect } from 'vitest'
import { toolUseEvent } from './toolUse'

describe('toolUseEvent', () => {
  it('has the input the model wrote', () => {
    expect(
      toolUseEvent('t1', 'write_page', '{"text":"New","at":[1,2]}'),
    ).toEqual({
      type: 'block',
      block: {
        type: 'tool_use',
        id: 't1',
        name: 'write_page',
        input: { text: 'New', at: [1, 2] },
      },
    })
  })

  it('takes no input for an empty one', () => {
    expect(toolUseEvent('t1', 'read_page', '')).toEqual({
      type: 'block',
      block: { type: 'tool_use', id: 't1', name: 'read_page', input: {} },
    })
  })

  it('marks an input that was cut off or is no object', () => {
    for (const json of ['{"text":"Ne', '["a"]', '"text"', 'null', '5']) {
      expect(toolUseEvent('t1', 'write_page', json)).toEqual({
        type: 'block',
        block: { type: 'tool_use', id: 't1', name: 'write_page', input: {} },
        malformed: true,
      })
    }
  })
})
