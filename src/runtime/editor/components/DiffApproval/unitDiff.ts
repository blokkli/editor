import {
  computeDiff,
  computeInsertion,
  renderSegmentChange,
} from '#blokkli/editor/helpers/diff'
import { escapeHtml } from '#blokkli/editor/helpers/string'
import type { ApprovalUnit } from './types'

/**
 * The chunks whose content stands for itself in a row of the list. Every other
 * one keeps its own tags: the rows of a table without the table are dropped by
 * the browser, and a `pre` is only preformatted as one.
 */
const WITHOUT_TAGS = /^(?:p|li|blockquote|h[1-6])$/

export type UnitDiff = {
  /** The change as markup with `ins` and `del`. Not sanitised. */
  html: string
  /**
   * The chunk's text is as it was: only its tag's attributes change, which no
   * mark can show.
   */
  formattingOnly: boolean
}

/**
 * A change as the approval's list shows it: always as proposed, whatever is
 * decided about it (the page's preview shows a rejected change as it was).
 *
 * `original` is the field's stored value, for a change of the whole field.
 */
export function unitDiff(
  unit: ApprovalUnit,
  options: {
    original: string
    fieldType: 'plain' | 'markup'
    /** See DiffApproval's prop of the same name. */
    insertionsOnly: boolean
  },
): UnitDiff {
  if (unit.kind === 'whole') {
    // A plain field's values are text: markup in them is shown, not rendered.
    const shown = (value: string) =>
      options.fieldType === 'plain' ? escapeHtml(value) : value
    return {
      html: options.insertionsOnly
        ? computeInsertion(shown(unit.item.value))
        : computeDiff(shown(options.original), shown(unit.item.value)),
      formattingOnly: false,
    }
  }

  const segment = unit.segment
  const formattingOnly =
    segment.status === 'matched' && segment.beforeHtml === segment.afterHtml

  if (WITHOUT_TAGS.test(segment.tag)) {
    return { html: renderSegmentChange(segment, options), formattingOnly }
  }

  // A mark inside a table is moved out of it by the browser: a new or removed
  // chunk is marked as a whole.
  if (segment.status === 'inserted') {
    return {
      html: `<ins>${segment.openTag}${segment.afterHtml}${segment.closeTag}</ins>`,
      formattingOnly,
    }
  }
  if (segment.status === 'deleted') {
    return {
      html: `<del>${segment.beforeOpenTag}${segment.beforeHtml}${segment.closeTag}</del>`,
      formattingOnly,
    }
  }
  return {
    html: `${segment.openTag}${renderSegmentChange(segment, options)}${segment.closeTag}`,
    formattingOnly,
  }
}
