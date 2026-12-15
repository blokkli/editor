# Troubleshooting compositions

Find the symptom; the fix points to the task's file.

## In the editor and on the page

Notices show on the composition, while editing only.

| Symptom                                                                              | Cause                                                                                                                          | Fix                                                                                        |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| A banner at the editor's start: the policy "blocks style attributes"                 | The Content-Security-Policy lacks `style-src-attr 'unsafe-inline'`                                                             | [setup.md](setup.md), section 2                                                            |
| A banner or notice: compositions are shown "only on an https address"                | An http origin: browsers verify signatures with WebCrypto, which needs https (or `localhost`)                                  | Serve the site over https                                                                  |
| A composition without its styles, no notice; the console reports a blocked `<style>` | `style-src` allows neither the page's nonce nor `'unsafe-inline'`                                                              | [setup.md](setup.md), section 2                                                            |
| Notice: "its signature doesn't verify"                                               | Signed with a key this environment doesn't list: copied content, a new key pair, or public keys whose quotes the shell removed | [setup.md](setup.md), section 4: add the key to the list, or "Compile again" in its source |
| Notice: "signed with a revoked key", shown without styles                            | Its `kid` is in `revokedKeys`                                                                                                  | "Compile again" in its source                                                              |
| Notice: "comes from a newer version of the editor"                                   | The tab is older than the deploy                                                                                               | Reload the page                                                                            |
| The agent offers no composition tools                                                | The user lacks "Write blökkli compositions", or the schema lacks the composition mutations or `compositionSource`              | [setup.md](setup.md), section 1                                                            |
| The agent is missing entirely                                                        | Drupal's `auth_secret` isn't set                                                                                               | The blokkli-setup-agent skill                                                              |
| The compiler refuses `<ParagraphX>`                                                  | No component for the type with `renderFor: [{ parentBundle: 'blokkli_composition' }]`                                          | [placeable-types.md](placeable-types.md)                                                   |
| A placed paragraph renders empty                                                     | Its fragment isn't spread in the composition fragment's `props`                                                                | [placeable-types.md](placeable-types.md)                                                   |
| A markup text renders empty                                                          | `processed` is missing from the fragment, or the texts field has no text format                                                | [setup.md](setup.md), sections 1 and 3                                                     |
| Sections vanished after a deploy                                                     | A component or placeable type was removed, or a component got a required prop                                                  | [components.md](components.md), "Changing a component"                                     |
| A site class has no effect                                                           | It's not in `classes`, or was added after the composition was compiled                                                         | [styling.md](styling.md), section 3; then "Compile again"                                  |
| A site class outweighs the composition's CSS, or a tab's inactive panels show        | The site's rules for it aren't in a cascade layer                                                                              | [styling.md](styling.md), section 3                                                        |
| A colour or spacing is gone from stored compositions after a theme change            | A token was removed or renamed                                                                                                 | [styling.md](styling.md), "When a change reaches stored compositions"                      |
| Nuxt's server build fails after adding `icons.ts`                                    | It imports what Nitro can't resolve                                                                                            | [styling.md](styling.md), section 5                                                        |

## The compile route

The editor and the CLI get the same answers; the CLI names the cause.

| Answer                      | Cause                                                                                                                                           | Fix                                                 |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| 401                         | The token's secret isn't the app's `NUXT_BLOKKLI_AUTH_SECRET`: Drupal's `auth_secret` differs (editor), or the CLI's environment or `.env` does | Make them equal                                     |
| 400 without compiler errors | nuxt-security's XSS validator refuses the markup                                                                                                | The route rule in [setup.md](setup.md), section 2   |
| 404                         | The app has no composition module, or the CLI's `--url` is wrong                                                                                | [setup.md](setup.md), section 2                     |
| 413                         | The source is over the app's request size limit                                                                                                 | Raise the limit for `/api/blokkli/composition/**`   |
| 503                         | No `NUXT_BLOKKLI_COMPOSITION_PRIVATE_KEY` in this environment; or Nuxt's dev server is still starting (the CLI says which)                      | [setup.md](setup.md), sections 2 and 4; or wait     |
| 500                         | The app failed: in dev the message names the cause, in production the server log                                                                | Fix the cause, often a missing package              |
| Errors with their line      | The compiler refuses the source                                                                                                                 | Fix the source: each error says what to use instead |
