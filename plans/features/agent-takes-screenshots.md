# The agent takes screenshots of the page

The agent changes how a page looks without seeing it. A tool gives it pictures
of the rendered page: `take_screenshot`. The investigation and the trial with
the model are in `plans/agent-sees-compositions.md`.

- **Status:** built on 2026-12-29 (`3bc0de8e3`, `4cb131efb`), with its specs,
  docs and skills. **Open: the check with the model** (step 6 of the
  verification), which is Jan's to run. Then the last commit: this file and
  `plans/agent-sees-compositions.md` deleted, the follow-ups below added. The
  trial's code was never committed; a copy is in `tmp/poc-take-screenshot/`
  (untracked).
- **Checked:** all gates of `bun run verify`; the E2E specs of
  `features/agent/` and `features/composition/` (61 files) and the model test
  panel's; the two new specs and the images spec against the production build
  (before the review's fixes, which change no markup or request); the head map
  before and after (54 tools to load for 53, 100 characters more in the list of
  tools, nothing else moved); the pictures at a device pixel ratio of 2; the
  tool's row looked at in the editor.
- **A review of the diff** (2026-12-29) had six findings. Fixed, each with a
  spec seen failing: a paragraph's next screens with `skip` went on below the
  paragraph; a screen listed paragraphs beside the window; one device without a
  picture lost the other devices' pictures; a summary that was only for a
  picture's room and failed ended the turn; a need for room outlived its turn.
  Answered, not changed: a picture that two results of one response have is
  lost in both when only the second found no room (a lost image is recorded on
  its entry by id; the summary that follows makes room for another look).
- **Two parts:** a tool's result can have images (protocol, log, providers,
  panel), then the tool. The trial sent bytes inside the result and only
  Anthropic's provider knew them: no restore, no limits, no second provider.
- A second agent checked this plan against the code. The three findings that
  would have shipped a defect are marked **(V)**.

## What is settled (the POC and Jan's decisions)

- A tool the agent calls, not a picture with every write.
- **The unit is the window**, as in browser tools for agents (Anthropic's
  browser toolset, Playwright MCP, Chrome DevTools MCP): `devices` (phone 390 ×
  844, tablet 768 × 1024, desktop 1280 × 900), optional `paragraph` to scroll to
  (80 px of the page above it stay), `screens`, `skip`.
