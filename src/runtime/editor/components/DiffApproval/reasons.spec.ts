import { describe, it, expect } from 'vitest'
import {
  createDecisions,
  decide,
  givenReason,
  reasonsForApply,
  type DecisionGroup,
} from './reasons'

const GROUP: DecisionGroup = { uuid: 'block', keys: ['0', '1', '2'] }
const ALONE: DecisionGroup = { uuid: 'alone', keys: ['9'] }

function rejectAll(group: DecisionGroup): Record<string, boolean> {
  return Object.fromEntries(group.keys.map((key) => [key, false]))
}

describe('the one reason for all of a block', () => {
  it('is offered when all of its changes are rejected', () => {
    const state = createDecisions([GROUP])
    decide(state, GROUP, { '0': false, '1': false })
    expect(state.single[GROUP.uuid]).toBe(false)
    decide(state, GROUP, { '2': false })
    expect(state.single[GROUP.uuid]).toBe(true)
  })

  it('is not offered for a block with one change', () => {
    const state = createDecisions([ALONE])
    decide(state, ALONE, { '9': false })
    expect(state.single[ALONE.uuid]).toBe(false)
  })

  // A reason that a change already has stays where it was written.
  it('is not offered when a change has a reason of its own', () => {
    const state = createDecisions([GROUP])
    decide(state, GROUP, { '0': false })
    state.reasons['0'] = 'Too long'
    decide(state, GROUP, { '1': false, '2': false })
    expect(state.single[GROUP.uuid]).toBe(false)
    expect(givenReason(state, GROUP, '0')).toBe('Too long')
  })

  // A field never comes or goes under the cursor: which fields there are is
  // decided when a change is accepted or rejected.
  it("doesn't come or go while a reason is typed", () => {
    const state = createDecisions([GROUP])
    decide(state, GROUP, { '0': false })
    state.reasons['0'] = 'Too long'
    decide(state, GROUP, { '1': false, '2': false })
    state.reasons['0'] = ''
    expect(state.single[GROUP.uuid]).toBe(false)

    decide(state, GROUP, { '1': true })
    decide(state, GROUP, { '1': false })
    expect(state.single[GROUP.uuid]).toBe(true)
  })

  it('is the reason of each of the changes', () => {
    const state = createDecisions([GROUP])
    decide(state, GROUP, rejectAll(GROUP))
    state.shared[GROUP.uuid] = 'Wrong tone'
    expect(givenReason(state, GROUP, '1')).toBe('Wrong tone')
    expect(reasonsForApply(state, [GROUP])).toEqual({
      '0': 'Wrong tone',
      '1': 'Wrong tone',
      '2': 'Wrong tone',
    })
  })

  it('is given to the others when one change is accepted after all', () => {
    const state = createDecisions([GROUP])
    decide(state, GROUP, rejectAll(GROUP))
    state.shared[GROUP.uuid] = 'Wrong tone'

    decide(state, GROUP, { '1': true })
    expect(state.single[GROUP.uuid]).toBe(false)
    expect(state.shared[GROUP.uuid]).toBe('')
    expect(state.reasons['0']).toBe('Wrong tone')
    expect(state.reasons['2']).toBe('Wrong tone')
    expect(state.reasons['1']).toBe('')
  })

  // "Accept all" by mistake, then "Reject all" again: the reason is still
  // there. It's not sent while the changes are accepted.
  it('is kept, but not sent, when all changes are accepted again', () => {
    const state = createDecisions([GROUP])
    decide(state, GROUP, rejectAll(GROUP))
    state.shared[GROUP.uuid] = 'Wrong tone'

    decide(state, GROUP, { '0': true, '1': true, '2': true })
    expect(state.single[GROUP.uuid]).toBe(false)
    expect(reasonsForApply(state, [GROUP])).toEqual({
      '0': '',
      '1': '',
      '2': '',
    })

    decide(state, GROUP, rejectAll(GROUP))
    expect(state.single[GROUP.uuid]).toBe(true)
    expect(givenReason(state, GROUP, '0')).toBe('Wrong tone')
  })
})

describe('reasonsForApply', () => {
  it("has each change's own reason when they are told apart", () => {
    const state = createDecisions([GROUP, ALONE])
    decide(state, GROUP, { '0': false })
    state.reasons['0'] = 'Too long'
    decide(state, ALONE, { '9': false })
    state.reasons['9'] = 'Not true'
    expect(reasonsForApply(state, [GROUP, ALONE])).toEqual({
      '0': 'Too long',
      '1': '',
      '2': '',
      '9': 'Not true',
    })
  })

  it("doesn't change the state", () => {
    const state = createDecisions([GROUP])
    decide(state, GROUP, rejectAll(GROUP))
    state.shared[GROUP.uuid] = 'Wrong tone'
    reasonsForApply(state, [GROUP])
    expect(state.reasons).toEqual({ '0': '', '1': '', '2': '' })
  })
})

describe('decide', () => {
  it('starts with every change accepted', () => {
    const state = createDecisions([GROUP])
    expect(state.selected).toEqual({ '0': true, '1': true, '2': true })
  })

  // After a manual edit, a text's chunks are one change with a new key.
  it('takes a change that it has not seen before', () => {
    const state = createDecisions([GROUP])
    decide(state, GROUP, rejectAll(GROUP))
    state.shared[GROUP.uuid] = 'Wrong tone'

    const edited: DecisionGroup = { uuid: GROUP.uuid, keys: ['0', 'edited'] }
    decide(state, edited, { edited: true })
    expect(state.selected.edited).toBe(true)
    expect(state.reasons.edited).toBe('')
    expect(state.reasons['0']).toBe('Wrong tone')
    expect(state.single[GROUP.uuid]).toBe(false)
  })
})
