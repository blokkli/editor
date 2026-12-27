import type { BlokkliApp } from '#blokkli/editor/types/app'
import type { Validation } from '#blokkli/editor/types/state'
import type { AppliedMutation, MutationAction } from '../types'

/**
 * Tree-shaped entry in the `newParagraphs` payload returned by mutation tools.
 *
 * Mirrors the input shape of `add_paragraphs` — nested children are grouped by
 * paragraph field name so the LLM can verify the structure round-tripped. A
 * flat list was previously emitted; the model could not tell whether a child
 * UUID was actually a sibling that got placed at the top level by mistake.
 */
export type NewParagraphNode = {
  uuid: string
  bundle: string
  paragraphFields?: string[]
  children?: Record<string, NewParagraphNode[]>
}

/**
 * Build the tree-shaped `newParagraphs` payload from a flat list of newly
 * created block UUIDs (computed as the set diff of `getAllUuids()` before vs
 * after a mutation).
 *
 * A block whose host is ALSO in `newUuids` is nested under that parent's
 * `children[fieldName]`. Top-level entries are blocks whose parent already
 * existed before the mutation — these were inserted into the target field.
 *
 * Per-block lookup uses `app.blocks.getBlock` (host metadata) and
 * `app.types.fieldConfig` (paragraph-field discovery), so no extra adapter
 * round-trips are needed.
 */
export function buildNewParagraphsTree(
  newUuids: string[],
  app: BlokkliApp,
  itemEntityType: string,
): NewParagraphNode[] {
  if (!newUuids.length) return []

  const newSet = new Set(newUuids)
  const nodes = new Map<string, NewParagraphNode>()
  const roots: NewParagraphNode[] = []
  // parentUuid → fieldName → child nodes (in insertion order)
  const pendingChildren = new Map<string, Map<string, NewParagraphNode[]>>()

  for (const uuid of newUuids) {
    const block = app.blocks.getBlock(uuid)
    if (!block) continue

    const paragraphFields = app.types.fieldConfig
      .forEntityTypeAndBundle(itemEntityType, block.bundle)
      .map((f) => f.name)

    const node: NewParagraphNode = {
      uuid,
      bundle: block.bundle,
      ...(paragraphFields.length ? { paragraphFields } : {}),
    }
    nodes.set(uuid, node)

    const host = block.host
    // Nest only when the host is one of the OTHER new blocks. A new block
    // dropped into an existing parent's field stays at the root — that's
    // what the LLM actually told the tool to do.
    if (host.type === itemEntityType && newSet.has(host.uuid)) {
      let perField = pendingChildren.get(host.uuid)
      if (!perField) {
        perField = new Map()
        pendingChildren.set(host.uuid, perField)
      }
      const bucket = perField.get(host.fieldName) ?? []
      bucket.push(node)
      perField.set(host.fieldName, bucket)
    } else {
      roots.push(node)
    }
  }

  for (const [parentUuid, perField] of pendingChildren) {
    const parent = nodes.get(parentUuid)
    if (!parent) continue
    parent.children = Object.fromEntries(perField)
  }

  return roots
}

/**
 * Human-readable location of a single validation violation, e.g.
 * `field_link (paragraph 3dcc1aeb…)` or just `field_link`.
 */
function violationLocation(violation: Validation): string {
  const parts: string[] = []
  if (violation.propertyPath) {
    parts.push(violation.propertyPath)
  }
  if (violation.entityUuid) {
    const entity = violation.entityType ?? 'entity'
    parts.push(
      violation.propertyPath
        ? `(${entity} ${violation.entityUuid})`
        : `${entity} ${violation.entityUuid}`,
    )
  }
  return parts.join(' ')
}

/**
 * Compose an agent-facing error message from a rejected mutation response.
 *
 * Backends return structured `violations` (field-level constraint failures)
 * and/or plain `errors`. Violations carry the useful context (which field on
 * which entity failed and why), so they're preferred; the generic `errors`
 * list (e.g. Drupal's catch-all "Entity Violations") is only used as a
 * fallback when no violations are present. The result is surfaced to the LLM
 * so it can correct the mutation (e.g. supply the missing required field).
 *
 * When the request itself failed there is nothing to correct. The editor's page
 * doesn't show whether the change was saved either, so the LLM isn't to read it
 * or to try again.
 */
export function formatMutationFailure(
  response: AppliedMutation | undefined,
): string {
  if (!response) {
    return 'The mutation failed: the backend returned no response.'
  }

  if (response.requestFailed !== undefined) {
    return `The request to save the change failed: ${response.requestFailed}\nIt isn't known whether the change was saved. Don't make it again: tell the user, who can reload the page and see.`
  }

  const violations = response.violations ?? []
  if (violations.length) {
    const lines = violations.map((violation) => {
      const location = violationLocation(violation)
      return location
        ? `- ${location}: ${violation.message}`
        : `- ${violation.message}`
    })
    return `The mutation was rejected by the backend:\n${lines.join('\n')}`
  }

  const errors = (response.errors ?? []).filter(Boolean)
  if (errors.length) {
    const lines = errors.map((error) => `- ${error}`)
    return `The mutation was rejected by the backend:\n${lines.join('\n')}`
  }

  return 'The mutation was rejected by the backend.'
}

/**
 * What the model gets of a change that was saved: a mutation tool's result.
 * The tools provider and the test cases' runner both build it here, so a spec
 * of a tool's result reads what the model reads.
 *
 * The tool's own addition (`after`) is from the page as the change left it. An
 * error it throws leaves its part out: the change is saved.
 */
export async function buildMutationResult(
  action: MutationAction,
  newUuids: string[],
  app: BlokkliApp,
  itemEntityType: string,
): Promise<Record<string, unknown>> {
  let added: Record<string, unknown> | undefined
  if (action.after) {
    try {
      added = await action.after()
    } catch {
      // Without the tool's addition.
    }
  }

  const newParagraphs =
    action.type === 'add'
      ? buildNewParagraphsTree(newUuids, app, itemEntityType)
      : []

  return {
    success: true,
    historyIndex: app.state.currentMutationIndex.value,
    newParagraphs: newParagraphs.length ? newParagraphs : undefined,
    ...action.result,
    ...added,
  }
}
