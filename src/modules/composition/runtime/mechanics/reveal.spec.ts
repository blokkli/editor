import { describe, it, expect } from 'vitest'
import { holderIndex } from './reveal'

/** An element that holds the given nodes. */
function holding(...nodes: Node[]) {
  return { contains: (node: Node | null) => !!node && nodes.includes(node) }
}

describe('holderIndex', () => {
  const target = {} as Node

  it('is the index of the element that holds the target', () => {
    expect(holderIndex([holding(), holding(target), holding()], target)).toBe(1)
  })

  it('is the first when several hold it, -1 when none does', () => {
    expect(holderIndex([holding(target), holding(target)], target)).toBe(0)
    expect(holderIndex([holding(), holding()], target)).toBe(-1)
    expect(holderIndex([], target)).toBe(-1)
  })
})
