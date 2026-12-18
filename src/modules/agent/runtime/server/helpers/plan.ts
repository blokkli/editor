import { z } from 'zod'

/**
 * A plan as the server keeps it: its steps with the model's own notes on
 * each (the user sees the labels), and how far it is.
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