- **Several screens are one picture ("sheet")**, side by side with a 12 px grey
  gutter, each one window further down: 6 of a phone (2,400 × 844, ~2,700
  tokens), 3 of a tablet, 2 of a desktop. All under 2,576 px, the edge the
  newest models take unscaled, and under the 3,000 px of a request with more
  than 20 images (Anthropic's vision docs, read 2026-12-29).
- **The result's text** lists per screen the paragraphs in it (type, UUID, box),
  marks the one asked for, and says what was measured.
- **The capture**: a same-origin frame with the page's preview inside a
  `<canvas layoutsubtree>` ("HTML in canvas", Chromium 157+). A fresh frame per
  call (resized per device), so it shows the saved edit state.
- **The user sees the pictures** in the tool's row: a small preview, a click
  shows it large, as for images they attached.
- The composition skill loads the tool and says when to look.

## Decisions of the plan (approved by Jan, 2026-12-29)

1. **Bytes travel as the user's images do:** `image` messages ahead of the
   `tool_result`, which names them by reference. One mechanism, the server's
   hash check and caps apply, and a restore works. (Not: bytes in the result.)
2. **`images` on `QueryResult`, undocumented for now.** The built-in tool needs
   the channel. Documenting it for projects would make its edge cases (an http
   site, more than four pictures) a public contract before anyone used it.
3. **In the request, the pictures come before the result's text**, each after a
   line `Picture N:` (the vision docs' advice; the POC had the text first). The
   closing model run checks it.
4. **Always declared, refused when run** (`denied: true`) in a browser without
   the API: the tools are shared by every user of a site. `isAvailable` only for
   what the site decides: `takesImages(models)`.
5. **A lost picture** (no bytes after a restore, no room, `images: false`) is
   the existing sentence in its place, recorded on its entry, for good.
6. **The model test stores a conversation's pictures** beside its transcript
   (sandbox, dev only): without them a run can't be judged.
7. **Not handled, documented:** models before Claude 4.7 and OpenAI's scale a
   sheet down; a sticky header can cover a paragraph's top; a prompt's
   pre-seeded result has no pictures; after a retry or an edit the pictures of
   the removed calls stay in the browser's database until the conversation is
   deleted (30 days at most).

## Steps

Paths without a root are in `src/modules/agent/runtime/`.

### 1. A tool's result can have images

**Shared**

- `shared/types.ts`: `MAX_RESULT_IMAGES = 4`. `GenericToolResultBlock.images`:
  references; the sent form marks a lost one (`lost: true`), the stored schema
  strips the mark. Client message `tool_result`: optional
  `images: z.array(imageRefSchema).max(MAX_RESULT_IMAGES)`.
- `shared/toolResult.ts`: `withImages(images, lost)`; `toBlock()` has them;
  `refusedAs()` keeps them. An error result never has images **(V)**: Anthropic
  may refuse an error result with an image, and the entry would fail every later
  request.

**Server**

- `Session.resolveToolResult` (`classes/Session/index.ts`): takes what
  `receiveImage` staged (`takeReceivedImages()`) first and always, so a result
  without an open call (after a stop's timeout, after `new_conversation`) leaves
  nothing staged.
- One helper for `dispatchClientTool` (which now gets its round) and
  `runAutoTools`, as the loop does for a message's images (`runAgentLoop`, HEAD
  lines 1028–1043): per image, bytes from the staged ones or the session's,
  `takesImages(models)`, room from `imageRoom()` minus what the round's earlier
  results took. Kept (`this.images.keep`) or lost.
- **No dead end without room (V):** `overCeiling()` never asks for a summary for
  the bytes in the middle of a turn, so past 32 MB every new picture would be
  lost. At the loop's top, a picture that found no room in the last round asks
  for the summary too, if the log has images outside the user's open message
  (else a summary frees nothing, and would repeat).
- `summarise`: after `log.cut`, `this.images.retain(…)` as at line 1062. Until
  now images only came with a message, so nothing piled up there.
- `classes/Round`: what its results kept (for the room), and `lostImages` on the
  `results` entry. `ConversationLog.appendHarnessCall` takes them too.
- `classes/ConversationLog`: `images` also counts a result's images that aren't
  lost (it feeds the ceiling, the room, `retain` and
  `conversation_state.images`); `loseImages()` covers results; `sentBlocks()`
  marks the lost ones.
- Providers: a result with images becomes a list: per image `Picture N:` and the
  image (or `LOST_IMAGE`), then the text. `references` win: a result has one or
  the other.
  - `providers/anthropic.ts` `convertBlock`: `tool_result.content` as blocks.
  - `providers/openai.ts`: `function_call_output.output` as `input_text` and
    `input_image` items (OpenAI's function calling guide, read 2026-12-29; types
    of SDK 6.49). Covered by its spec only: no OpenAI model was asked.
  - `providers/mock.ts` `assertImages`: also a result's images.

**Editor**

- `app/helpers/images/prepare.ts`, `app/providers/imagesProvider.ts`: `attach`
  takes a `Blob` or a canvas, and a name (one caller today).
- `app/types/index.ts`: `QueryResult.images?: { source, name? }[]`;
  `ToolOutcome` carries them; the tool item's schema gets `images` (an image
  attachment each: id, width, height, name).
- `app/providers/toolsProvider.ts` (gets the images provider and the
  conversation's id, as `features/agent/Container.vue` wires the others): on
  success with images, in this order: `attach` each (at most
  `MAX_RESULT_IMAGES`; none when `!images.isAvailable`, an http site), finish
  the item with them, `keep` them for the conversation without waiting, then the
  `image` messages and the `tool_result` with no `await` between. `isGone()`
  after each await. `runForPrompt` drops them.
- `app/helpers/attachments.ts` `conversationImages()`: also tool items', so a
  restore loads and sends them.
- `app/components/Conversation/Item/Tool`, `Item/Bubble/Tool`: the pictures
  below the row, through the `Attachment` component (not removable), in a slot
  that is always shown. A variant in `Conversation/story.ts`, with fake images
  as `Attachment/Stage.story.vue` provides them.
- `app/features/agent/Transcript/MessageContent.vue`: a result's images as the
  existing "Image (w × h)" line.

### 2. `take_screenshot`

- `src/runtime/components/BlokkliProvider.vue`: `data-bk-preview-ready` on its
  element once a preview has loaded its state (`isPreviewing && isReady`). The
  capture can't tell an empty page from one that still loads otherwise.
- `app/helpers/screenshot/sheet.ts` (pure, with spec): the devices, screens per
  sheet from `MAX_EDGE` (`app/helpers/images/size.ts`), a sheet's size and each
  screen's place, how many screens a paragraph takes.
- `app/helpers/screenshot/resultText.ts` (pure, with spec; not `describe`: the
  strip plugin would keep an import of that name in the server's build). New
  against the POC: each screen's real position, and how much a screen at the
  page's end overlaps the one before; a paragraph taller than the sheet says how
  many screens it has and that `skip` shows the rest; one line for what isn't
  drawn (images and frames of another origin).
- `app/helpers/screenshot/capture.ts`, from the POC with its fixes (measure
  after the page's height is stable, correct the scroll after it, hide the
  frame's scrollbar, settle images, fonts, animations and counters per screen,
  never remove the canvas in the paint event). New:
  - one deadline of 20 s for the whole call, below the server's 30 s after a
    stop;
  - it waits for `data-bk-preview-ready`; then a paragraph that isn't on the
    page is an error at once, and an empty page is a picture;
  - a frame that ends up elsewhere (a login) is an error, not a TypeError;
  - the scroll is corrected with `skip` too;
  - it returns the sheet's canvas (encoded once, by `attach`).
- `app/tools/take_screenshot/index.ts`: query, lazy, all modes (a preview loads
  the state as the editor does, whoever may edit), `summary` under 180
  characters, the description's words as the POC's (the runs checked them),
  `isAvailable: takesImages(models)`. First thing in `execute`: `denied: true`
  without the canvas API or `crypto.subtle`. Errors: a background tab, an
  unknown paragraph, a `skip` past the page's end, the deadline. The preview's
  address is the editor's with `blokkliEditing` replaced by `blokkliPreview`
  (its own four lines, as `features/preview` has them).
- `src/modules/composition/runtime/blokkli/skills/composition.ts`: the tool in
  `tools`, and the step that says when to look (the POC's words) only when
  `takesImages(models)` **(V)**: with `images: false` the tool isn't declared,
  and the text would send the model to a tool it doesn't have.
- Texts: the tool's two labels and the picture's name, with `bun run texts` and
  `bun run texts -- update <lang> …` (German: formal).

### 3. The model test, docs, skills

- `sandbox/frontend/blokkli/features/model-test/`,
  `sandbox/frontend/server/dev/`: "Store" also posts each picture of the panel's
  conversation (drawn from its `<img>`, one request each) to
  `tmp/agent-test/<run>/<time>-<n>.jpg`. A new conversation "Looking at the
  page" in `cases.ts` with the three prompts of `view-composition-2`, and in the
  model test's README.
- `docs/modules/agent/architecture.md` ("Images", the built-in tools, the
  protocol's `tool_result`), `configuration.md` (`images: false` also takes the
  tool away), `docs/modules/composition/` where the agent's tools are listed,
  and a note for sites: an image of another origin needs `crossorigin` and CORS
  to be in a screenshot.
- `.claude/skills/agent/SKILL.md` (Images; a section on the capture with the
  API's rules from the trial), `agent-e2e-testing` (the new hooks),
  `composition`, `skills/blokkli-setup-agent/SKILL.md` (its lines on images).

## Tests, each spec seen failing first

Unit:

- `shared/toolResult.spec.ts`, `shared/types.spec.ts`: a result with images; an
  error result has none.
- `ConversationLog/index.spec.ts`: counted, lost, marked when sent.
- `Round/index.spec.ts`: `lostImages` on the results entry.
- `Session/index.spec.ts` (with `play()` and its `onMessage` hook): the request
  after a result has its pictures; `images: false` and a restore without bytes
  send the sentence; two results of one response share the room; a picture
  without room brings a summary, once; a result for an unknown call leaves
  nothing staged; an auto tool's pictures; after a summary in the middle of a
  turn and after a retry, the bytes and the ids of `conversation_state.images`
  are gone; no request rewrites an earlier one.
- `providers/anthropic.spec.ts` (also: `references` over images),
  `openai.spec.ts`, `mock.spec.ts`.
- `app/helpers/screenshot/sheet.spec.ts`, `resultText.spec.ts`; a spec for
  `conversationImages()`; the composition skill's text with and without images;
  the stripped tool's imports (`build/AgentToolStripPlugin`'s spec).

E2E (`test/e2e-drupal/features/agent/`):

- `tools/take_screenshot.test.ts`: the text and the pictures' sizes on
  `/en/blocks` and `/en/seeded-composition` (a paragraph at y 80, two devices,
  `screens`, `skip`, past the end, an unknown paragraph, the empty page, as the
  reviewer), and the denial with `drawElementImage` deleted in the page. The
  test seam (`test-cases/cases/AgentTool`) returns a call's pictures' sizes.
- `screenshot.test.ts` (mock script): the tool's row shows the pictures and one
  opens large; the transcript's result names them; the next reply arrives (the
  mock got the bytes); after a reload they are still there and another message
  works; with the browser's database emptied the row says the image is gone and
  the transcript's result marks it lost.

## Verification

1. `bun run verify` (all gates), then the specs above with `features/agent/` and
   `features/composition/` (the tools list and the item's schema changed):
   `bunx vitest run --project e2e-drupal <paths>`.
2. The head: `bun run agent:head-map` before and after (one tool more for every
   site, nothing else moved), and `shared-head.test.ts` still passes.
3. Once against the production build (`SANDBOX_E2E_BUILD` and
   `SANDBOX_SERVE_BUILD=true`, as in the POC): the two new specs, for the CSP,
   Trusted Types and `Cross-Origin-Embedder-Policy`. Dev servers restored after.
4. Once at a device pixel ratio of 2 (a Playwright context with
   `deviceScaleFactor: 2`): the pictures keep their CSS-pixel sizes. Never
   checked so far; if they don't, the capture scales.
5. Look at the tool's row in the styleguide and in the editor (screenshots of
   its states), and at two sheets.
6. Jan, in the editor's "Model test" panel: "Route the cases" before and after
   (a new tool to load), then "Looking at the page" and "A custom section". I
   judge them from the stored files and pictures.

## Commits (local, no push), and what stays

1. `feat(agent)`: a tool's result can have images.
2. `feat(agent)`: `take_screenshot`, the skill, the model test, docs.
3. `docs(plans)`: the model check recorded; this file and
   `plans/agent-sees-compositions.md` deleted once the docs and skills hold what
   remains.

The sandbox `poc1` is deleted at the end
(`ddev drush blokkli-sandbox:delete poc1`). `tmp/agent-pictures/` and
`tmp/poc-take-screenshot/` are untracked: left for Jan to delete.

## Noted, not built

In `agent-follow-ups.md` once this is built:

- Not an item after all: the images' limit against the provider's request limit.
  Anthropic's Messages API takes 128 MB per request (its API overview and vision
  guide, read again on 2026-12-29; the 32 MB noted here first is the limit it
  had before), and the provider only talks to that API. A conversation at its
  32,000,000 characters of images fits.
- `QueryResult.images` for projects' own tools: document it once its edges are
  settled.
- A screenshot of a paragraph under a sticky header.
- A lost image of a result is recorded on its entry by id: marked on the
  result's own image, two results of a response with the same picture could
  differ (see the review above). Only worth it if it's ever seen.
- The model test's fixtures have no paragraph beside the window (a carousel):
  that a screen doesn't list one has a unit spec only.
