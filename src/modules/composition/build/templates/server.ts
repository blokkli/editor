import { defineCodeTemplate } from '../../../../build/templates/defineTemplate'

/**
 * What only the compile route needs: the app's root and teleport ids, which a
 * composition's id may not take (it would capture them).
 */
export default defineCodeTemplate(
  'composition-server',
  (ctx) => {
    const app = ctx.helper.nuxt.options.app
    const ids = [app.rootId, app.teleportId].filter(
      (id): id is string => typeof id === 'string' && id !== '',
    )
    return `export const reservedIds = ${JSON.stringify(ids)}\n`
  },
  () => `/** The app's root and teleport ids: a composition's id may not take them. */
export const reservedIds: string[]
`,
  { write: true, context: 'server' },
)
