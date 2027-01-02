import { createToolMap, executeTool } from '#blokkli/agent/app/helpers/index'
import { mcpTools } from '#blokkli-build/agent-client'
import { itemEntityType } from '#blokkli-build/config'
import type { McpToolContext } from '#blokkli/agent/app/types'

type App = McpToolContext['app']

/**
 * The page as the agent reads it (its tool `get_all_page_content`): what a
 * conversation left on the page, for whoever judges it by its file.
 */
export async function readPage(app: App): Promise<unknown> {
  const context: McpToolContext = {
    app,
    itemEntityType,
    adapter: app.adapter,
    pageContext: null,
    reportUsage: () => {},
    recordStream: () => {},
    applyMutation: app.state.applyMutationSilently,
  }
  const answer: unknown = await executeTool(
    createToolMap(mcpTools),
    'get_all_page_content',
    context,
    {},
  )
  return answer && typeof answer === 'object' && 'result' in answer
    ? answer.result
    : answer
}

/** The labels of the editor's history, without what was undone. */
export function readHistory(app: App): string[] {
  return app.state.mutations.value
    .slice(0, app.state.currentMutationIndex.value + 1)
    .map((mutation) => mutation.plugin?.label ?? mutation.pluginId ?? '')
}
