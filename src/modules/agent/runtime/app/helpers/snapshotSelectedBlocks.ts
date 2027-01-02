import type { BlokkliApp } from '#blokkli/editor/types/app'
import type { SelectedBlock } from '#blokkli/agent/shared/types'

/**
 * Snapshot the live editor selection in the wire shape.
 *
 * Every path that sends a prompt must call this, because the LLM reads the
 * ABSENCE of a selection marker as "nothing was selected when the user wrote
 * this". A prompt that skips the snapshot doesn't merely omit context — it
 * asserts an empty selection. See the selection rules in the
 * `editor` section of the system prompt.
 *
 * The blocks come from the page's data, never from the editor's rendered
 * blocks: right after a history restore (the edit of a message), the
 * selection can still hold a paragraph that the restore removed, and the
 * rendered blocks still have it. Such a paragraph is left out.
 *
 * `uuids` names other paragraphs than the live selection: a retry sends a
 * message's selection again, as far as the page still has it.
 *
 * Returns an empty array when nothing is selected; the wire boundary
 * (`agentProvider.sendPrompt`) turns that into an omitted field.
 */
export function snapshotSelectedBlocks(
  app: BlokkliApp,
  uuids: readonly string[] = app.selection.uuids.value,
): SelectedBlock[] {
  const blocks: SelectedBlock[] = []
  for (const uuid of uuids) {
    const item = app.state.getFieldListItem(uuid)
    if (item) {
      blocks.push({
        uuid: item.uuid,
        bundle: item.bundle,
        label: app.types.getBlockLabel(item.bundle),
      })
    }
  }
  return blocks
}
