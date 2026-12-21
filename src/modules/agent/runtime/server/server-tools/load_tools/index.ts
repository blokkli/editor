import { z } from 'zod'
import { defineServerSideTool } from '..'
import type { ServerToolResult } from '..'
import { ToolResult } from '../../../shared/toolResult'

export default defineServerSideTool({
  name: 'load_tools',
  description:
    'Load additional tools by name before using them. You must call this before using any tool listed under "Additional Tools" in the system prompt. A tool is loaded for the rest of the conversation: load it once.',

  inputSchema(ctx) {
    // Accept any tool name as a plain string rather than an enum of the
    // loadable tools. The LLM sometimes asks to load a tool that's always
    // available. That is harmless, but a strict enum rejects the name as
    // invalid input, forcing a wasted retry loop. `handle` says what it did
    // with each name.
    return z.object({
      tools: z
        .array(z.string())
        .describe(
          `Tool names to load. Loadable tools: ${ctx.deferredTools.map((tool) => tool.name).join(', ')}.`,
        ),
    })
  },

  // Without tools to load, every tool is declared in full.
  isDeclared(ctx) {
    return ctx.deferredTools.length > 0
  },

  handle(ctx, input): ServerToolResult {
    const deferred = new Set(ctx.deferredTools.map((tool) => tool.name))
    const names = [...new Set(input.tools)]
    const loadable = names.filter((name) => deferred.has(name))
    // A loaded tool isn't referred to again: every reference puts the
    // tool's definition into the model's context once more.
    const already = loadable.filter((name) => ctx.loadedTools.has(name))
    const loaded = loadable.filter((name) => !ctx.loadedTools.has(name))
    const always = names.filter(
      (name) => !deferred.has(name) && ctx.toolNames.includes(name),
    )
    const unknown = names.filter((name) => !ctx.toolNames.includes(name))

    const rest = {
      ...(already.length ? { already_loaded: already } : {}),
      ...(always.length ? { always_available: always } : {}),
      ...(unknown.length ? { not_found: unknown } : {}),
    }

    if (!loaded.length) {
      return {
        result:
          unknown.length && !already.length
            ? ToolResult.error(
                `No tools were loaded. There are no tools named: ${unknown.join(', ')}.`,
              )
            : ToolResult.of({ loaded, ...rest }),
      }
    }

    ctx.markPlanStepWork()
    ctx.send({
      type: 'server_tool_result',
      tool: 'load_tools',
      label: String(loaded.length),
    })

    // The result names the tools, and the API takes no text beside the
    // names: what else there is to say follows it.
    const notes = [
      already.length ? `Loaded before: ${already.join(', ')}.` : null,
      always.length ? `Available without loading: ${always.join(', ')}.` : null,
      unknown.length
        ? `There are no tools named: ${unknown.join(', ')}.`
        : null,
    ].filter((note) => note !== null)

    return {
      result: ToolResult.references(loaded, { loaded, ...rest }),
      ...(notes.length
        ? { extraBlocks: [{ type: 'text', text: notes.join(' ') }] }
        : {}),
    }
  },
})
