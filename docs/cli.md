# CLI

blökkli comes with a command line, `blokkli`, with a namespace per module. Run
it in your project:

```bash
npx blokkli --help
```

## composition keys

```bash
npx blokkli composition keys
```

Makes a key pair for signing [compositions](/modules/composition/) and prints it
as two lines for a `.env` file: `NUXT_BLOKKLI_COMPOSITION_PRIVATE_KEY` and
`NUXT_PUBLIC_BLOKKLI_COMPOSITION_PUBLIC_KEYS`. Make one pair per environment
([Setup](/modules/composition/setup#_2-make-keys)).

## composition compile

```bash
npx blokkli composition compile --url https://example.com --out signed.json hero.composition timeline.composition
```

Compiles and signs composition sources through a running app's compile route,
for content that comes from files: seeds, fixtures, migrations. The app signs
with its own private key, so the values verify in that app's environment.

| Flag       | What                                                    | Default                 |
| ---------- | ------------------------------------------------------- | ----------------------- |
| `--url`    | The running app                                         | `http://localhost:3000` |
| `--out`    | A file to write the signed values to, instead of stdout |                         |
| `--strict` | Fail on warnings too                                    | `false`                 |
| `--cwd`    | The project's directory, whose `.env` is read           | `.`                     |

- **The token:** the command makes the route's token itself, from
  `NUXT_BLOKKLI_AUTH_SECRET`: in the environment or in the project's `.env`. It
  must be the app's secret.
- **The output** is a JSON object with an entry per file, named after it
  (`hero.composition` → `hero`): the signed `value` (the block option's value),
  the `source`, the placed blocks, the texts and the warnings.
- **Errors and warnings** go to stderr, each with the file and the line:
  `hero.composition:2:3: error: <Tabs> isn't a component.` When a file fails, or
  with `--strict` has warnings, the command writes nothing and exits with 1.
- **The app's answers** are explained in the message: 401 (the secret isn't the
  app's), 404 (no composition module, or the wrong URL), 400 (nuxt-security's
  XSS validator), 503 (no private key, or Nuxt's dev server still starting). Any
  other failure comes with the app's own message: in dev an error's cause, in
  production its server log has it.
- **The secret** is read from the `.env` in the current directory, or in
  `--cwd`. Without it, the message names the directory it looked in.
