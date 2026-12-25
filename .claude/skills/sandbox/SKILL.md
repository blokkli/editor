---
description:
  How the sandbox stack (sandbox/, .ddev/) is set up and how to work in it — the
  Drupal site, its Nuxt app, the control app, sandboxes, bakes, routing, logins,
  secrets and the E2E sandboxes. Use when working on anything under sandbox/ or
  .ddev/, or when a sandbox, a claim, a bake, a daemon or the routing
  misbehaves.
---

# The sandbox

One ddev project (`blokkli`) runs three things:

| What                                                      | Where                               | Code                                   |
| --------------------------------------------------------- | ----------------------------------- | -------------------------------------- |
| The dev site: Drupal 11 and its Nuxt app (one origin)     | `https://blokkli.ddev.site`         | `sandbox/drupal/`, `sandbox/frontend/` |
| Sandboxes: copies of a baked template, sharing all code   | `https://<id>.blokkli.ddev.site`    | the same                               |
| The control app: the claim page, invitations, the cleanup | `https://blokkli-control.ddev.site` | `sandbox/control/`                     |

The content is a fictional Swiss town, Blockingen (Bloquens in French), in
English, German and French. Any of the three can be the content's original
language.

## Ground rules

- **Node tooling runs in the container:**
  `ddev exec -d /var/www/html bun run …`. Drush: `ddev drush …` (the dev site)
  or `ddev drush --uri=https://<id>.blokkli.ddev.site …`.
- **Both Nuxt apps are ddev daemons.** Never start them.
  `ddev nuxt [control] status|start|stop|restart|logs`; read logs with
  `timeout 8 ddev nuxt logs`.
- **If the checkout is reachable through a symlink,** run `ddev start`/`restart`
  from the path ddev registered (`ddev list`); from the other path the site
  stays down.
- **Secrets live only in `.ddev/.env.web`** (gitignored), set with
  `ddev dotenv set .ddev/.env.web --<name>=…`, then `ddev restart`. Never read
  that file, never put a secret into Drupal config (no key in a settings form:
  it would be exported).
- **Never edit generated files by hand:** `build/drupal-schema.graphql`,
  `sandbox/drupal/blokkli-options-schema.json`,
  `sandbox/drupal/config/sync/frontend_routing.settings.yml`,
  `sandbox/frontend/app/graphql/fragment.easyTexts.graphql`.
- **The submodule** `sandbox/drupal/paragraphs_blokkli` is drupal.org's
  repository. No commits or pushes there unless asked; never
  `git submodule update` (it detaches the branch being worked on).
- **Content is code** (`sandbox/drupal/content`). What's done in the editor
  isn't exported; change the YAML and bake.
- **Anonymous access to the dev site is opt-in and local only:**
  `$settings['blokkli_playground_public'] = TRUE;` in the gitignored
  `settings.local.php`. Never in `config/sync`. Sandboxes ignore it; an E2E
  sandbox sets it for a request with the cookie `blokkli_e2e_public=1` (see "E2E
  tests").

## Map

| Path                                            | What                                                                                                                                        |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `.ddev/config.yaml`                             | Hostnames, the two daemons, SQLite (no db container), `composer install` on start                                                           |
| `.ddev/nginx_full/`                             | `nginx-site.conf` (all routing), `proxy.inc`, `headers.inc` (the CSP of responses without one), the 502 and "unknown sandbox" pages         |
| `.ddev/commands/web/{bake,bake-e2e,reset,nuxt}` | Container commands                                                                                                                          |
| `.ddev/commands/host/check-routes`              | The routing test table (also read by a unit test)                                                                                           |
| `.ddev/commands/host/deploy`                    | `ddev deploy`, on the hosted instance only (see "Hosting")                                                                                  |
| `.ddev/nuxt-daemon.sh`                          | Runs `nuxi dev sandbox/<app>` (hosted: its production build) on 127.0.0.1:3000 (frontend) or :3001 (control), logs to `/tmp/nuxt-<app>.log` |
| `sandbox/drupal/`                               | Composer root; `web/` docroot, `config/sync`, `content/`, `patches/`                                                                        |
| `sandbox/drupal/web/modules/custom/`            | `blokkli_sandbox`, `blokkli_playground`                                                                                                     |
| `sandbox/drupal/db/site.sqlite`                 | The dev site's database (gitignored)                                                                                                        |
| `sandbox/drupal/sandboxes/`                     | Gitignored: `_template/<lang>/`, `_template/e2e/` and one directory per sandbox                                                             |
| `test/e2e-drupal/`                              | The E2E tests against sandboxes: specs, `support/`, fixtures in `content/`                                                                  |
| `sandbox/frontend/`                             | The Nuxt app; `blokkli/` holds the agent's skills, tool and prompts                                                                         |
| `sandbox/control/`                              | The control app; its database is `sandbox/control/.data/control.sqlite`                                                                     |
| `build/drupal-schema.graphql`                   | The site's GraphQL schema, shared by the root config and the frontend                                                                       |

Neither Nuxt app has a `package.json`: both use the repo root's `node_modules`.

## Requests

Traefik sends every hostname to the web container's nginx on port 80.

- **The public server** (every host but the control app's):
  - Drupal paths go to an internal nginx server on `127.0.0.1:8888` (PHP-FPM): a
    first path segment from a fixed list (`admin`, `user`, `graphql`,
    `paragraphs_blokkli`, `media`, `system`, `sites`, `core`, `blokkli-sandbox`,
    …), with an optional `/en|/de|/fr` prefix and anchored to a whole segment;
    the entity forms (`/node/add`,
    `/node/<n>/edit|delete|revisions|translations|usage`, the same for
    `taxonomy/term`); the front controllers `/index.php` (not `/index.php/…`:
    Drupal would route the path after it) and `/update.php`, and
    `/.well-known/`.
  - The internal server runs PHP only for Drupal's front controllers (core's
    come with `/core`), and serves none of Drupal's source files (`.yml`,
    `.twig`, `.module`, `composer.json`, …).
  - Everything else goes to the frontend on `:3000`: pages, `/_nuxt/` (HMR) and
    `/api/blokkli/agent` (the agent's WebSocket, 1-day timeouts, at most 20 open
    connections per host: each has its conversation in memory).
  - Canonical entity pages (`/node/1`) are Nuxt's. An alias that starts with one
    of Drupal's segments isn't: a page "Comments" at `/en/comments` shows
    Drupal's page, without the editor.
- **The control host** sends every path to `:3001`, Drupal's included.
- **Sandbox hosts:** a map turns `<id>.blokkli.<domain>` into the id. The domain
  is ddev's `project_tld` (`ddev.site` locally); nginx has no domain of its own.
  Without `sandboxes/<id>/db.sqlite`, nginx answers 410 with
  `sandbox-unknown.html` (links to the claim page). A sandbox's public files are
  served only on its own host.
