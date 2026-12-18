import { z } from 'zod'
import { defineServerSideTool } from '..'
import { ToolResult } from '../../../shared/toolResult'
import { changedInput } from './changes'

/**
 * Makes a refused call again with changes.
 *
 * A model that gets one property of a long call wrong (a composition's
 * source of several thousand characters) would otherwise write the whole
 * call again. The error of such a call names a handle; this tool takes the
 * handle and only what changes, and answers with the changed call, which
 * then runs as if the model had made it: checked, approved and shown as the
 * call of the tool that it is.
 *
 * The description and the parameters are the ones the model was checked
 * with (the plan `plans/agent-context`, check 2): change them only with a
 * new check.
 */
export default defineServerSideTool({
  name: 'retry_tool_call',
  description:
    "Run a refused tool call again with changes, instead of sending its whole input again. A refused call's error names its handle (r1, r2, …). Give only what changes: `set` replaces properties of the refused input, `edits` replaces text inside one of its string properties. The tool then runs with the changed input, and this call's result is that tool's result.",

  inputSchema() {
    return z.object({
      call: z
        .string()
        .describe(
          'The handle of the refused call, from its error (for example "r1").',
        ),
      set: z
        .record(z.string(), z.unknown())
        .optional()
        .describe(
          'Properties to replace: the path of each (property names joined by ".", for example "parent.field" or "texts.title") and its new value. A property that isn\'t there yet is added.',
        ),
      edits: z
        .array(
          z.object({
            path: z
              .string()
              .describe(
                'The path of the string property, for example "source".',
              ),
            old_string: z
              .string()
              .describe(
                'The exact text to replace. It must occur exactly once in the property, unless replace_all is set.',
              ),
            new_string: z.string().describe('The text to put in its place.'),
            replace_all: z
              .boolean()
              .optional()
              .describe('Replace every occurrence.'),
          }),
        )
        .optional()
        .describe(
          'Replacements of text inside string properties, applied in order.',
        ),
    })
  },

  handle(ctx, input) {
    const refused = ctx.refusedCall(input.call)
    if (!refused) {
      return {
        result: ToolResult.error(
          `There is no refused call "${input.call}" to run again. Make the call itself, with its whole input.`,
        ),
      }
    }
    // The page has changed since the call was refused (a restore).
    if (!ctx.toolNames.includes(refused.name)) {
      return {
        result: ToolResult.error(
          `The tool "${refused.name}" is no longer available.`,
        ),
      }
    }
    const changed = changedInput(refused.input, input)
    if ('error' in changed) return { result: ToolResult.error(changed.error) }
    return { call: { name: refused.name, input: changed.input } }
  },
})
