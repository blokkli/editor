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
  shownOf: (
    entityUuid: string,
    fieldName: string,
    uuids: string[],
  ) => string | undefined,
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
