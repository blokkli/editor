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

/**
 * What `create_plan` answers when the user rejected the plan and said what
 * should change: the result has their words as `reason`.
 *
 * Before, a rejection carried nothing, and the model was told to ask: with
 * options that it had to guess, for a reason the user already had.
 *
 * Always a new plan, also when the reason leaves little to do: after "Reject",
 * the page doesn't change without an "Accept plan". Left to decide, the model
 * did what was left of a three-step plan at once (two additions, for which
 * the system prompt says to make no plan). So `create_plan` takes a plan of
 * one step.
 */
export const PLAN_CHANGES =
  "The user rejected the plan and said what should change (`reason`). Nothing is approved: change nothing, and make a new plan from the reason with create_plan, in this turn, also when little is left to do (a single step is fine then). The user rejected, and expects to see what will happen before it does. If the reason says to drop the task, make no plan and tell the user that nothing was changed. Don't ask what to change."

/**
 * What it answers when the user rejected the plan without a reason. The turn
 * ends with that result: there is nothing to go on from, and nothing to ask
 * that wouldn't be a guess.
 */
export const PLAN_REJECTED =
  'The user rejected the plan and gave no reason. The turn ends here: they say what they want with their next message.'

/** The error of a call that came in one response with a plan the user rejected. */
export const PLAN_CALL_NOT_MADE =
  "This call wasn't made: it came with the plan, which the user rejected."

/**
 * What `complete_plan_step` answers in a response in which a call before it
 * failed: the step isn't ticked before the model has seen that.
 */
export const STEP_CALL_FAILED =
  "A call of this response failed before this one: its result has the error. The step isn't completed. Make the call again so that it succeeds and complete the step after it, or call complete_plan_step by itself if the step can't be done."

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
