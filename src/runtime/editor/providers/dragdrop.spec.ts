import { describe, expect, it } from 'vitest'
import dragdropProvider from './dragdrop'
import type { DropArea } from '../types/ui'

function area(id: string, label: string): DropArea {
  return { id, label, element: {} as HTMLElement, onDrop: () => {} }
}

describe('getDropAreas', () => {
  it('gives the areas of a field shown in several places an ID each', () => {
    const dragdrop = dragdropProvider()
    dragdrop.addDropArea(() => [
      area('media', 'first'),
      area('link', 'link'),
      area('media', 'second'),
    ])
    dragdrop.addDropArea(() => undefined)
    dragdrop.addDropArea(() => area('media', 'third'))

    expect(dragdrop.getDropAreas([]).map((v) => [v.id, v.label])).toEqual([
      ['media', 'first'],
      ['link', 'link'],
      ['media#2', 'second'],
      ['media#3', 'third'],
    ])
  })
})
