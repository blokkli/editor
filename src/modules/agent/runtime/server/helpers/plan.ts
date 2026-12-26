import { z } from 'zod'

/**
 * A plan as the server keeps it: its steps as the model wrote them, and how
 * far it is.
 *
 * It's recorded with the conversation (an entry of the log has the plan as
 * it was after it), so that it's restored with it, and is what it was when
 * a retry removes the conversation's end.
 */
export const planSchema = z.object({
  title: z.string(),
  steps: z.array(
    z.object({
      label: z.string(),
      description: z.string(),
      status: z.enum(['pending', 'in_progress', 'completed']),
    }),
  ),
  /**
   * Whether a tool has done work since the open step began: a step can't
   * be completed without any.
   */
  stepHasWork: z.boolean(),
})

export type ServerPlan = z.infer<typeof planSchema>

/**
 * How a plan runs. The model reads it where a plan runs: with the plan's
 * approval, and with a running plan after a summary. Not in the system
 * prompt, which every conversation begins with: few have a plan.
 */
export const PLAN_RULES =
  "do the current step's work with your tools, then call complete_plan_step, whose result names the next step. Don't stop between steps to report: the user sees the plan's progress. If you need a decision of the user, ask with ask_question. If a step can't be done, complete it all the same and go on. The plan ends when complete_plan_step says that all steps are completed: tell the user then, in a few sentences, what was done and what wasn't."

/** What `create_plan` answers when the user approved the plan. */
export const PLAN_APPROVED = `The user approved the plan. Work through it now, in this turn: ${PLAN_RULES}`

export type ServerPlanStep = ServerPlan['steps'][number]

/** Whether two plans are at the same point, or both none. */
export function samePlan(a: ServerPlan | null, b: ServerPlan | null): boolean {
  if (!a || !b) return a === b
  return (
    a.title === b.title &&
    a.stepHasWork === b.stepHasWork &&
    a.steps.length === b.steps.length &&
    a.steps.every((step, i) => {
      const other = b.steps[i]!
      return (
        step.label === other.label &&
        step.description === other.description &&
        step.status === other.status
      )
    })
  )
}
