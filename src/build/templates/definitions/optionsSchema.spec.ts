import { describe, expect, test } from 'vitest'
import { buildOptionsSchema } from './optionsSchema'
import type { ExtractedDefinition } from '../../Collector/Blocks'

const settings = {
  globalOptions: {
    spacing: { type: 'radios', label: 'Spacing', options: { s: 'Small' } },
  },
  defaultLanguage: 'en',
}

function build(definitions: unknown[]) {
  return buildOptionsSchema(definitions as ExtractedDefinition[], settings)
}

describe('buildOptionsSchema', () => {
  test('gives the options by bundle, with their global options, under a version', () => {
    expect(
      build([
        {
          bundle: 'text',
          options: { align: { type: 'checkbox', label: 'Align' } },
          globalOptions: ['spacing'],
        },
        { bundle: 'image' },
      ]),
    ).toEqual({
      version: 2,
      bundles: {
        image: {},
        text: {
          align: { type: 'checkbox', label: { en: 'Align' } },
          spacing: {
            type: 'radios',
            label: { en: 'Spacing' },
            options: { s: { label: { en: 'Small' } } },
          },
        },
      },
      fragments: {},
    })
  })

  test("gives each fragment's texts: role, label per language, required and default", () => {
    const schema = build([
      {
        name: 'today',
        label: 'Today',
        texts: {
          title: {
            label: 'Title',
            default: { de: 'Heute', en: 'Today' },
            required: true,
          },
          intro: { default: '<p>Intro</p>', markup: true },
        },
      },
      { name: 'plain', label: 'Without texts' },
    ])
    expect(schema.bundles).toEqual({})
    expect(schema.fragments).toEqual({
      plain: { texts: {} },
      today: {
        texts: {
          // A default as a string is the same in every language.
          intro: { role: 'markup', required: false, default: '<p>Intro</p>' },
          title: {
            role: 'plain',
            label: { en: 'Title' },
            required: true,
            default: { de: 'Heute', en: 'Today' },
          },
        },
      },
    })
    // Fragments by name; their texts in the definition's order, which
    // Drupal's form shows.
    expect(Object.keys(schema.fragments)).toEqual(['plain', 'today'])
    expect(Object.keys(schema.fragments.today.texts)).toEqual([
      'title',
      'intro',
    ])
  })

  test("doesn't mistake a fragment for a bundle", () => {
    const schema = build([{ name: 'text', label: 'Text' }, null])
    expect(schema.bundles).toEqual({})
    expect(Object.keys(schema.fragments)).toEqual(['text'])
  })
})
