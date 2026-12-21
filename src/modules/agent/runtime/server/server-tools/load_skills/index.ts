import { z } from 'zod'
import { defineServerSideTool } from '..'
import type { ServerToolResult } from '..'
import type { GenericSkillBlock, GenericTextBlock } from '../../../shared/types'
import { ToolResult } from '../../../shared/toolResult'

export default defineServerSideTool({
  name: 'load_skills',
  description:
    'Load detailed guidelines for one or more skills (up to 3 at once). Call this before writing or editing content that should follow specific rules or guidelines. A skill is loaded for the rest of the conversation: its text follows the result, and the tools it needs are loaded with it.',

  inputSchema(ctx) {
    return z.object({
      names: z
        .array(
          z.enum(
            ctx.resolvedSkills.map((s) => s.name) as [string, ...string[]],
          ),
        )
        .min(1)
        .max(3)
        .describe('The skills to load'),
    })
  },

  isDeclared(ctx) {
    return ctx.resolvedSkills.length > 0
  },

  handle(ctx, input): ServerToolResult {
    const deferred = new Set(ctx.deferredTools.map((tool) => tool.name))
    const loaded: string[] = []
    const already: string[] = []
    const unknown: string[] = []
    const tools = new Set<string>()
    const texts: GenericSkillBlock[] = []

    for (const name of new Set(input.names)) {
      const skill = ctx.resolvedSkills.find((s) => s.name === name)
      if (!skill) {
        unknown.push(name)
        continue
      }
      // Its text is in the conversation, and stays there.
      if (ctx.loadedSkills.has(skill.name)) {
        already.push(skill.name)
        continue
      }

      loaded.push(skill.name)
      // The tools a skill needs are loaded with it, but for those the
      // conversation has loaded already.
      for (const tool of skill.tools) {
        if (deferred.has(tool) && !ctx.loadedTools.has(tool)) tools.add(tool)
      }

      ctx.send({
        type: 'server_tool_result',
        tool: 'load_skills',
        label: skill.label,
      })

      texts.push({
        type: 'skill',
        name: skill.name,
        text: `# Skill: ${skill.name}\n\n${skill.content}`,
      })
    }

    if (!loaded.length && !already.length) {
      return {
        result: ToolResult.error(`Skills not found: ${unknown.join(', ')}`),
      }
    }

    if (loaded.length) ctx.markPlanStepWork()

    const summary = {
      loaded,
      ...(already.length ? { already_loaded: already } : {}),
      ...(tools.size ? { tools_loaded: [...tools] } : {}),
      ...(unknown.length ? { not_found: unknown } : {}),
    }

    if (!tools.size) {
      return { result: ToolResult.of(summary), extraBlocks: texts }
    }

    // The result names the tools, and the API takes no text beside the
    // names: what else there is to say follows the skills' texts.
    const notes = [
      already.length
        ? `Loaded before, their text is above: ${already.join(', ')}.`
        : null,
      unknown.length ? `Skills not found: ${unknown.join(', ')}.` : null,
    ].filter((note) => note !== null)
    const after: (GenericSkillBlock | GenericTextBlock)[] = [
      ...texts,
      ...(notes.length
        ? [{ type: 'text' as const, text: notes.join(' ') }]
        : []),
    ]

    return {
      result: ToolResult.references([...tools], summary),
      extraBlocks: after,
    }
  },
})
