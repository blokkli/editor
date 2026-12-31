// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { splitIntoSegments } from '../../helpers/diff'
import {
  groupsFromUnits,
  orderItems,
  unitsFromItems,
  type ApprovalItem,
} from './types'

function makeItem(before: string, after: string): ApprovalItem {
  return {
    id: 0,
    uuid: '4ce7b4f0-da66-4ae6-9378-c47eb7b7158e',
    fieldName: 'text',
    fieldLabel: 'Text',
    value: after,
    segments: splitIntoSegments(before, after, 'markup') ?? undefined,
  }
}

describe('unitsFromItems', () => {
  it('emits a unit for an unsegmented item', () => {
    const item: ApprovalItem = {
      id: 0,
      uuid: 'uuid',
      fieldName: 'text',
      fieldLabel: 'Text',
      value: 'New',
    }
    expect(unitsFromItems([item])).toHaveLength(1)
  })

  it('emits only units for changed segments', () => {
    const item = makeItem(
      '<p>Same</p><p>Old</p>',
      '<p>Same</p><p>New</p>',
      // The unchanged first <p> is context, not a choice.
    )
    const units = unitsFromItems([item])
    expect(units).toHaveLength(1)
    expect(units[0]!.kind).toBe('segment')
  })

  // Repro for the reported bug: the agent proposed a value whose only
  // difference to the current field value is an added style attribute on the
  // <p>. The values differ, so update_text_fields keeps the item and mounts
  // DiffApproval — but no unit is produced for it, `currentUnit` stays null
  // and the approval toolbar never renders, leaving the tool call stuck.
  it('emits a unit when the only change is an attribute on a matched block', () => {
    const item = makeItem(
      '<p>Search for blocks, existing content or media in your CMS or DAM and place them right away as blocks on your page.&nbsp;<br>&nbsp;</p>',
      '<p style="background-color: red;">Search for blocks, existing content or media in your CMS or DAM and place them right away as blocks on your page.&nbsp;<br>&nbsp;</p>',
    )
    // The proposed value is a real change, so the user must get an
    // accept/reject unit for it.
    expect(unitsFromItems([item])).toHaveLength(1)
  })
})

const BLOCK_A = '4ce7b4f0-da66-4ae6-9378-c47eb7b7158e'
const BLOCK_B = '8b1f2c33-5d47-4a91-bc02-1e6a7f9d4c58'
const HOST = 'ff0a1b22-3c44-4d55-8e66-7f8899aabbcc'

/** A plain, unsegmented item — the shape both translation flows produce. */
function plainItem(id: number, uuid: string, fieldName: string): ApprovalItem {
  return {
    id,
    uuid,
    fieldName,
    fieldLabel: fieldName,
    value: `new ${fieldName}`,
  }
}

/** A segmented item with `count` changed top-level blocks. */
function segmentedItem(id: number, uuid: string, count: number): ApprovalItem {
  const before = Array.from(
    { length: count },
    (_, i) => `<p>Old ${i}</p>`,
  ).join('')
  const after = Array.from({ length: count }, (_, i) => `<p>New ${i}</p>`).join(
    '',
  )
  return {
    id,
    uuid,
    fieldName: 'text',
    fieldLabel: 'Text',
    value: after,
    segments: splitIntoSegments(before, after, 'markup') ?? undefined,
  }
}

function idsOf(items: ApprovalItem[]): number[] {
  return items.map((item) => item.id)
}

describe('orderItems', () => {
  const noPosition = () => null

  it("puts the page's own fields first, then the blocks in the page's order", () => {
    const items = [
      plainItem(0, BLOCK_B, 'title'),
      plainItem(1, HOST, 'title'),
      plainItem(2, BLOCK_A, 'title'),
      plainItem(3, BLOCK_B, 'lead'),
    ]
    const ordered = orderItems(items, [HOST, BLOCK_A, BLOCK_B], noPosition)
    expect(idsOf(ordered)).toEqual([1, 2, 0, 3])
  })

  // An item of a block that the page's fields don't have is still applied, so
  // it has to be in the list.
  it("keeps an item whose block the order doesn't know, at the end", () => {
    const items = [
      plainItem(0, 'unknown', 'title'),
      plainItem(1, BLOCK_A, 'title'),
    ]
    const ordered = orderItems(items, [HOST, BLOCK_A], noPosition)
    expect(idsOf(ordered)).toEqual([1, 0])
  })

  it("orders a block's fields by where they are drawn", () => {
    const items = [plainItem(0, HOST, 'lead'), plainItem(1, HOST, 'title')]
    const positions: Record<number, { x: number; y: number }> = {
      0: { x: 0, y: 200 },
      1: { x: 0, y: 50 },
    }
    const ordered = orderItems(
      items,
      [HOST],
      (item) => positions[item.id] ?? null,
    )
    expect(idsOf(ordered)).toEqual([1, 0])
  })

  it('orders fields on one line from left to right', () => {
    const items = [plainItem(0, HOST, 'right'), plainItem(1, HOST, 'left')]
    const positions: Record<number, { x: number; y: number }> = {
      0: { x: 400, y: 50 },
      1: { x: 0, y: 50 },
    }
    const ordered = orderItems(
      items,
      [HOST],
      (item) => positions[item.id] ?? null,
    )
    expect(idsOf(ordered)).toEqual([1, 0])
  })

  // A field that nothing draws has no position: it stays where the input has
  // it, and the drawn ones are ordered among themselves around it.
  it('leaves a field without a position at its place in the input', () => {
    const items = [
      plainItem(0, BLOCK_A, 'text'),
      plainItem(1, BLOCK_A, 'lead'),
      plainItem(2, BLOCK_A, 'title'),
    ]
    const positions: Record<number, { x: number; y: number }> = {
      0: { x: 0, y: 300 },
      2: { x: 0, y: 10 },
    }
    const ordered = orderItems(
      items,
      [BLOCK_A],
      (item) => positions[item.id] ?? null,
    )
    expect(idsOf(ordered)).toEqual([2, 1, 0])
  })
})

describe('groupsFromUnits', () => {
  it('makes one group per block, in the order of the units', () => {
    const units = unitsFromItems([
      plainItem(0, HOST, 'title'),
      plainItem(1, HOST, 'lead'),
      plainItem(2, BLOCK_A, 'title'),
      plainItem(3, BLOCK_B, 'title'),
    ])
    const groups = groupsFromUnits(units)
    expect(groups.map((group) => group.uuid)).toEqual([HOST, BLOCK_A, BLOCK_B])
    expect(groups.map((group) => group.units.length)).toEqual([2, 1, 1])
  })

  it('has every changed chunk of a text as a unit of its own', () => {
    const units = unitsFromItems([
      plainItem(0, BLOCK_A, 'title'),
      segmentedItem(1, BLOCK_A, 3),
    ])
    const groups = groupsFromUnits(units)
    expect(groups).toHaveLength(1)
    expect(groups[0]!.units.map((unit) => unit.key)).toEqual([
      '0',
      '1:0',
      '1:1',
      '1:2',
    ])
  })

  it('makes no group for an item without a changed chunk', () => {
    const same = '<p>Same</p>'
    const item: ApprovalItem = {
      id: 0,
      uuid: BLOCK_A,
      fieldName: 'text',
      fieldLabel: 'Text',
      value: same,
      segments: splitIntoSegments(same, same, 'markup') ?? undefined,
    }
    expect(groupsFromUnits(unitsFromItems([item]))).toEqual([])
  })
})
