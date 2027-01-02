import type { AtomicSegment, Segment } from '#blokkli/editor/helpers/diff'
import { flattenSegments } from '#blokkli/editor/helpers/diff'

export type ApprovalItem = {
  id: number
  uuid: string
  fieldName: string
  fieldLabel: string
  /**
   * The fully-accepted value for the field. When `segments` is present this is
   * still the canonical "all accepted" value (`reassembleValue(segments, {})`),
   * kept for tools that don't care about chunk-level acceptance.
   */
  value: string
  /**
   * Two-level segmentation of the rewrite: top-level blocks plus one-level
   * recursion into <ul>/<ol> for per-<li> toggles. When absent the field is
   * treated as a single all-or-nothing unit.
   */
  segments?: Segment[]
}

/**
 * One thing the user can accept or reject from the keyboard or a click.
 * For unsegmented items there's one whole-field unit; for segmented items
 * there's one unit per atomic, *changed* segment.
 */
export type ApprovalUnit =
  | {
      kind: 'whole'
      key: string
      item: ApprovalItem
    }
  | {
      kind: 'segment'
      key: string
      item: ApprovalItem
      segment: AtomicSegment
    }

/** Payload emitted by DiffApproval's `apply` event. */
export type DiffApplyPayload = {
  /**
   * Acceptance keyed by unit. For unsegmented items the key is the
   * stringified item id; for segmented items it's `${itemId}:${segmentId}`.
   */
  selected: Record<string, boolean>
  reasons: Record<string, string>
  /**
   * Values the user manually revised before applying, keyed by stringified
   * item id. An edited item always resolves as a single whole-field unit,
   * regardless of any segments it originally had.
   */
  edited: Record<string, string>
}

/**
 * The changes of one block, or of the page itself: a box of the approval's list.
 */
export type ApprovalGroup = {
  /** The block's uuid, or the host entity's. */
  uuid: string
  /** Its changes in the list's order. Never empty. */
  units: ApprovalUnit[]
}

/**
 * Expand items into their toggle units. Unchanged segments inside a list are
 * skipped — they're context, not choices.
 */
export function unitsFromItems(items: ApprovalItem[]): ApprovalUnit[] {
  const units: ApprovalUnit[] = []
  for (const item of items) {
    if (item.segments) {
      const atoms = flattenSegments(item.segments).filter((s) => s.changed)
      for (const segment of atoms) {
        units.push({
          kind: 'segment',
          key: `${item.id}:${segment.id}`,
          item,
          segment,
        })
      }
    } else {
      units.push({ kind: 'whole', key: String(item.id), item })
    }
  }
  return units
}

/**
 * The items in the order of the approval's list: the page's own first, then
 * each block's in the page's order (`order`: the uuids of the host entity and
 * of its blocks, as the document has them). Not by where a block is drawn: a
 * block that the page doesn't show is drawn nowhere.
 *
 * A block's fields are ordered by where they are drawn, top to bottom and left
 * to right. A field that nothing draws has no position and stays at its place
 * in the input, with the drawn ones ordered around it.
 *
 * An item whose block the order doesn't have comes last: it is applied like
 * any other, so it has to be listed.
 */
export function orderItems(
  items: ApprovalItem[],
  order: string[],
  positionOf: (item: ApprovalItem) => { x: number; y: number } | null,
): ApprovalItem[] {
  const byUuid = new Map<string, ApprovalItem[]>()
  for (const item of items) {
    const list = byUuid.get(item.uuid)
    if (list) {
      list.push(item)
    } else {
      byUuid.set(item.uuid, [item])
    }
  }

  const rank = (uuid: string) => {
    const index = order.indexOf(uuid)
    return index === -1 ? Number.POSITIVE_INFINITY : index
  }

  // Stable: the blocks that the order doesn't have keep the input's order.
  const uuids = [...byUuid.keys()].sort((a, b) => {
    const [rankA, rankB] = [rank(a), rank(b)]
    return rankA === rankB ? 0 : rankA - rankB
  })

  return uuids.flatMap((uuid) => byPosition(byUuid.get(uuid)!, positionOf))
}

function byPosition(
  items: ApprovalItem[],
  positionOf: (item: ApprovalItem) => { x: number; y: number } | null,
): ApprovalItem[] {
  const drawn = items
    .map((item) => ({ item, position: positionOf(item) }))
    .filter(
      (entry): entry is { item: ApprovalItem; position: Position } =>
        entry.position !== null,
    )
  const drawnItems = new Set(drawn.map((entry) => entry.item))
  const sorted = [...drawn]
    .sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x)
    .map((entry) => entry.item)

  let next = 0
  return items.map((item) => (drawnItems.has(item) ? sorted[next++]! : item))
}

type Position = { x: number; y: number }

/**
 * The units by block, in the units' order: a group is where its first unit is.
 */
export function groupsFromUnits(units: ApprovalUnit[]): ApprovalGroup[] {
  const groups = new Map<string, ApprovalGroup>()
  for (const unit of units) {
    const group = groups.get(unit.item.uuid)
    if (group) {
      group.units.push(unit)
    } else {
      groups.set(unit.item.uuid, { uuid: unit.item.uuid, units: [unit] })
    }
  }
  return [...groups.values()]
}

/** Inline style placing a rectangle on the canvas overlay. */
export type HighlightRect = {
  width: string
  height: string
  transform: string
}
