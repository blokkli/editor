/** A field of blocks, as the page's state has it. */
export type WalkedField = {
  /** The entity that has the field: a block, or the host. */
  entityUuid: string
  name: string
  list: Array<{ uuid: string }>
}

/** Where a block is on the page. */
export type BlockPlace = {
  /** The entity whose field has the block: a block, or the host. */
  parentUuid: string
  /** Its place among the field's blocks, from 1. */
  position: number
  /** How many blocks the field has. */
  count: number
  /**
   * The outermost block around it, or the block itself, that its field doesn't
   * show: a field in proxy mode (a slider) shows one of its blocks, and each
   * other one has a page in the field's band. Null for a block whose fields
   * all show it.
   */
  notShownIn: string | null
}

/**
 * Which of its blocks a field shows: one, for a field in proxy mode, and
 * nothing (`undefined`) for a field that shows all of them.
 */
export type ShownOf = (
  entityUuid: string,
  fieldName: string,
  uuids: string[],
) => string | undefined

/**
 * Walk the page's fields from the host entity.
 *
 * `shownOf` says which block a field in proxy mode shows, and nothing
 * (`undefined`) for a field that shows all of its blocks.
 *
 * Returns the uuids of the host and its blocks in the document's order, and
 * each block's place. A block that the host's fields don't lead to has none.
 */
export function walkPage(
  hostUuid: string,
  fields: WalkedField[],
  shownOf: ShownOf,
): { order: string[]; places: Map<string, BlockPlace> } {
  const fieldsOf = new Map<string, WalkedField[]>()
  for (const field of fields) {
    const list = fieldsOf.get(field.entityUuid)
    if (list) {
      list.push(field)
    } else {
      fieldsOf.set(field.entityUuid, [field])
    }
  }

  const order: string[] = [hostUuid]
  const places = new Map<string, BlockPlace>()

  function walk(entityUuid: string, notShownIn: string | null) {
    for (const field of fieldsOf.get(entityUuid) ?? []) {
      const uuids = field.list.map((item) => item.uuid)
      const shown = shownOf(entityUuid, field.name, uuids)
      uuids.forEach((uuid, index) => {
        // A block is in one field. This also keeps a broken state from
        // walking in circles.
        if (places.has(uuid) || uuid === hostUuid) {
          return
        }
        const outermost =
          notShownIn ?? (shown !== undefined && shown !== uuid ? uuid : null)
        places.set(uuid, {
          parentUuid: entityUuid,
          position: index + 1,
          count: uuids.length,
          notShownIn: outermost,
        })
        order.push(uuid)
        walk(uuid, outermost)
      })
    }
  }

  walk(hostUuid, null)

  return { order, places }
}

/**
 * The block and the blocks around it, innermost first. Empty for the host and
 * for a block without a place.
 */
export function pathOf(
  places: Map<string, BlockPlace>,
  uuid: string,
): string[] {
  const path: string[] = []
  let current: string | undefined = uuid
  // A block is in one field: the way up ends at the host, which has no place.
  while (current && places.has(current) && !path.includes(current)) {
    path.push(current)
    current = places.get(current)?.parentUuid
  }
  return path
}

/**
 * What the fields show once the blocks of `path` are shown: a field in proxy
 * mode shows the path's block that it has, and every other field what it
 * shows now.
 *
 * A field inside a block that isn't shown isn't rendered, so `shownOf` can't
 * say that it is in proxy mode: it counts as showing all of its blocks. A walk
 * with the result therefore names every block that the show changes, and may
 * name more.
 */
export function shownWithPath(shownOf: ShownOf, path: string[]): ShownOf {
  return (entityUuid, fieldName, uuids) => {
    const shown = shownOf(entityUuid, fieldName, uuids)
    if (shown === undefined) {
      return undefined
    }
    return uuids.find((uuid) => path.includes(uuid)) ?? shown
  }
}

/**
 * The blocks that one walk says are shown and the other doesn't, or that the
 * two name another block for: what comes into sight between them and what
 * goes out of it.
 */
export function changedBlocks(
  before: Map<string, BlockPlace>,
  after: Map<string, BlockPlace>,
): Set<string> {
  const changed = new Set<string>()
  for (const uuid of new Set([...before.keys(), ...after.keys()])) {
    if (before.get(uuid)?.notShownIn !== after.get(uuid)?.notShownIn) {
      changed.add(uuid)
    }
  }
  return changed
}
