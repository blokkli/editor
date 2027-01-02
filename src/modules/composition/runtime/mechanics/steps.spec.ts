import { describe, it, expect } from 'vitest'
import { activeStep, lineMargins, visualStep } from './steps'

describe('visualStep', () => {
  it('reads a whole number below the count', () => {
    expect(visualStep('2', 6)).toBe(2)
    expect(visualStep(' 0', 6)).toBe(0)
  })

  it('is null for no value, another value, or a step there is not', () => {
    expect(visualStep('', 6)).toBeNull()
    expect(visualStep('1.5', 6)).toBeNull()
    expect(visualStep('-1', 6)).toBeNull()
    expect(visualStep('calc(1 + 1)', 6)).toBeNull()
    expect(visualStep('6', 6)).toBeNull()
  })
})

describe('activeStep', () => {
  it('is the last step whose top is at or above the line', () => {
    expect(activeStep([-300, -10, 200], 100)).toBe(1)
    expect(activeStep([-300, 100, 200], 100)).toBe(1)
  })

  it('is the first before any step reaches the line, the last after all', () => {
    expect(activeStep([300, 600], 100)).toBe(0)
    expect(activeStep([-900, -600], 100)).toBe(1)
  })

  it('skips steps without a box, and keeps the state when none has one', () => {
    expect(activeStep([-300, null, 200], 100)).toBe(0)
    expect(activeStep([null, 300], 100)).toBe(1)
    expect(activeStep([null, null], 100)).toBeNull()
    expect(activeStep([], 100)).toBeNull()
  })
})

describe('lineMargins', () => {
  it('gives a root of no height at the line, in whole percentages', () => {
    expect(lineMargins(0.5)).toEqual({ top: 50, margin: '-50% 0px -50% 0px' })
    expect(lineMargins(0.7)).toEqual({ top: 70, margin: '-70% 0px -30% 0px' })
    expect(lineMargins(0.333)).toEqual({
      top: 33,
      margin: '-33% 0px -67% 0px',
    })
    expect(lineMargins(2).top).toBe(100)
  })
})
