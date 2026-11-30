// `blokkli composition`: compositions outside the editor.

import { defineCommand } from 'citty'

export default defineCommand({
  meta: {
    name: 'composition',
    description: 'Compile and sign composition sources, make signing keys',
  },
  subCommands: {
    compile: () => import('./compile').then((m) => m.default),
    keys: () => import('./keys').then((m) => m.default),
  },
})
