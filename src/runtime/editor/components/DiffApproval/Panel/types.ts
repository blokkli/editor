/** A change as the approval's list shows it. */
export type PanelRow = {
  /** The key of the change's unit. */
  unitKey: string
  kind: 'whole' | 'segment'
  /** The field's label. */
  label: string
  /** Which part of the field's text it is ("Paragraph 2"), if a part. */
  part: string
  /** The change with its marks, sanitised. */
  html: string
  /** Only attributes change: there is nothing to mark. */
  formattingOnly: boolean
  accepted: boolean
  /** The change's own reason. */
  reason: string
  /** Whether the page shows the field right now. */
  isShown: boolean
  /**
   * Whether the page shows the field, or would once the change is the current
   * one. A change without it has the note "Not shown on the page".
   */
  canBeShown: boolean
  /** Whether the field's proposed text can be edited by hand. */
  canEdit: boolean
}

/** The changes of a block, or of the page itself. */
export type PanelGroup = {
  /** The block's uuid, or the host entity's. */
  uuid: string
  label: string
  /** Where a block inside another one is ("Image 2 of 3 in Gallery"). */
  place: string
  /** The page can show none of its changes. */
  notShown: boolean
  /** Its changes are all rejected and have one reason between them. */
  single: boolean
  /** That reason. */
  sharedReason: string
  rows: PanelRow[]
}
