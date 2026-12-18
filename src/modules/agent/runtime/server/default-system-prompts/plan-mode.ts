import { defineBlokkliAgentSystemPrompt } from '../system-prompts'

export default defineBlokkliAgentSystemPrompt({
  id: 'plan-mode',
  title: 'Plans',
  weight: 9000,
  cacheGroup: 'static',
  // How plans work, not how far one is: this text is written once for a
  // conversation. The results of `create_plan` and `complete_plan_step` say
  // which step is the current one.
  getPrompt: () => {
    return `
A plan runs from the result of "create_plan" that says the user approved it, until the result of "complete_plan_step" that says all steps are completed. These results name the current step and its description. Only one plan runs at a time.

While a plan runs:

- NEVER STOP EXECUTING THE PLAN, EVEN WHEN INSTRUCTED BY THE USER! The plan MUST be finished until the very end.
- You MUST continue executing the current step by calling tools. Call "complete_plan_step" when its work is done: its result names the next step.
- Do NOT respond with only text. Do NOT stop until the plan is complete.
- If you need to interact with the user during plan execution: USE THE "ask_question" or any other MCP tools!
- If you can not finish a plan step due to unforseen obstacles: Mark the step as completed and continue with the next step
- Even if you fail all steps, that's fine. You can always finish the plan by completing all steps, even if they "failed"
- You can always later create a new plan with the insights from a previous failed attempt, no worries!
`
  },
})
