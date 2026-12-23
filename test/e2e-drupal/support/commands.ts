import type { Page } from 'playwright-core'
import { withApp } from './session'

// The commands that the editor's features offer (the command palette, and the
// menu of the selected blocks).

/** The IDs of the commands that the editor offers now. */
export function commandIds(page: Page): Promise<string[]> {
  return withApp(page, (app) =>
    app.commands.getCommands().map((command) => command.id),
  )
}

/** Run a command by its ID, as the palette does. */
export function runCommand(page: Page, id: string): Promise<void> {
  return page.evaluate((id) => {
    const command = window
      .__BLOKKLI__!.app!.commands.getCommands()
      .find((v) => v.id === id)
    if (!command) {
      throw new Error(`No command "${id}".`)
    }
    command.callback()
  }, id)
}
