import { z } from 'zod'
import { defineServerSideTool } from '..'
import {
  PLAN_APPROVED,
  PLAN_CALL_NOT_MADE,
  PLAN_CHANGES,
  PLAN_REJECTED,
} from '../../helpers/plan'
import type { ServerPlanStep } from '../../helpers/plan'
import { transformText } from '../../helpers/text'
import { ToolResult } from '../../../shared/toolResult'

const schema = z.object({
  title: z.string().describe('Short title for the plan'),
  steps: z
    .array(
      z.object({
        label: z.string().describe('Short label (e.g. "Add hero section")'),
        description: z
          .string()
          .describe(
            'What you will do in this step, for the user, who approves the plan by it: one to three sentences or a short list, as markdown, in the language you talk to them in. Say what changes and where, and quote every new title or label word for word. Name paragraphs by what they are ("the text below the intro"), never by UUID, and name no tools or fields.',
          ),
      }),
    )
    // One step: the new plan after a rejected one, when the user's reason
    // leaves a single change. The system prompt and the tool's description
    // say that a task of one change gets no plan.
    .min(1)
    .describe(
      'The steps of the plan: several, or a single one for what is left after the user rejected a plan.',
    ),
})

export default defineServerSideTool({
  name: 'create_plan',
  description:
    'Create a step-by-step plan for a complex task. The user reads the plan and approves it before you proceed. Each step needs a short label and a description of what you will do in it: the user sees both. Do NOT create plans for simple tasks. Only one plan runs at a time.',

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

    // Send plan to client
    ctx.send({
      type: 'plan_update',
      plan: ctx.toClientPlan()!,
    })

    // Send server_tool_result for UI
    ctx.send({
      type: 'server_tool_result',
      tool: 'create_plan',
      label: transformText(title),
    })

    // The call's result is the user's answer: it's recorded once, when
    // they have given it.
    const answer = await ctx.waitForPlanApproval()

    if (answer.kind !== 'approved') {
      ctx.setPlan(null)
      // The panel takes the plan back, and says that it was rejected: with
      // the reason as the model gets it.
      ctx.send({
        type: 'plan_update',
        plan: null,
        ...(answer.kind === 'rejected'
          ? { rejected: { reason: answer.reason } }
          : {}),
      })
      if (answer.kind === 'stopped') {
        return {
          result: ToolResult.of({
            approved: false,
            message: 'The user stopped your response before they answered.',
          }),
        }
      }
      if (answer.reason) {
        return {
          result: ToolResult.of({
            approved: false,
            reason: answer.reason,
            message: PLAN_CHANGES,
          }),
          cancelsLaterCalls: PLAN_CALL_NOT_MADE,
        }
      }
      return {
        result: ToolResult.of({ approved: false, message: PLAN_REJECTED }),
        cancelsLaterCalls: PLAN_CALL_NOT_MADE,
        endsTurn: true,
      }
    }

    // Use the local steps array (ctx.plan is a snapshot from construction time)
    // The schema asks for at least one step.
    const firstStep = steps[0]!
    firstStep.status = 'in_progress'
    ctx.send({
      type: 'plan_update',
      plan: ctx.toClientPlan()!,
    })

    return {
      result: ToolResult.of({
        approved: true,
        message: PLAN_APPROVED,
        current_step: {
          label: firstStep.label,
          description: firstStep.description,
        },
      }),
    }
  },
})
