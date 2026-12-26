import { defineBlokkliAgentSystemPrompt } from '../system-prompts'

export default defineBlokkliAgentSystemPrompt({
  id: 'plans',
  title: 'Plans',
  weight: 500,
  scope: 'site',
  // When to make a plan. How one runs comes with its approval
  // (PLAN_APPROVED): few conversations have a plan.
  getPrompt: () => {
    return `For a task with several parts that build on each other, such as building a page, importing content or restructuring several sections, make a plan with create_plan before you change anything. Each step needs a short label and a description of what you will do in it. The user reads both and approves the plan before you proceed. For one change, or for a few of the same kind, make no plan.`
  },
})
