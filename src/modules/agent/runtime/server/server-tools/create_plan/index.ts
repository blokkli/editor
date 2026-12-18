import { z } from 'zod'
import { defineServerSideTool } from '..'
import type { ServerPlanStep } from '../../helpers/plan'
import { ToolResult } from '../../../shared/toolResult'

const schema = z.object({
  title: z.string().describe('Short title for the plan'),
  steps: z
    .array(
      z.object({
        label: z
          .string()
          .describe('Short label shown to the user (e.g. "Add hero section")'),
        description: z
          .string()
          .describe(
            'Detailed instructions for yourself on what to do in this step',
          ),
      }),
    )
    .min(2)
    .describe('The steps of the plan'),
})

export default defineServerSideTool({
  name: 'create_plan',
  description:
    'Create a step-by-step plan for a complex task. The user will review and approve the plan before you proceed. Each step needs a short label (shown to the user) and a detailed description (your notes on what to do). Do NOT create plans for simple tasks. Only one plan runs at a time.',

  inputSchema() {
    return schema
  },

  async handle(ctx, input) {
    // The tool is declared for the whole conversation, so a call while a
    // plan runs is refused here.
    if (ctx.plan) {
      return {
        result: ToolResult.error(
          `The plan "${ctx.plan.title}" is running, and only one plan runs at a time. Complete its steps with complete_plan_step first.`,
        ),
      }
    }

    const title = input.title || 'Plan'
    const steps: ServerPlanStep[] = input.steps.map((s) => ({
      label: s.label,
      description: s.description,
      status: 'pending',
    }))

    // The first step starts with the user's approval: what the response did
    // before isn't its work.
    ctx.setPlan({ title, steps, stepHasWork: false })

    // Send plan to client (labels only)
    ctx.send({
      type: 'plan_update',
      plan: ctx.toClientPlan()!,
    })

    // Send server_tool_result for UI
    ctx.send({
      type: 'server_tool_result',
      tool: 'create_plan',
      label: title,
    })

    // The call's result is the user's answer: it's recorded once, when
    // they have given it.
    const answer = await ctx.waitForPlanApproval()

    if (answer !== 'approved') {
      ctx.setPlan(null)
      ctx.send({
        type: 'plan_update',
        plan: null,
      })
      return {
        result: ToolResult.of({
          approved: false,
          message:
            answer === 'stopped'
              ? 'The user stopped your response before they answered.'
              : 'The user rejected the plan. Ask what they would like to change.',
        }),
      }
    }

    // Use the local steps array (ctx.plan is a snapshot from construction time)
    // The schema asks for at least two steps.
    const firstStep = steps[0]!
    firstStep.status = 'in_progress'
    ctx.send({
      type: 'plan_update',
      plan: ctx.toClientPlan()!,
    })

    return {
      result: ToolResult.of({
        approved: true,
        message: 'Plan approved. Start executing now.',
        current_step: {
          label: firstStep.label,
          description: firstStep.description,
        },
      }),
    }
  },
})
