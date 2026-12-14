// blökkli's command line: a namespace per module (`blokkli composition
// compile`), each loaded only when one of its commands runs. In a project:
// `npx blokkli <module> <command>` (bin/blokkli.mjs, the build in dist/cli/).
// In this repository: `bun run blokkli <module> <command>`.

import { defineCommand, runMain as runCommandMain } from 'citty'

export const main = defineCommand({
  meta: {
    name: 'blokkli',
    description: "blökkli's command line, with a namespace per module",
  },
  subCommands: {
    composition: () =>
      import('../modules/composition/cli').then((m) => m.default),
  },
})

export function runMain(): Promise<void> {
  return runCommandMain(main)
}

// Started directly (Bun); a bin that imports it calls runMain() itself.
if (import.meta.main) {
  void runMain()
}