- **Every response** has `X-Blokkli-Upstream` (`nuxt`, `drupal`, `control`,
  `nginx`, `sandbox-unknown`) and a Content-Security-Policy:
  - the frontend's comes from nuxt-security, in strict mode
    (`sandbox/frontend/nuxt.config.ts`): a nonce per response,
    `'strict-dynamic'`, no `'unsafe-inline'` or `'unsafe-eval'`. The dev server
    allows inline styles, for Nuxt devtools and the error overlay; a build
    doesn't. A build enforces Trusted Types
    (`trusted-types vue dompurify blokkli default`): the editor's markup comes
    with its policy, the dependencies' through the page's `default` policy
    (`app/plugins/trustedTypes.client.ts`, DOMPurify). Builds also send
    `Cross-Origin-Embedder-Policy: require-corp`, so the Drupal pages the editor
    frames send it too (`sandbox/drupal/services.yml`,
    `paragraphs_blokkli.frame_embedder_policy`);
  - Drupal's comes from the `csp` module
    (`sandbox/drupal/config/sync/csp.settings.yml`): `script-src 'self'`,
    `style-src 'self'` (the module adds `'unsafe-inline'` to pages with CKEditor
    5), `img-src 'self' data:` (Claro's and Gin's icons). No Trusted Types:
    core's jQuery and htmx, CKEditor 5 and Gin pass strings to their sinks.
    `blokkli_playground` keeps htmx from adding its indicator styles
    (`Hook/HtmxHooks.php`). A few admin pages lose a style: Claro's sticky bar
    on listings, environment_indicator's toolbar colours;
  - every other response gets nginx's from `headers.inc`, only if the upstream
    sent none: the control app's, nginx's own pages and the files it serves.
  - nuxt-security's XSS validator is off for the editor's routes (it refuses
    markup), its request size limit is 16 MB instead of 2 MB for the save of the
    agent's conversation (stored whole), its rate limiter off everywhere (behind
    nginx every request comes from 127.0.0.1), and so is `removeLoggers`: Vite 8
    ignores it, and the E2E tests need the errors Vue logs. `xss` is pinned to
    1.0.15 (`overrides` in the root `package.json`): 1.0.16 crashes the
    validator (nuxt-security#767).
- **Mutations only as JSON:** nginx answers 415 to a request to
  `/api/graphql_middleware/mutation/…` whose content type isn't
  `application/json`. The middleware would read a `text/plain` or form body too,
  and run it with the session cookie: the hosts are same-site to each other, so
  `SameSite=Lax` doesn't stop a sibling's page from posting one. A JSON POST
  from another origin needs a CORS preflight, which nothing answers. A client
  that posts a mutation must send JSON (`useGraphqlMutation()` does).
- **Adding a Drupal path** means three places: the regex in `nginx-site.conf`,
  `sandbox/frontend/app/utils/drupalPath.ts` (`SiteLink` uses it to leave the
  SPA), and the table in `check-routes`. `test/unit/drupal-path.test.ts`
  compares the last two. Then run `ddev check-routes` (on the host).
- **Nuxt's server calls Drupal through nginx:** `runtimeConfig.drupalUrl` is
  `http://127.0.0.1`, the endpoint `/<lang>/graphql`, with the browser's cookie
  and `X-Forwarded-*` headers (`shared/utils/request.ts`). nginx makes
  `X-Forwarded-Host` the `Host`, so Drupal resolves the same sandbox.
- **Drupal's GraphQL endpoint is for Nuxt's server only:** on a sandbox's host,
  nginx answers `/graphql` with 403 unless the request comes from inside the
  container (`$blokkli_graphql_denied`). The browser goes through
  nuxt-graphql-middleware (`/api/graphql_middleware/`), which sends only the
  app's operations. The local dev site's endpoint stays open, for debugging. To
  ask a sandbox's Drupal directly, do it the way Nuxt does:
  `ddev exec curl http://127.0.0.1/en/graphql -H 'X-Forwarded-Host: <id>.blokkli.ddev.site' …`.
- **SSR only for anonymous visitors, and only locally**
  (`sandbox/frontend/server/middleware/spa.ts`): a session cookie,
  `blokkliEditing`/`blokkliPreview`/`blokkliMeasure` in the URL, or
  `IS_DDEV_HOSTED=true` gets the SPA.

## Drupal

- **Installed from config,** without a profile:
  `drush site:install --existing-config` (part of the bake). SQLite everywhere,
  `PRAGMA synchronous=NORMAL`, the entity cache in memory.
- **Languages:** en (Drupal's default), de, fr, each with a path prefix. The
  GraphQL request's language comes first in negotiation
  (`language-graphql-operation`), then the URL. Time zone Europe/Zurich.
- **Language order:** the content's original language first, then the config's
  weights (en, de, fr). The seed stores its `--source` in the state, which the
  templates and sandboxes copy, and `SourceLanguageOverride`
  (`blokkli_playground`) gives that language a lower weight. An override is
  never exported, so `drush cex` stays clean whatever the bake's language. The
  schema dump turns it off (below), so `build/drupal-schema.graphql` is the same
  whatever the bake's language.
- **Theme:** Gin for everything Drupal renders (admin and the login). The
  frontend shows Drupal's toolbar and local tasks through vuepal.
- **Hosts** (`paragraphs_blokkli.settings.yml`, `enabled_types`): the node types
  `editorial` (editorial page), `page` (detail page), `news`, `event`, `office`,
  `publication`, and the config pages `footer` and `site`
  (`translatable_config_pages`). The front page is `/node/1`, an editorial page.
- **Pasted text** (`paragraphs_blokkli.settings`, `clipboard_text_paragraphs`)
  becomes a text or a title. The editor offers only the types whose field can
  hold it: a text longer than a title's 255 characters becomes a text without
  asking.
- **Block options** are validated against
  `sandbox/drupal/blokkli-options-schema.json` (`schema_file`), which the
  frontend's build writes (`schemaOptionsPath`). After changing a block's
  options: `ddev nuxt restart` regenerates it; commit it.
- **The GraphQL server** `graphql` (`core_composable` schema, `/graphql`).
  Custom fields come from the modules' schema extensions. vuepal's route queries
  need the route's `metatags` (metatag, `graphql_metatag_schema`) and
  `RedirectUrl.redirect` (the `redirect` module and entity type; its
  `auto_redirect` is off, as in the starterkit).
- **Roles and test users** (`content/users.yml`, no passwords:
  `ddev drush uli --name="Anna Keller"`; `ddev drush uli` is the admin, uid 1):

  | User         | Role                                 | Can                                                                                                  |
  | ------------ | ------------------------------------ | ---------------------------------------------------------------------------------------------------- |
  | Anna Keller  | `content_editor` ("Editor")          | everything editorial, any media, templates, library, scheduling, the agent                           |
  | Marc Brunner | `reviewer` ("Head of department")    | view, comment, review; no editing                                                                    |
  | Élodie Favre | `translator` ("Translator (French)") | translate, edit translations; can't take over an edit state                                          |
  | Jonas Weber  | `restricted_editor`                  | edit, but not charts or others' media, can't add or delete sections, nor publish what is unpublished |

  All four have `view any unpublished content` (contrib `view_unpublished`),
  `use paragraphs blokkli agent` and `view any blokkli entity label` (the list
  of all pages: "Switch page" and "Import from an existing page"). The two
  editor roles may export and import paragraphs (`transfer blokkli paragraphs`).
  Anna and Élodie may publish what is unpublished
  (`administer node published status`), Jonas only saves it. Élodie can't take
  over an edit state: it covers every language, so she would take over the
  editors' unfinished changes.

- **Access:** the anonymous role only has `view media`, so a site is private
  ("This sandbox is private", `app/error.vue`). `blokkli_playground`'s
  `AnonymousViewerAccessPolicy` lets anonymous visitors in while their session
  has a valid preview grant ("Preview on smartphone"), or when the local
  `blokkli_playground_public` flag is set (ignored in sandboxes, but an E2E
  sandbox sets it for a request with the cookie `blokkli_e2e_public=1`).
- **Composer:** `paragraphs_blokkli` comes from the submodule through a path
  repository (symlinked to `web/modules/contrib/paragraphs_blokkli`). Patches
  are in `sandbox/drupal/patches/` and `composer.json`
  (`composer-exit-on-patch-failure`).
- **Duplicate uploads:** the `filehash` module keeps every file's SHA-256, so an
  upload with the content of a media's file gets that media
  (`MediaUploader::findDuplicate()` in `paragraphs_blokkli`). filehash's own
  check (`dedupe`) stays off: it would refuse the file.
- **Rokka** is only there to try uploads to it. `drupal/rokka` is installed but
  not enabled, and settings.php gives it `ROKKA_API_KEY` and `ROKKA_ORG` (never
  in an E2E sandbox). Try it in a throwaway sandbox, never on the dev site,
  whose config would be exported:

  ```bash
  ddev drush blokkli-sandbox:create rokka1
  ddev drush --uri=https://rokka1.blokkli.ddev.site en rokka -y
  ddev drush --uri=https://rokka1.blokkli.ddev.site cset field.storage.media.field_media_image settings.uri_scheme rokka -y
  ddev drush --uri=https://rokka1.blokkli.ddev.site cset rokka.settings enable_manual_alt_tag true --input-format=yaml -y
  ddev drush --uri=https://rokka1.blokkli.ddev.site cr
  ```

  New images then go to Rokka; the seeded ones stay where they are. Delete the
  media and their files before the sandbox: deleting a sandbox leaves its images
  on Rokka. Rokka only describes images (the alt texts) for paying
  organisations; the others get a 403, and the dialog says that no alt text
  could be generated.

### blokkli_sandbox

- `SandboxManager` and the drush commands
  `blokkli-sandbox:create <id> [--source=en|de|fr] [--expires=<unix>] [--idle=<seconds>] [--premium]`,
  `:update <id>` (`drush deploy` on its site, then its translations),
  `:delete <id>`, `:list`. They run on the dev site. `:check-translations`
  (`SandboxTranslationCommands`) is the one `:update` runs on the sandbox's
  site.
- `/blokkli-sandbox/login/{token}` (`SandboxLoginController`): verifies the
  token (`LoginToken`), logs the user in, redirects to the front page's editor
  (`/<lang>?blokkliEditing=<uuid>`) or to `?destination=`.
- `LastUseSubscriber` touches `sandboxes/<id>/last-use` at most once a minute;
  the control app reads its mtime.
- `UploadQuotaSubscriber`: 100 MB of uploads per sandbox.
- GraphQL `Query.sandbox` (`expires`, `idleLifetime`, `logins`): null for
  anonymous users, on the dev site, and in sandboxes without an expiry.
- A route for image style derivatives under a sandbox's files, so a new sandbox
  serves derivatives without rebuilding its router.
- Session cookies are host-only (`BlokkliSandboxServiceProvider`), so the dev
  site's login doesn't reach sandboxes.

### blokkli_playground

- Drush `blokkli-playground:seed [--source] [--content] [--compositions]`
  (refuses when nodes exist; rebuilds node access at the end; `--compositions`
  is the bake's file of signed compositions) and
  `blokkli-playground:template <dir>` (image derivatives, router, a GraphQL
  warm-up, then `VACUUM INTO <dir>/db.sqlite`, switched to WAL mode: otherwise
  the first parallel requests to a fresh copy race to switch it, and the losers
  fail with "database is locked").
- Drush `blokkli-playground:schema <file>`, which `bun run drupal:schema` runs:
  the GraphQL schema as a site baked in English has it. It turns the language
  order's override off and builds the schema anew: the cached one may come from
  a request with the override.
- The access policy above; class-based hooks (`src/Hook`): previews of
  unpublished entities, menu access, an event's `unpublish_on` from its date.
- Editor plugins: conversions (link → text, text ↔ title) and the transform
  "search and replace", derived per language (`search_and_replace:de`): a
  transform gets no language.
- What's rendered differs from what's stored, as on real sites; the agent's
  `processed-text` E2E tests rely on it:
  - A text filter on `basic_html`, after `filter_html` (which would remove its
    output): every http(s) link gets `target="_blank"` and a visually hidden
    "(opens in a new tab)" after it (`.visually-hidden` in `.rich-text`).
  - Swiss spelling: titles and leads (`fieldTitle`, `fieldLead` of every
    paragraph and node type) are resolved with "ss" for "ß"
    (`SwissSpellingExtension`, resolvers on the interfaces `Paragraph` and
    `Node`). The stored value keeps its "ß".
- Search: a Search API processor that indexes paragraph text (library items
  included) and `Query.search(text, offset, limit)`.
- Focal points: the image media's form displays use the `focal_point` module's
  widget, so the upload dialog sets the point on the image's preview.
  `FieldItemTypeImage.focalPoint` (`FocalPointExtension`) reads it from the
  file's crop, in percent; `Media/Image` crops around it (`object-position`).
- Media forms: a checkbox "Licensed", and a licence shown and required while
  it's ticked, through `#states` (`MediaFormHooks`). The upload dialog applies
  such states; this is the site's example, on every site so that it can always
  be tried. Neither is a field, so neither is saved.
- Editing a selected media: `media_library_edit` puts a pencil on the media in
  every media library widget (`show_edit`, a third-party setting of the widget),
  which opens the media's form in a dialog. Only on a media that the user may
  update. The seeded media belong to the admin: the editor (the claim page's
  user) has `edit any <type> media`, so that she can fix a missing alt text that
  the analyzer reports; the restricted editor only `edit own <type> media`,
  which the referenced entities E2E test needs.
- Alt texts: `PlaceholderAltTextGenerator` gives the upload dialog's "Generate"
  button a text for every image, a placeholder that says what it is (this site
  has no service that describes images). It's on every site, so that the button
  can always be tried, and comes after a generator of a real service (priority
  -100).
- Moves the config pages' canonical route to `/blokkli/config-page/{id}`.
- `tests/modules/blokkli_playground_test`, only in E2E sandboxes (`bake-e2e`
  installs it): allows the widget on pages, fakes YouTube and Vimeo, shares the
  status and the scheduler's dates of news between their translations, makes a
  teaser's link and media and a news item's hero image translatable (the editor
  then asks whether a drop changes them in all languages), maps documents to the
  widget's links (`field_link_items`), leaves a detail page's related topics
  (`field_related`) out of the fields that blökkli manages ("Restrict paragraph
  fields"; the editor shows them as they're stored), validates a page's
  paragraphs fields too (`validation_types`; the site validates only
  paragraphs), and adds the roles `comment_reader` (a reviewer who may read
  comments but not post them) and `comment_administrator` (one who administers
  comments). Neither has `view any blokkli entity label`: they are the roles
  without the list of all pages.

## Sandboxes

On disk:

```
sandbox/drupal/sandboxes/_template/<lang>/   db.sqlite, files/{media,media-icons,styles}
sandbox/drupal/sandboxes/<id>/               db.sqlite, private/, tmp/, lifetime.json, last-use, e2e
sandbox/drupal/web/sites/default/files/sandboxes/<id>/   its public files
```

- **settings.php decides the site from the host:** a host that ends in one of
  `DDEV_HOSTNAME`'s wildcards (`*.blokkli.ddev.site`) is a sandbox. Its id must
  match `/^[a-z0-9]{2,32}$/` (as in nginx) and its `db.sqlite` must exist,
  otherwise settings.php throws. A sandbox gets its own database, files, private
  and temp directories, hash salt (`hash_hmac(id, DRUPAL_HASH_SALT)`) and
  trusted host. The cache bins `bootstrap`, `config`, `discovery` and `routes`
  use the database instead of APCu, which would grow with every sandbox; APCu's
  prefix is shared, so the class loader and file cache exist once for all sites.
  Compiled Twig and CSS/JS aggregates are the dev site's.
- **Creating** copies the template's files, creates `private/` and `tmp/`,
  writes `lifetime.json` when there's an expiry or `--premium`, and copies the
  database last (`.tmp`, then a rename): an existing `db.sqlite` means a
  complete sandbox. **Deleting** removes `db.sqlite` first.
- **On deploy**, the control app decides (`scripts/deploy-sandboxes.ts`,
  `server/utils/deploySandboxes.ts`, run with tsx while the app is stopped: Bun
  has no `node:sqlite`). A premium row the cleanup keeps (`expires()`) is
  updated: `drush blokkli-sandbox:update <id>` runs `drush deploy` on its site
  (database updates, config import), so it keeps its content, files, row and
  access links. Then `blokkli-sandbox:check-translations` and `locale:update`
  import the translation files that changed, by their content's hash: the
  modules' own. `locale:check` would ask drupal.org about every project
  (`use_source: remote_and_local`); drupal.org's files came with the template.
  Every other sandbox is deleted and its row marked, drush-made ones included. A
  sandbox whose update or deletion fails stays as it is, and the others go on.
  Without the control app's database, the script refuses to delete anything. A
  weekly deploy still refreshes the templates' seeded dates; a premium sandbox
  keeps the content it was created with.
  `test/e2e-drupal/sandbox-update.test.ts` runs an update with a schema change
  (`blokkli_sandbox_update_test`) and a changed translation file in an E2E
  sandbox.
- **`lifetime.json`** (`{expires, idle, premium}`) is for Drupal: the `sandbox`
  query (the "Sandbox" button) and the agent. The agent's secret is only set on
  the dev site and in sandboxes with `"premium": true`; without it,
  `paragraphsBlokkliAvailableFeatures.agent` is false and the editor hides the
  agent.
- **Drush-made sandboxes never expire:** only the control app deletes, and only
  its own. They show no "Sandbox" button unless created with `--expires` (e.g.
  `--expires=$(($(date +%s) + 86400)) --idle=7200`).
- **Every database caches the container, the router and the plugin
  definitions.** After changing services, routes or a plugin's attribute (e.g. a
  mutation's `version`, which new mutations are stored with): `ddev drush cr`
  (dev site), the same with `--uri` for a sandbox, and a bake so that new
  sandboxes get it. The E2E template's fingerprint covers the plugins, so the
  next E2E run bakes it.
- **Logins** are `<payload>.<signature>`: base64url JSON
  `{sandbox, user, expires}` and base64url HMAC-SHA256 with
  `NUXT_SANDBOX_LOGIN_SECRET`. The control app makes them
  (`server/utils/loginToken.ts`), Drupal checks them (`LoginToken.php`): the
  signature, the sandbox id, the expiry. The control app's are valid for 5
  minutes.

## Bake and reset

`ddev bake [--source=en|de|fr] [--compile-url=<url>]` (about 35 s):

1. compiles and signs the content's compositions (`content/compositions/`,
   `.ddev/compile-compositions.sh`):
   `bun run blokkli composition compile --strict` posts each source to the
   frontend's compile route (`--compile-url`, `http://127.0.0.1:3000` by
   default) into a temp file. So the frontend must run, with
   `NUXT_BLOKKLI_AUTH_SECRET` and the composition keys; a source that fails,
   warnings included, stops the bake before anything changes (what the compiler
   checks: the `composition` skill);
2. deletes the dev site's database and media files;
3. `drush site:install --existing-config` (with the interface translations);
4. `drush blokkli-playground:seed --source=<lang> --compositions=<file>`;
5. `drush search-api:index`, `drush cr`;
6. `drush blokkli-playground:template sandboxes/_template/<lang>` and copies the
   media files into the template.

- `--source` is the content's original language; the others become translations.
  The control app offers exactly the languages with a template.
- The dev site keeps the last bake. `ddev reset [en|de|fr]` (default `en`)
  copies a template back in milliseconds: use it after trying things in the
  editor.
- A bake changes no existing sandbox: delete and create it again.
- Bake after changing config, content or `blokkli_sandbox`/`blokkli_playground`,
  every language with a template: `ddev bake`, `ddev bake --source=fr`, then
  `ddev bake --source=de` (or `ddev reset de`) to leave German on the dev site.

## Content

YAML in `sandbox/drupal/content` (format: its `README.md`): users, media, terms,
library items, `nodes/<key>.yml`, templates, config pages, menus, comment
threads, `texts.csv` (the frontend's UI strings).

- Everything is validated before anything is written; one transaction.
- Text is a map per language; a missing language falls back to the source.
- Dates can be relative to the bake. `outdated: [fr]` flags a translation.
- Block options go into `options:`, as stored by blökkli.
- **UUIDs are UUIDv5 of the keys** (`node:<key>`, `paragraph:<key>`, …), stable
  across bakes. The welcome page's query uses them: renaming a key breaks it.
- `nodes/home.yml` is node 1, the front page.

## E2E tests

`test/e2e-drupal/` drives the editor against sandboxes of this site, on the
host, with ddev running: `bun run test:e2e-drupal` or
`bun run verify -- e2e-drupal`. Writing specs: the `e2e-testing` skill.

- **The template `_template/e2e`** comes from config and the fixtures in
  `test/e2e-drupal/content` (the seed format), not from
  `sandbox/drupal/content`. `ddev bake-e2e` installs into a scratch sandbox
  (`e2ebake`), so the dev site stays as it is. vitest's global setup bakes when
  its fingerprint changes: config, the seed code, the fixtures, the fakes,
  `bake-e2e`, the dumped GraphQL schema, `blokkli_playground`'s hooks and the
  plugins of the module and the custom modules (the template caches the schema,
  the container and the plugin definitions), what the fixtures' compositions are
  compiled with (the compiler, the sandbox's composition config, the children's
  components, `compile-compositions.sh`) and the environment's public keys, and
  the date (seeded dates are relative to the bake). About 25 s. `bake-e2e`
  compiles the fixtures' compositions like `ddev bake`, with the frontend's
  daemon.
- **One sandbox per vitest worker:** `e2e1`, `e2e2`, … (`VITEST_POOL_ID`).
  `resetSandbox()` makes it a fresh copy of the template in about 20 ms: plain
  file copies on the host, the database last. Each spec file resets in
  `beforeAll`. The sandboxes stay after a run, to look at a failure:
  `ddev drush --uri=https://e2e1.blokkli.ddev.site uli`.
- **A reset ends the sessions** (they're in the database). Specs log in with a
  token signed like the control app's (`loginPath()`).
- **The marker file `e2e`**, written by the reset, makes an E2E sandbox for
  settings.php: it discovers test modules (`extension_discovery_scan_tests`) and
  never gets DeepL's key. The reset also writes `lifetime.json` with
  `"premium": true`, for the agent.
- **Anonymous visitors:** for a request with the cookie `blokkli_e2e_public=1`,
  settings.php sets `blokkli_playground_public` in an E2E sandbox (never on the
  hosted site): the visitor sees the pages, rendered on the server. Without the
  cookie, the sandbox stays private, so the other specs are unchanged.
  `openAnonymousPage(sandbox, { public: true })` (`support/session.ts`) sets it,
  for `features/hydration`. Nothing crosses Drupal's caches: the access policy
  is cache-optional and varies by the cookie, and Nuxt's server only POSTs to
  Drupal.
- **No real requests:**
  - DeepL: the template has `paragraphs_blokkli_deepl_test` (in the submodule)
    enabled. Its client never reaches DeepL: a text comes back as `[FR] <text>`,
    and one containing `[deepl-error]` fails the request.
  - The agent: `openEditor()` always gives it a mock script, an empty one by
    default. Then neither the conversation, the routing nor the field edit
    stream calls the model (the `agent-e2e-testing` skill). A spec of the
    conversation restore uses a script too, with a `restore` entry.
  - YouTube and Vimeo: `blokkli_playground_test`'s `VideoFake`, an `http_client`
    middleware, answers the requests of a remote video: oEmbed's providers list,
    the video's data ("A video on YouTube", always) and its thumbnail.
- **The widget** (`widget`) is a paragraph type for the tests: an option of
  every type and the field combinations the demo has no use for. Its config and
  component are part of the site (the frontend is one build), but no field
  allows it, so only E2E sandboxes have widgets (`blokkli_playground_test`).
- **The fixtures are the tests' own:** users (one per role, and a second content
  editor, all with an English UI), config pages, menus and nodes. A paragraph a
  spec refers to gets a `key`; its UUID is `seedUuid('paragraph', key)`. Content
  the site doesn't allow is marked `invalid: true` (see the content README):
  `nodes/broken.yml` has a title in a gallery, `nodes/misplaced.yml` a call to
  action on a page. Users and nodes marked `deleted: true` are deleted after
  seeding: Nora Huber's comment has no author, the notification about
  `nodes/removed.yml` no page.
- **They run against the dev server** (`ddev nuxt`) locally, and against the E2E
  build on GitHub (see Checks): both have the agent's mock and the Test Cases
  sidebar. They typecheck with the frontend: `typecheck:sandbox-frontend` covers
  `test/e2e-drupal/`.

## The control app (`sandbox/control/`)

- **`/`** redirects by `Accept-Language` to `/de`, `/fr` or `/en` (German by
  default), keeping `?invitation=`.
- **The claim page** (`app/pages/[lang].vue`): its language is also the
  content's; languages without a template are disabled. It posts
  `{ source, invitation, turnstile }` to `/api/claim` and follows the URL it
  gets.
- **`/api/claim`:**
  1. checks the source;
  2. checks Turnstile (unless there's an invitation, or no secret);
  3. with an invitation, uses it up (410 if used); without one, applies 3 claims
     per IP and hour (an HMAC of the IP; locally everyone shares one address)
     and at most 100 active normal sandboxes;
  4. inserts the row before copying (node:sqlite is synchronous, so parallel
     claims see each other);
  5. runs `drush blokkli-sandbox:create <random 10-char id> --source=…` with
     `--expires` and `--idle=7200` (24 h, 2 h idle) or `--premium` (21 days);
  6. with an invitation, creates an access link for Anna Keller with the
     invitation's note;
  7. returns a login URL for Anna Keller with
     `?destination=<welcome page in the source language>` (`sandboxLoginUrl()`).
     Errors carry a code (`shared/utils/claim.ts`) that the page translates.
- **`/admin`** (basic auth with `NUXT_ADMIN_PASSWORD`; open locally without one,
  503 when hosted): the sandboxes, the invitations and the access links; makes
  invitation links (`/?invitation=<token>`), each good for one premium sandbox,
  and access links. Requests to `/admin` and `/api/admin` other than GET are
  refused when `Sec-Fetch-Site` (or `Origin`) says another site: browsers resend
  basic auth with any request.
- **Access links** (`/access/<token>`, table `access_links`): log into a premium
  sandbox as one of the test users (`shared/utils/testUsers.ts`, compared with
  the content by a unit test), as often as needed, until revoked or the sandbox
  is gone. Each opening makes a fresh 5-minute login to the welcome page
  (`accessLinkTarget()`); Drupal never sees the access link's token. Unknown,
  revoked or gone: the claim page with `?access=unknown|gone`. The token is the
  credential: nginx doesn't log `/access/`, revoking posts it in the body.
  Revoking ends the link, not the sessions it opened. Access links die with
  their sandbox. `ddev deploy` keeps premium sandboxes, so their access links
  stay, and deletes the others.
- **A used invitation logs in again** (`server/middleware/invitation.ts`): a GET
  of `/`, `/<lang>` or `/<lang>/` with `?invitation=` opens the access link its
  claim made (`invitations.access_link`), as `/access/<token>` would, but with
  the invitation's language. That link answers for a gone sandbox, revoking it
  ends the invitation's logins, and the admin page marks it. nginx doesn't log
  the control app's requests with `invitation=` in the query, and the app's
  `Referrer-Policy: strict-origin` keeps the claim page's requests from sending
  it as their Referer. `/api/claim` still answers 410 for a used invitation.
- **The task `sandbox:cleanup`** runs every 5 minutes: it deletes sandboxes past
  `min(created + 24 h, last use + 2 h)` (premium: created + 21 days) and marks
  rows of sandboxes that are gone. Rows are never removed.
- It reuses the frontend's stylesheet (its `main.css` imports the frontend's and
  adds the `Logo` folder as a Tailwind `@source`), the `Logo`,
  `shared/utils/{languages,welcome}.ts` and the `public` folder (the favicon,
  `dir.public`), by relative path.

## The frontend (`sandbox/frontend/`)

- **blökkli comes from source** (`../../src/module`, its sub-modules from
  `../../src/modules/*`): changes in `src/` hot-reload here. Module order
  matters: graphql-middleware before blökkli, vuepal before
  language-negotiation.
- **Auto-imports are on** (as in a consumer project). Helpers go into
  `app/utils/`, code shared with the server into `shared/utils/`, never next to
  a component (Nuxt registers every file in `app/components/` as a component).
  Still imported: types, npm packages, `#blokkli/...`, and components used as
  values (`:is`).
- **Routing:**
  - **Route queries**, as in the starterkit: the page, and only the page, loads
    its route with `useRouteQuery('<name>')`, one of vuepal's `routeQueries`
    (`nuxt.config.ts`; the node fragments select `__typename`). vuepal's
    `useDrupalRoute()` sets the metatags and hands the breadcrumb
    (`useBreadcrumb()`) and the language links (`useLanguageLinks()`, else the
    page's `languageMapping`) to the layout. `useRouteQuery` is vuepal's
    `useDrupalRouteQuery` except that an error keeps Drupal's status (403: the
    private sandbox's page, not a 500). Every page ends with
    `await renderPageDependencies()` (nuxt-page-dependencies; a build fails
    without it): the layout's header renders after it.
  - `pages/[...slug].vue` runs the `slug` route query and renders `Node<Bundle>`
    by `__typename`; `pages/index.vue` is the front page (`HomeHero` and the
    editorial page, `useEditorialRoute()`).
  - Overviews and search (`events`, `news`, `publications`, `search`) are
    frontend routes: `definePageMeta` with `languageMapping` and
    `drupalFrontendRoute`; the page loads its node (`useEditorialRoute()`) and
    `FrontendRoute` renders it. vuepal writes their paths into
    `config/sync/frontend_routing.settings.yml`; Drupal locks their nodes'
    aliases. Commit that file.
  - `welcome.vue` (`/en/welcome`, `/de/willkommen`, `/fr/bienvenue`) is
    Nuxt-only: its texts are in `app/utils/welcomeTexts.ts`, its paths also in
    `shared/utils/welcome.ts` (the control app's redirect target).
  - `/<lang>/design-system` documents the design system, with mockups.
  - `blokkli/template/[id]` and `blokkli/library-item/[id]` edit templates and
    library items, at their canonical URLs; `embed/fee-calculator` is embedded
    in a page.
  - `layouts/drupal.vue`: the toolbar (vuepal), the local tasks and the
    "Sandbox" button (`SandboxInfo`, shown when the `sandbox` query isn't null),
    the header (`ConfigPageSite`) and footer (`ConfigPageFooter`), both editable
    config pages, and the main menu, from `useInitData()`
    (`plugins/initData.ts`: the `initData` query, once per language; empty for
    anonymous users, who get a 403). The header is in `<NuxtPageDependency>`.
    Its title template appends the site name (the site config page's); Drupal's
    metatag gives the page's part: a node's title and lead (the bundle
    defaults), a config page's label, the front page only its lead. metatag's
    shipped defaults stay as shipped: locale translates their shipped values
    into de and fr at every install.
  - `public/favicon.ico`: the coat of arms (`Logo`), 16 and 32 px drawn on whole
    pixels. The control app serves it too.
- **Hosts** (`components/Node/*`): each wraps its fields in `BlokkliProvider`.
  The detail page (`Node/Page`) has the sidebar layout: main field, the office's
  contact, related topics (`field-list-type="related"`), and an aside with the
  table of contents and `field_aside` (`sidebar`). The table of contents lists
  the titles of the main field whose option "In the table of contents" is on; a
  heading's id is its title's "Anchor" option, or else its title as a slug
  (`anchorId()`). The site config's fields use the field list types `notice`,
  `service` and `quick_links`, the footer's `footer`.
- **Paragraphs** (`components/Paragraph/<Bundle>/index.vue`, found by the drupal
  module's default pattern): `defineBlokkli`, a `fragment.graphql` next to it,
  variants with `renderFor` per field list type or parent (e.g.
  `Title/Sidebar.vue`, `Link/InList.vue`). Fragments
  (`Paragraph/BlokkliFragment/*`) must be allowed by name on the field
  (`allowed-fragments`): `today` and `quick_links` on the front page,
  `office_pages` on offices. `Paragraph/BlokkliFragment/Hydration` has the E2E
  tests' fragments, one per value of `hydrate` and one without it, only where
  the Test Cases sidebar is (Nuxt's `ignore`); the same goes for the tests'
  `Texts`, `EditableComponent` and `RepeatedTexts`.
- **`hydrate`** (on pages rendered on the server, see "Requests"): `never` for
  the static paragraphs (Title in both variants, Text, Table, Image, Video),
  `visible` for Chart and Accordion. The paragraphs with a `SiteLink` and the
  containers hydrate with the page.
- **Pictures of the blocks** (the add list's `image.png` next to each
  paragraph's component, 600 × 400, shown at 300 × 200):
  `bun run sandbox:block-images [bundle…]` on the host takes them, in a sandbox
  of its own from the German template. Each is a block of the page "Blöcke"
  (`content/nodes/blocks.yml`, keys `blocks-<type>`; the banner is the site's
  notice, `notice-banner`), alone on `pages/block-image/[uuid]` (dev server
  only, Nuxt's `ignore`). Per type, `scripts/block-images/index.ts` sets the
  window's width (the layout and its media queries), how much the picture shows
  across (300 is the block's own size; a part of a large block is fine) and
  where it starts. After a change to a block's look or its content on that page:
  bake, run it, commit the pictures. A new picture reaches the editor after
  `ddev nuxt restart`. None for video (the content has no remote video),
  `from_library` and fragments (their components are blökkli's).
- **Containers:** `container-content` and `container-wide` (`main.css`) never
  depend on ancestors. A block has its own container only when
  `useHasContainer()` says so: not nested, in the `default` field list, not on a
  detail page (whose `article` is the container). Its width option
  (`useBlockWidth`) and its space above (`useBlockSpacing`, by the block before
  it) follow the same context. Reason: while dragging, the editor renders a copy
  of the block without its ancestors.
- **GraphQL documents:** `app/graphql/` (queries, shared fragments) and next to
  components; all of `app/**/*.graphql` is loaded. Every paragraph fragment must
  be in the `paragraph` union
  (`components/Paragraph/fragment.paragraph.graphql`, leaves in
  `fragment.paragraphLeaf.graphql`): the edit state loads blocks through it, so
  a missing one has empty props while editing. `pbMutatedEntity` lists the host
  fields the editor updates live. An invalid document makes the daemon hang on a
  prompt (nginx: 502): fix it, then `ddev nuxt restart`.
- **The schema loop:** change the module (submodule) → `ddev drush cr` →
  `bun run drupal:schema` (container; dumps `build/drupal-schema.graphql`, the
  daemon restarts) → `bun run dev:prepare` for the root types.
- **UI strings:** `$texts('key', 'English default')` (nuxt-easy-texts), stored
  in Drupal's texts module, seeded from `content/texts.csv`. Pages outside
  Drupal's reach (welcome, the control app) keep their texts in code.
- **Styling:** Tailwind v4 with its own theme in `app/assets/css/main.css`.
  Default colours, text sizes, fonts, radii, shadows and containers are removed
  (the editor's CSS defines the default names); there are no
  `tracking-*`/`leading-*` utilities. Swatches in the editor use the `-mid`
  colours. Icons come from `app/assets/symbols/*.svg` (`<SpriteSymbol>`).
- **The agent's project pieces** are in `sandbox/frontend/blokkli/` (`skills/`,
  `tools/get_town_data`, `prompts/`), next to `nuxt.config.ts`, not in `app/`.
  Their DE/FR strings are in `blokkli.translations` in `nuxt.config.ts`.
  `enableMock` lets a client replay a scripted conversation instead of the
  model: on for the dev server and the E2E build (`SANDBOX_E2E_BUILD=true`), off
  in the hosted build. The config refuses to make an E2E build when hosted.
- **The Test Cases sidebar** (`blokkli/features/test-cases/`): triggers for
  flows that are hard to reach otherwise, also `window.__BLOKKLI__.test` for the
  E2E specs (the `e2e-testing` skill). Only where the agent's mock is: the
  hosted build ignores its folder, and the hydration tests' fragments (Nuxt's
  `ignore`; `devOnly` would leave them out of the E2E build too).
- **The model test's panel** (`blokkli/features/model-test/`): the cases of the
  agent's model test (`cases.ts`), each with a link to its page and its prompts,
  which a click puts into the agent's input. It stores a conversation with its
  transcript as a file under `tmp/agent-test/`, through
  `/api/model-test/transcript` (`server/dev/modelTest.ts`). `devOnly`, and the
  route is one of `serverHandlers` on the dev server only: it writes what a
  client sends to the disk. How a run is made: the `agent` skill's
  `model-test/README.md`.
- **The styleguide** (`blokkli/features/styleguide/`): the editor's components
  and their variants, from the app menu or `?bkOverlay=styleguide`. A
  component's `story.ts` sits next to it in `src/`; snippets and examples are in
  the feature's folder, all listed in its `registry.ts`. `devOnly`: only on the
  dev server. The editor's CSS skips `sandbox/` but scans `blokkli/features/`
  (`css/index.css`), so the classes of these templates exist.
- **Server:** `/api/chart-data[/id]` (the charts' data sources, also used by the
  agent's tool); `server/graphqlMiddleware.serverOptions.ts` picks the endpoint
  by the client context's language. `app/graphqlMiddleware.clientOptions.ts` has
  a `@ts-ignore`: the server typecheck checks that file with Nitro's
  `useCurrentLanguage`, which takes an event; the code only runs in the app.

## Environment

| Variable                                                      | Read by                                                                                 | Without it                                      |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `NUXT_SANDBOX_LOGIN_SECRET`                                   | settings.php, the control app                                                           | a public fallback (hosted: settings.php throws) |
| `DRUPAL_HASH_SALT`                                            | settings.php                                                                            | a public fallback (hosted: throws)              |
| `NUXT_BLOKKLI_AUTH_SECRET`                                    | settings.php (dev site, premium sandboxes), the frontend, the bakes                     | no agent, no compositions, no bake              |
| `NUXT_BLOKKLI_COMPOSITION_PRIVATE_KEY`                        | the frontend (`bun run composition:keys` makes a pair)                                  | no compositions, no bake                        |
| `NUXT_PUBLIC_BLOKKLI_COMPOSITION_PUBLIC_KEYS`                 | the frontend: the private key's public half, as a JSON list                             | no composition renders                          |
| `NUXT_BLOKKLI_AGENT_API_KEY`                                  | the frontend                                                                            | the agent only replays mock scripts             |
| `DEEPL_AUTH_KEY`                                              | settings.php (not in E2E sandboxes)                                                     | no DeepL translation                            |
| `ROKKA_API_KEY`, `ROKKA_ORG`                                  | settings.php (not in E2E sandboxes)                                                     | no uploads to Rokka in a sandbox set up for it  |
| `NUXT_ADMIN_PASSWORD`                                         | the control app                                                                         | `/admin` open locally, 503 when hosted          |
| `NUXT_TURNSTILE_SECRET_KEY`, `NUXT_PUBLIC_TURNSTILE_SITE_KEY` | the control app                                                                         | no captcha                                      |
| `IS_DDEV_HOSTED`                                              | settings.php, the control app, the frontend's SSR rule, `nuxt-daemon.sh`, `ddev deploy` | local behaviour                                 |
| `DDEV_HOSTNAME` (ddev)                                        | settings.php, the control app (`sandboxUrl`)                                            | —                                               |

`DRUSH_OPTIONS_URI` is set to the primary URL in `config.yaml` (ddev only does
that with settings management, which is off).

## Hosting

The same ddev project runs on a server, for internal use (the hosted instance).

- **The switch** is `.ddev/config.local.yaml` (gitignored) on the server:
  `IS_DDEV_HOSTED=true` in `web_environment`, and `project_tld: <domain>`. The
  hosts then have the local shape under that domain: `blokkli-control.<domain>`
  (the claim page), `<id>.blokkli.<domain>` (sandboxes), `blokkli.<domain>`.
  settings.php and the control app take them from `DDEV_HOSTNAME`.
- **nginx tells hosted from local by the domain** (`$blokkli_local`: a
  `ddev.site` host is local). Hosted, `blokkli.<domain>` redirects to the claim
  page: the default site is only what the templates are baked from. Drupal's
  GraphQL endpoint answers only Nuxt's server. The ddev router passes on only
  the project's hostnames, so no `ddev.site` host reaches the hosted nginx
  (check it on the server). Not `additional_fqdns`: the `ddev.site` names would
  stay, and `sandboxUrl()` would pick their wildcard.
- **The Nuxt apps run their production builds** (`nuxt-daemon.sh`:
  `node sandbox/<app>/.output/server/index.mjs`), never a dev server, which
  serves any file of the repository and runs Nitro's tasks for anyone.
  `bun run sandbox:build` builds both (about 20 s). It first runs
  `sandbox:prepare`, for a fresh checkout: the gitignored `output.css` and
  `changelog.json`, and the `.nuxt` folders that the `tsconfig.json` files
  reference (the build fails without them, though it builds elsewhere). It
  prepares them with `NODE_ENV=development`, as the dev servers have them:
  `nuxi prepare` otherwise counts as a build, which ignores the dev-only page of
  the block pictures, and GitHub's typecheck fails on it. A production build has
  its own build directory (`$production.buildDir`, under `node_modules/.cache`),
  so it can run next to the dev servers; `nuxi build` empties its build
  directory. To try a build locally, start it on a spare port in the container
  (`NITRO_HOST=127.0.0.1 NITRO_PORT=3010 node sandbox/frontend/.output/server/index.mjs`)
  and ask it with curl and the `X-Forwarded-*` headers that nginx sends.
- **What else changes when hosted:** settings.php throws without
  `DRUPAL_HASH_SALT` and `NUXT_SANDBOX_LOGIN_SECRET`, also for drush; `/admin`
  answers 503 without `NUXT_ADMIN_PASSWORD`; the frontend renders no page on the
  server.
- **`ddev deploy`** (a host command): moves the checked-out branch to GitHub's
  (a rewritten one is reset to, unless the checkout has local changes), updates
  the submodule, runs composer and bun, and builds both apps into `.output-next`
  (`SANDBOX_OUTPUT_DIR`) while the running ones keep serving `.output`. Then it
  starts the new frontend on `127.0.0.1:3002` (nothing but the bakes uses it:
  they compile the seeded compositions with the new compiler, `--compile-url`),
  stops the control app (no claims while the templates change), bakes the de, fr
  and en templates, stops the frontend on 3002 and the running one, swaps the
  builds, updates premium sandboxes and deletes the others, and restarts. A
  failure stops the one on 3002 and starts the apps it stopped again. A sandbox
  that fails to update or to be deleted doesn't stop the others or the restart:
  the deploy fails at its end. It refuses to run without `IS_DDEV_HOSTED=true`,
  with `ddev.site` hostnames, or without the hash salt, the login secret, the
  admin password, the auth secret and the composition keys, so it can't run
  locally. Run it again every week or so: seeded dates are relative to the bake.
- **GitHub** (`.github/workflows/ci.yml`) runs it after every push to `dev` that
  passes the checks (below), unless the push only changes `plans/`, `docs/`,
  `skills/`, `.claude/` or `test/`.

## Checks

- `bun run verify` (host or container) runs the formatters, linters, all
  typechecks, phpcs/phpstan over `web/modules/custom` and the unit tests. On a
  failure, read `tmp/verify-output/<timestamp>.txt`.
- GitHub (`.github/workflows/ci.yml`) checks every push and pull request:
  `bun run verify -- ci` (checks instead of fixes, fails instead of skipping),
  `bun run sandbox:build`, `ddev bake` and the E2E tests, with ddev on the
  runner, and a random auth secret and a fresh composition key pair in
  `.ddev/.env.web`.
- **On GitHub, the E2E tests run against builds:** the frontend's E2E build
  (`SANDBOX_E2E_BUILD=true`), which replaces its deploy build, and the control
  app's build. `SANDBOX_SERVE_BUILD=true` in `.ddev/.env.web` makes
  `nuxt-daemon.sh` serve them, without the rest of hosting. The dev server
  compiles every module on its first request, too slowly for a test on GitHub's
  runners, and reloads the pages when it finds a new dependency. The E2E build
  has Nuxt's `debug: { hydration: true }`: a production build doesn't compare
  attributes at hydration, so an id from `useId()` that differs between the
  server and the browser would pass the specs that expect no hydration messages.
- **To run them against the builds locally:**
  `ddev exec -d /var/www/html env SANDBOX_E2E_BUILD=true node_modules/.bin/nuxi build sandbox/frontend`,
  the same without the variable for `sandbox/control`, then a
  `.ddev/config.<name>.yaml` with `web_environment: [SANDBOX_SERVE_BUILD=true]`
  and `ddev restart`. Delete the file and restart again for the dev servers.
- `typecheck:sandbox-frontend` and `:sandbox-control` check app and server code
  and need the `.nuxt` folders the daemons generate.
- `typecheck:playground` fails in the container when the host's `bun run dev`
  rebuilt `dist/` (its symlinks point to host paths); run it on the host.
- E2E runs on the host, against sandboxes of this site:
  `bun run test:e2e-drupal` (see E2E tests).
- The module's own tests and checks run in the submodule's own ddev project: in
  `sandbox/drupal/paragraphs_blokkli`, `ddev phpunit-parallel`, `ddev phpcs`,
  `ddev phpstan`.
- After nginx changes: `ddev check-routes`.

## Symptoms

| Symptom                                                             | Cause                                                                                                       |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 502 with the Nuxt page                                              | daemon down, `node_modules` missing, or an invalid GraphQL document                                         |
| "This sandbox is private"                                           | not logged in (`ddev drush uli`), or no preview grant; in an E2E spec, an anonymous page without `public`   |
| A change in `src/build/` or `src/module.ts` doesn't show            | the daemon keeps the module's build code when it restarts for a config change: `ddev nuxt restart`          |
| The "unknown sandbox" page                                          | no `sandboxes/<id>/db.sqlite`                                                                               |
| drush: "There's no sandbox '…'"                                     | `--uri` names a sandbox that doesn't exist                                                                  |
| A new option isn't validated or offered in Drupal                   | the options schema wasn't regenerated: `ddev nuxt restart`, commit it                                       |
| A fragment's markup text is empty, or its frame says "isn't markup" | the options schema is outdated or cached: `ddev nuxt restart`, then `ddev drush cr`                         |
| "Cannot find name" in a sandbox typecheck after a config change     | stale `.nuxt`: `ddev nuxt [control] restart`                                                                |
| A new service or route is missing in a sandbox                      | its database's caches: `drush --uri=… cr`, bake for the templates                                           |
| No agent in a sandbox                                               | not premium (`lifetime.json`), or no auth secret                                                            |
| No "Sandbox" button                                                 | not logged in with toolbar access, or a sandbox without `--expires`                                         |
| A claim fails with `rate_limit` locally                             | 3 claims an hour, shared by everyone locally                                                                |
| A block has empty props while editing                               | its fragment isn't in the `paragraph` union                                                                 |
| A block's drag copy looks different                                 | its layout depends on an ancestor's class                                                                   |
| The editor shows an outdated state after a change elsewhere         | a cached GraphQL result without the tag that invalidates it: `drush cr` confirms; fix the tag in the module |
