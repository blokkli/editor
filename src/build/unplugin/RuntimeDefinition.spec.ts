import { describe, expect, test } from 'vitest'
import { generateRuntimeArgs } from './RuntimeDefinition'
import { parseTsObject } from '../helpers'
import type { ExtractedDefinition } from '../Collector/Blocks'

/** The arguments as the component's code gets them, evaluated. */
function evaluate(args: string): unknown[] {
  return new Function(`return [${args}]`)()
}

describe('generateRuntimeArgs', () => {
  test("gives a fragment's code the defaults of its texts, without the editor's properties", () => {
    const definition = parseTsObject<ExtractedDefinition>(`{
      name: 'today',
      label: 'Today',
      texts: {
        title: { label: { en: 'Title' }, default: { en: 'Today', de: 'Heute' }, required: true },
        note: { default: "It's \\"quoted\\"" },
      },
    }`).object
    const [key, texts] = evaluate(generateRuntimeArgs(definition))
    expect(key).toMatch(/^today::/)
    expect(texts).toEqual({
      title: { default: { en: 'Today', de: 'Heute' } },
      note: { default: 'It\'s "quoted"' },
    })
  })

  test('gives a fragment without texts, and a block, only the key', () => {
    for (const definition of [
      { name: 'today', label: 'Today' },
      { name: 'today', label: 'Today', texts: {} },
      { bundle: 'text' },
    ] as ExtractedDefinition[]) {
      const args = evaluate(generateRuntimeArgs(definition))
      expect(args).toHaveLength(1)
      expect(typeof args[0]).toBe('string')
    }
  })
})
