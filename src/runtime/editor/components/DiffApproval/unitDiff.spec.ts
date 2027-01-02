// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { splitIntoSegments } from '../../helpers/diff'
import { unitsFromItems, type ApprovalItem, type ApprovalUnit } from './types'
import { unitDiff } from './unitDiff'

function wholeUnit(value: string): ApprovalUnit {
  const item: ApprovalItem = {
    id: 0,
    uuid: 'block',
    fieldName: 'title',
    fieldLabel: 'Title',
    value,
  }
  return unitsFromItems([item])[0]!
}

function chunkUnits(before: string, after: string): ApprovalUnit[] {
  const item: ApprovalItem = {
    id: 0,
    uuid: 'block',
    fieldName: 'text',
    fieldLabel: 'Text',
    value: after,
    segments: splitIntoSegments(before, after, 'markup') ?? undefined,
  }
  return unitsFromItems([item])
}

const PLAIN = { fieldType: 'plain', insertionsOnly: false } as const
const MARKUP = { fieldType: 'markup', insertionsOnly: false } as const

describe('unitDiff of a whole field', () => {
  it('marks what goes and what comes', () => {
    const { html } = unitDiff(wholeUnit('The new title'), {
      ...PLAIN,
      original: 'The old title',
    })
    expect(html).toContain('<del')
    expect(html).toContain('old')
    expect(html).toContain('<ins')
    expect(html).toContain('new')
  })

  // A plain field's value is text: markup in it is shown, never rendered.
  it("shows a plain field's markup as text", () => {
    const { html } = unitDiff(wholeUnit('<img src=x onerror=alert(1)>'), {
      ...PLAIN,
      original: '',
    })
    expect(html).not.toContain('<img')
    expect(html).toContain('&lt;img')
  })

  it('shows a new text as one insertion when told to', () => {
    const { html } = unitDiff(wholeUnit('Le nouveau titre'), {
      fieldType: 'plain',
      insertionsOnly: true,
      original: 'The old title',
    })
    expect(html).toBe('<ins>Le nouveau titre</ins>')
  })
})

describe('unitDiff of a chunk', () => {
  it("diffs a changed paragraph's words, without its own tags", () => {
    const [unit] = chunkUnits('<p>The old words</p>', '<p>The new words</p>')
    const { html, formattingOnly } = unitDiff(unit!, {
      ...MARKUP,
      original: '',
    })
    expect(html).not.toContain('<p')
    expect(html).toContain('<del')
    expect(html).toContain('<ins')
    expect(formattingOnly).toBe(false)
  })

  it('shows a new chunk as an insertion and a removed one as a deletion', () => {
    const [added] = chunkUnits('<p>A</p>', '<p>A</p><h2>New</h2>')
    expect(unitDiff(added!, { ...MARKUP, original: '' }).html).toBe(
      '<ins>New</ins>',
    )
    const [removed] = chunkUnits('<p>A</p><h2>Old</h2>', '<p>A</p>')
    expect(unitDiff(removed!, { ...MARKUP, original: '' }).html).toBe(
      '<del>Old</del>',
    )
  })

  it('shows a changed chunk as one insertion when told to', () => {
    const [unit] = chunkUnits('<p>The old words</p>', '<p>Les mots</p>')
    const { html } = unitDiff(unit!, {
      fieldType: 'markup',
      insertionsOnly: true,
      original: '',
    })
    expect(html).toBe('<ins>Les mots</ins>')
  })

  // Rows of a table outside a table are dropped by the browser.
  it("keeps a table's own tags", () => {
    const [unit] = chunkUnits(
      '<table><tbody><tr><td>Old</td></tr></tbody></table>',
      '<table><tbody><tr><td>New</td></tr></tbody></table>',
    )
    const { html } = unitDiff(unit!, { ...MARKUP, original: '' })
    expect(html.startsWith('<table>')).toBe(true)
    expect(html.endsWith('</table>')).toBe(true)
    const parsed = document.createElement('div')
    parsed.innerHTML = html
    expect(parsed.querySelector('td')?.textContent).toContain('New')
  })

  it('wraps a new table as a whole', () => {
    const [unit] = chunkUnits(
      '<p>A</p>',
      '<p>A</p><table><tbody><tr><td>New</td></tr></tbody></table>',
    )
    const { html } = unitDiff(unit!, { ...MARKUP, original: '' })
    expect(html.startsWith('<ins><table>')).toBe(true)
  })

  // Nothing of the text changes, so there is nothing to mark.
  it('says when only the formatting changes', () => {
    const [unit] = chunkUnits('<p>Same</p>', '<p class="lead">Same</p>')
    const { html, formattingOnly } = unitDiff(unit!, {
      ...MARKUP,
      original: '',
    })
    expect(formattingOnly).toBe(true)
    expect(html).toBe('Same')
  })
})
