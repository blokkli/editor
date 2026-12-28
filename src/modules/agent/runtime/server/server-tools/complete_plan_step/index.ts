import { z } from 'zod'
import { defineServerSideTool } from '..'
import { STEP_CALL_FAILED } from '../../helpers/plan'
import { transformText } from '../../helpers/text'
import { ToolResult } from '../../../shared/toolResult'

const schema = z.object({})

export default defineServerSideTool({
  name: 'complete_plan_step',
  description:
    'Mark the current plan step as completed and get the next step. Call this when you have finished all work for the current step. Only while a plan runs.',

  inputSchema() {
    return schema
  },

  handle(ctx) {
    // Find current in_progress step. The tool is declared for the whole
    // conversation, so a call without one is refused here.
    const currentStep = ctx.plan?.steps.find((s) => s.status === 'in_progress')
    if (!ctx.plan || !currentStep) {
      return {
        result: ToolResult.error(
          'No plan is running, so there is no step to complete. A plan starts with create_plan and the approval of the user.',
        ),
      }
    }

    // The model sends a step's calls and its completion in one response.
    // A step has work with its first call that succeeds (a read), so the
    // check below would let the completion through beside a write that
    // failed: the step was ticked before the model had seen the error.
    if (ctx.callFailed) {
      return { result: ToolResult.error(STEP_CALL_FAILED) }
    }

    // Prevent advancing without doing any real work
    if (!ctx.plan.stepHasWork) {
      return {
        result: ToolResult.error(
          'You have not performed any work for this step yet. Use the appropriate tools to complete the step before marking it as done.',
        ),
      }
    }

    // Mark current step completed
    currentStep.status = 'completed'

    // Find next pending step and mark in_progress
    const nextStep = ctx.plan.steps.find((s) => s.status === 'pending')
    if (nextStep) {
      nextStep.status = 'in_progress'
    }

    // The next step's work hasn't begun.
    ctx.plan.stepHasWork = false

    // Send server_tool_result for UI
    ctx.send({
      type: 'server_tool_result',
      tool: 'complete_plan_step',
      label: transformText(currentStep.label),
    })

    // Send updated plan to client
    ctx.send({
      type: 'plan_update',
      plan: ctx.toClientPlan()!,
    })

    if (nextStep) {
      return {
        result: ToolResult.of({
          completed: currentStep.label,
          next_step: {
            label: nextStep.label,
            description: nextStep.description,
          },
        }),
      }
    }

    // All steps done — clear the plan
    ctx.setPlan(null)
    ctx.send({
      type: 'plan_update',
      plan: null,
    })

    return {
      result: ToolResult.of({
        completed: currentStep.label,
        all_steps_completed: true,
        message: 'All plan steps are completed. Summarize what was done.',
      }),
    }
  },
})
