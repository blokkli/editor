import { describe, expect, it } from 'vitest'
import type { PageChanges } from '#blokkli/agent/shared/types'
import { mergePageChanges, pageChangesNote } from './pageChangesNote'

const user = (changes: Partial<PageChanges>): PageChanges => ({
  by: 'user',
  made: [],
  undone: [],
  ...changes,
})

describe('the note about changes of the page', () => {
  it('names one change in a sentence', () => {
    expect(
      pageChangesNote(
        user({ made: [{ label: 'Edit', kind: 'edit', uuid: 'p1' }] }),
        'between',
      ),
    ).toBe(
      'The user changed the page since your last response: "Edit" on paragraph p1. What you read of this paragraph before is outdated.',
    )
  })

  it('says so when the change came while the model worked', () => {
    expect(
      pageChangesNote(
        user({ made: [{ label: 'Edit', kind: 'edit', uuid: 'p1' }] }),
        'during',
      ),
    ).toBe(
      'While you were working, the user changed the page: "Edit" on paragraph p1. What you read of this paragraph before is outdated.',
    )
  })

  it('lists several changes', () => {
    expect(
      pageChangesNote(
        user({
          made: [
            { label: 'Edit', kind: 'edit', uuid: 'p1' },
            { label: 'Move', kind: 'move', uuid: 'p2' },
          ],
        }),
        'between',
      ),
    ).toBe(
      [
        'The user changed the page since your last response:',
        '- "Edit" on paragraph p1',
        '- "Move" on paragraph p2',
        'What you read of these paragraphs before is outdated.',
      ].join('\n'),
    )
  })

  it("says when a change's paragraph isn't known", () => {
    expect(
      pageChangesNote(
        user({ made: [{ label: 'Delete', kind: 'delete' }] }),
        'between',
      ),
    ).toBe(
      'The user changed the page since your last response: "Delete" (which paragraph isn\'t known). What you read of the page before may be outdated.',
    )
  })

  it('lists what was undone', () => {
    expect(
      pageChangesNote(
        user({
          made: [{ label: 'Edit', kind: 'edit', uuid: 'p1' }],
          undone: [{ label: 'Add', kind: 'add', uuid: 'p2' }],
        }),
        'between',
      ),
    ).toBe(
      [
        'The user changed the page since your last response:',
        '- "Edit" on paragraph p1',
        '- undone: "Add" on paragraph p2',
        'What you read of these paragraphs before is outdated.',
      ].join('\n'),
    )
    expect(
      pageChangesNote(
        user({ undone: [{ label: 'Add', kind: 'add', uuid: 'p2' }] }),
        'during',
      ),
    ).toBe(
      'While you were working, the user changed the page: undone: "Add" on paragraph p2. What you read of this paragraph before is outdated.',
    )
  })

  it('counts the changes it leaves out', () => {
    const note = pageChangesNote(
      user({
        made: [
          { label: 'Edit', kind: 'edit', uuid: 'p1' },
          { label: 'Edit', kind: 'edit', uuid: 'p2' },
        ],
        omitted: 6,
      }),
      'between',
    )
    expect(note.split('\n').slice(-2)).toEqual([
      '- and 6 more changes',
      'What you read of the page before may be outdated.',
    ])
  })

  it("says that the page's history isn't the one it knew", () => {
    expect(pageChangesNote(user({ rewritten: true }), 'between')).toBe(
      "The user changed the page since your last response, and the page's history no longer shows how: changes were undone and others made, or all of them were published or discarded. What you read of the page before may be outdated.",
    )
  })

  it("doesn't call a change the user's when it isn't known whose it is", () => {
    expect(
      pageChangesNote(
        { by: 'unknown', made: [{ label: 'Edit', uuid: 'p1' }], undone: [] },
        'between',
      ),
    ).toBe(
      'The page has a change that this conversation doesn\'t show: "Edit" on paragraph p1. What you read of this paragraph before is outdated.',
    )
    expect(
      pageChangesNote(
        { by: 'unknown', made: [], undone: [], rewritten: true },
        'between',
      ),
    ).toBe(
      "The page was changed in a way that this conversation doesn't show, and the page's history no longer shows how: changes were undone and others made, or all of them were published or discarded. What you read of the page before may be outdated.",
    )
  })

  it('makes one report of several', () => {
    expect(
      mergePageChanges([
        user({ made: [{ label: 'Edit', uuid: 'p1' }] }),
        user({
          made: [
            { label: 'Edit', uuid: 'p1' },
            { label: 'Move', uuid: 'p2' },
          ],
          undone: [{ label: 'Add', uuid: 'p3' }],
          omitted: 2,
        }),
        { by: 'unknown', made: [], undone: [], rewritten: true },
      ]),
    ).toEqual({
      by: 'unknown',
      made: [
        { label: 'Edit', uuid: 'p1' },
        { label: 'Move', uuid: 'p2' },
      ],
      undone: [{ label: 'Add', uuid: 'p3' }],
      omitted: 2,
      rewritten: true,
    })
    expect(mergePageChanges([])).toBeNull()
  })
})
