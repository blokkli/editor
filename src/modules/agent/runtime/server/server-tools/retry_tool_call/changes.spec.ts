import { describe, it, expect } from 'vitest'
import { changedInput } from './changes'

const SOURCE = `<section class="hero">
  <h2>{{ texts.title }}</h2>
  <p class="lead">{{ texts.lead }}</p>
</section>
<style>
.hero { background-image: url(/themes/lake.jpg); }
.lead { color: var(--color-text); }
</style>`

/** A refused call's input. */
const input = () => ({
  parent: { uuid: 'p1', field: 'field_paragraphs' },
  source: SOURCE,
  texts: { title: 'Trams', lead: 'Every ten minutes.' },
  paragraphs: [{ key: 'image', bundle: 'image' }],
  version: 4711,
})

describe('changedInput', () => {
  it('is the input itself without changes', () => {
    expect(changedInput(input(), {})).toEqual({ input: input() })
    expect(changedInput(input(), { set: {}, edits: [] })).toEqual({
      input: input(),
    })
  })

  it('never changes the input it was given', () => {
    const refused = input()
    const changed = changedInput(refused, {
      set: { 'texts.title': 'Buses', 'paragraphs.0.bundle': 'video' },
      edits: [{ path: 'source', old_string: '<h2>', new_string: '<h3>' }],
    })
    expect('input' in changed).toBe(true)
    expect(refused).toEqual(input())
  })

  describe('set', () => {
    it('replaces a property', () => {
      expect(changedInput(input(), { set: { version: 'a1b2' } })).toEqual({
        input: { ...input(), version: 'a1b2' },
      })
    })

    it('replaces a property of a property, by its path', () => {
      expect(
        changedInput(input(), {
          set: { 'parent.field': 'field_aside', 'texts.title': 'Buses' },
        }),
      ).toEqual({
        input: {
          ...input(),
          parent: { uuid: 'p1', field: 'field_aside' },
          texts: { title: 'Buses', lead: 'Every ten minutes.' },
        },
      })
    })

    it("adds a property that isn't there yet", () => {
      expect(
        changedInput(input(), {
          set: { 'texts.more': 'More', options: { frame: 'wide' } },
        }),
      ).toEqual({
        input: {
          ...input(),
          texts: { title: 'Trams', lead: 'Every ten minutes.', more: 'More' },
          options: { frame: 'wide' },
        },
      })
    })

    it('adds the properties on the way to it', () => {
      expect(
        changedInput(
          { uuid: 'p1' },
          { set: { 'options.frame.width': 'wide' } },
        ),
      ).toEqual({
        input: { uuid: 'p1', options: { frame: { width: 'wide' } } },
      })
    })

    it("takes an item of a list by its number, and adds one at the list's end", () => {
      expect(
        changedInput(input(), {
          set: {
            'paragraphs.0.bundle': 'video',
            'paragraphs.1': { key: 'more', bundle: 'link' },
          },
        }),
      ).toEqual({
        input: {
          ...input(),
          paragraphs: [
            { key: 'image', bundle: 'video' },
            { key: 'more', bundle: 'link' },
          ],
        },
      })
    })

    it('refuses a path through something that has no properties', () => {
      expect(changedInput(input(), { set: { 'version.major': 4 } })).toEqual({
        error:
          'set "version.major": "version" of the refused input has no properties. Replace "version" as a whole.',
      })
      expect(changedInput(input(), { set: { 'source.0': '<' } })).toEqual({
        error:
          'set "source.0": "source" of the refused input has no properties. Replace "source" as a whole.',
      })
    })

    it("refuses a path through a list's item that has no properties", () => {
      expect(
        changedInput(
          { ...input(), tags: ['news'] },
          { set: { 'tags.0.label': 'News' } },
        ),
      ).toEqual({
        error:
          'set "tags.0.label": "tags.0" of the refused input has no properties. Replace "tags.0" as a whole.',
      })
    })

    it('refuses an item that a list has no place for', () => {
      expect(
        changedInput(input(), { set: { 'paragraphs.first.bundle': 'video' } }),
      ).toEqual({
        error:
          'set "paragraphs.first.bundle": "paragraphs" of the refused input is a list of 1: give an item by its number, from 0.',
      })
      expect(changedInput(input(), { set: { 'paragraphs.3': {} } })).toEqual({
        error:
          'set "paragraphs.3": "paragraphs" of the refused input is a list of 1: give an item by its number, from 0.',
      })
    })

    it('takes only digits as the number of an item', () => {
      // Each of them is a number to JavaScript: 0, 1 and 0.
      for (const name of ['0x0', '1e0', '0 ']) {
        expect(
          changedInput(input(), { set: { [`paragraphs.${name}`]: {} } }),
        ).toEqual({
          error: `set "paragraphs.${name}": "paragraphs" of the refused input is a list of 1: give an item by its number, from 0.`,
        })
      }
    })

    it('adds a property by a name that every object inherits', () => {
      expect(
        changedInput(input(), { set: { 'texts.toString.short': 'Trams' } }),
      ).toEqual({
        input: {
          ...input(),
          texts: { ...input().texts, toString: { short: 'Trams' } },
        },
      })
    })

    it("refuses what isn't a path", () => {
      for (const path of ['', 'texts.', '.texts', 'texts..title']) {
        expect(changedInput(input(), { set: { [path]: 1 } })).toEqual({
          error: `set "${path}": a path is property names joined by ".".`,
        })
      }
    })

    it("never reaches an object's prototype", () => {
      for (const path of [
        '__proto__.polluted',
        'texts.__proto__.polluted',
        'constructor.prototype.polluted',
        'texts.constructor',
      ]) {
        expect(changedInput(input(), { set: { [path]: true } })).toEqual({
          error: `set "${path}": a path is property names joined by ".".`,
        })
      }
      expect(({} as Record<string, unknown>).polluted).toBeUndefined()
      // A property of that name that the input has is no way in either.
      const own = JSON.parse('{"__proto__":{"a":1}}')
      expect(changedInput(own, { set: { '__proto__.a': 2 } })).toHaveProperty(
        'error',
      )
    })

    it('names every path that is wrong', () => {
      expect(
        changedInput(input(), { set: { 'version.major': 4, 'a..b': 1 } }),
      ).toEqual({
        error: [
          'set "version.major": "version" of the refused input has no properties. Replace "version" as a whole.',
          'set "a..b": a path is property names joined by ".".',
        ].join('\n'),
      })
    })
  })

  describe('edits', () => {
    it('replace text inside a string property', () => {
      expect(
        changedInput(input(), {
          edits: [
            {
              path: 'source',
              old_string: 'background-image: url(/themes/lake.jpg); ',
              new_string: '',
            },
            {
              path: 'source',
              old_string: '.hero { }',
              new_string: '.hero { padding: var(--space-m); }',
            },
            { path: 'texts.lead', old_string: 'ten', new_string: 'five' },
          ],
        }),
      ).toEqual({
        input: {
          ...input(),
          source: SOURCE.replace(
            '.hero { background-image: url(/themes/lake.jpg); }',
            '.hero { padding: var(--space-m); }',
          ),
          texts: { title: 'Trams', lead: 'Every five minutes.' },
        },
      })
    })

    it('replace every occurrence with replace_all', () => {
      const changed = changedInput(input(), {
        edits: [
          {
            path: 'source',
            old_string: 'lead',
            new_string: 'intro',
            replace_all: true,
          },
        ],
      })
      expect(changed).toEqual({
        input: { ...input(), source: SOURCE.replaceAll('lead', 'intro') },
      })
    })

    it('apply after set, to what it left', () => {
      expect(
        changedInput(input(), {
          set: { 'texts.lead': 'Every hour.' },
          edits: [
            { path: 'texts.lead', old_string: 'hour', new_string: 'minute' },
          ],
        }),
      ).toMatchObject({ input: { texts: { lead: 'Every minute.' } } })
    })

    it('say which of them do not apply, by their number in the call', () => {
      expect(
        changedInput(input(), {
          edits: [
            { path: 'source', old_string: '<h3>', new_string: '<h2>' },
            { path: 'texts.lead', old_string: 'ten', new_string: 'five' },
            { path: 'source', old_string: 'lead', new_string: 'intro' },
          ],
        }),
      ).toEqual({
        error: [
          "Nothing was changed: 2 of 3 edits don't apply. Fix them and send all the edits again.",
          '- Edit 1: old_string was not found.',
          '- Edit 3: old_string occurs 3 times.',
          'Not found: copy the text exactly from the refused call, whitespace included.',
          'Several times: add more of the surrounding text so that it occurs once, or set replace_all.',
        ].join('\n'),
      })
      expect(
        changedInput(input(), {
          edits: [{ path: 'source', old_string: '<h3>', new_string: '<h2>' }],
        }),
      ).toEqual({
        error:
          'Nothing was changed: old_string was not found. Copy the text exactly from the refused call, whitespace included.',
      })
    })

    it('name those that do not apply in the order of the call', () => {
      expect(
        changedInput(input(), {
          edits: [
            { path: 'source', old_string: '<h3>', new_string: '<h2>' },
            { path: 'texts.lead', old_string: 'five', new_string: 'ten' },
            { path: 'source', old_string: '<h4>', new_string: '<h2>' },
          ],
        }),
      ).toEqual({
        error: [
          "Nothing was changed: 3 of 3 edits don't apply. Fix them and send all the edits again.",
          '- Edit 1: old_string was not found.',
          '- Edit 2: old_string was not found.',
          '- Edit 3: old_string was not found.',
          'Not found: copy the text exactly from the refused call, whitespace included. The edits apply in order, so the text may be in a part that an edit before it changed.',
        ].join('\n'),
      })
    })

    it('find no text under a name that every object inherits', () => {
      expect(
        changedInput(input(), {
          edits: [{ path: 'texts.toString', old_string: 'a', new_string: 'b' }],
        }),
      ).toEqual({
        error:
          'edits "texts.toString": the refused input has no "texts.toString". Add it with set.',
      })
    })

    it('refuse a path that has no text', () => {
      expect(
        changedInput(input(), {
          edits: [
            { path: 'version', old_string: '47', new_string: '48' },
            { path: 'texts.more', old_string: 'a', new_string: 'b' },
            { path: 'texts..more', old_string: 'a', new_string: 'b' },
          ],
        }),
      ).toEqual({
        error: [
          'edits "version": "version" of the refused input is not text. Replace it with set.',
          'edits "texts.more": the refused input has no "texts.more". Add it with set.',
          'edits "texts..more": a path is property names joined by ".".',
        ].join('\n'),
      })
    })

    it('change nothing when one of them does not apply', () => {
      const refused = input()
      const changed = changedInput(refused, {
        set: { version: 'a1b2' },
        edits: [{ path: 'source', old_string: '<h3>', new_string: '<h2>' }],
      })
      expect(changed).toHaveProperty('error')
      expect(refused).toEqual(input())
    })
  })
})
