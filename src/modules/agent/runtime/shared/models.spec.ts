import { describe, expect, it } from 'vitest'
import { getDefaultModel, takesImages } from './models'
import type { AgentModelDefinition } from './types'

const model = (
  name: string,
  extra: Partial<AgentModelDefinition> = {},
): AgentModelDefinition => ({ name, label: name, ...extra })

describe('getDefaultModel', () => {
  it('returns the model flagged isDefault', () => {
    const models = [model('a'), model('b', { isDefault: true }), model('c')]
    expect(getDefaultModel(models)?.name).toBe('b')
  })

  it('falls back to the first model when none is flagged', () => {
    const models = [model('a'), model('b')]
    expect(getDefaultModel(models)?.name).toBe('a')
  })

  it('returns undefined for an empty list', () => {
    expect(getDefaultModel([])).toBeUndefined()
  })
})

describe('takesImages', () => {
  it('is true for a model that the project says nothing about', () => {
    expect(takesImages([model('a')])).toBe(true)
  })

  it("follows the conversations' model, not another one", () => {
    const small = model('small', { images: false })
    const large = model('large', { isDefault: true })
    expect(takesImages([small, large])).toBe(true)
    expect(takesImages([large, small])).toBe(true)
    expect(takesImages([small])).toBe(false)
  })
})
