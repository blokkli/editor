# The agent: what's left

State on 2026-12-30, branch `poc-editorial-editing`. The system prompt was
written anew on 2026-12-26 and checked with the model, and everything that came
out of that check is built or closed. This file has only what is open. A done
entry is deleted, and so is its plan file: git has the record
(`git log --diff-filter=D --name-only -- plans/`). How it works is in
`docs/modules/agent/` and the `agent` skill.

## How this list is worked

- **One entry at a time, and Jan picks it.** Ask which one, with a short list of
  candidates, before researching any.
- **Proposed, decided, built.** The proposal has a recommendation from
  measurements and primary sources, in a plan file here, committed as
  `docs(plans)`. Jan decides. Then: specs first and seen failing,
  `bun run verify`, the E2E specs that fit, one local commit for all of it
  (code, docs, skill, plan), no push unless asked. The entry is deleted, and its
  plan file with it; what is left of it becomes a line here.
- **A check with the model is Jan's.** He runs the conversations in the editor's
  "Model test" panel (`.claude/skills/agent/model-test/README.md`) and names the
  run. Claude sends nothing to the real model. A handful of cheap cases, never a
  long list. The result is a `docs(plans)` commit.
- **A change of server code restarts the dev server** and drops an open
  conversation: `ddev nuxt restart` between two conversations, and Jan reloads
  the editor.
- **Weigh by how the agent is used** (the one production project): many short
  conversations of one task, new ones all the time, plans rarely. A
  conversation's start counts most.

## On another machine

- **Not in the repository:** the stored runs of the model test
  (`tmp/agent-test/`), needed only to compare a new run with an old one: those
  up to `reply-wording` (2026-12-28) are on the laptop, the later ones on the
  other machine. And the secrets (`.ddev/.env.web`, with the model's key).
- **After pulling:** `ddev start`, `bun run dev:prepare` in the container,
  `bun run styles:build`, then `bun run dev:prepare` on the host last (the stub
  in `dist/` has the paths of the side that ran it, and the host's
  `typecheck:playground` fails on the container's), and `ddev nuxt restart`.
  Only when they changed: `bun install --frozen-lockfile` in the container
  (`bun.lock`), and `ddev bake`, `ddev bake --source=fr` and
  `ddev bake --source=de` (`sandbox/drupal/`, the compositions' compiler; the
  model test's pages are the German site's).

## Numbers to compare with

Claude Sonnet 5.6 at `medium`, Claude Haiku 5.5 for the routing and rewrites.

- **The head:** about 11,100 tokens on the Strandbad page (2026-12-30): 9,287
  shared by every page and user, 1,307 by the editorial pages in German, the
  rest the page's own. Before the page's own part stood last: 10,850, 9,060 of
  them shared (the old prompt: 16,180). A token is 2.8 characters of the head
  and 1.8 of a tool's JSON result.
- **A conversation:** 7.0 cents, 5.4 without the head's write (20 conversations,
  2026-12-27 and 28). The routing's loads at the start: 2,100 tokens.
- **Against the old prompt,** over 13 conversations: 96 requests for 112, a
  third less input, 90.5 cents for 127.6.
- **The short run's first conversation** (cases 1 to 5): 27 to 31 requests.
- **The composition guide** is about 19,000 tokens, in every request after it
  was read.
- **A look at the page** (`take_screenshot`, the runs `take-screenshot` and
  `take-screenshot-fixes` of 2026-12-29): a screen of a phone is about 450
  tokens, a desktop's 1,500, a sheet of six phone screens 2,700. Its text: 900
  tokens for the chronicle's four screens. A new composition takes 5 requests
  for the 3 without a look, and about 3 cents more, when a fix comes of the look
  (cases 12 and 24: the fix and the second look are one response), and 4
  requests and 1.5 cents more when none does. The whole jubilee page on a phone:
  two calls in one response, 4.5 cents. A change to an existing composition
  after a look at it: 6 requests and 10.4 cents, half of it the guide (case 28).
  The tool's line in the head: 25 tokens. `edit_composition`'s definition, which
  the composition skill loads: 1,200 tokens.

## Candidates for the next entry

- **Three E2E specs time out when the whole suite runs, and pass alone:**
  "clicking a nested field rect activates it, not the enclosing block rect"
  (`diff-approval-grouping.test.ts`), "with Ctrl held, a double click opens the
  block's form" (`features/editable-field/open.test.ts`), both at the test's 15
  seconds and at no assertion, and the setup of
  `features/agent/tools/get_all_page_content.test.ts` (seven pages at once, 30
  seconds). Not looked into.
- **A new text for a field that the page doesn't show is approved unseen.** The
  caption of a slider's image that isn't the shown one has no element while the
  page is edited, so the approval has nowhere to draw the diff: it marks the
  image's page in the band and names the field ("Caption · Image"), and the user
  accepts or rejects a text that they only see behind "Edit". Seen on the E2E
  page "Pager" (2026-12-30). Since then such a text is only offered when it
  changed: before, also with the text it had, since the override of a field
  without an element and a mapped prop had an empty stored value.

## Proposed or noted, left for later (Jan)

- **The agent can't put an attached image on the page:**
  `agent-attached-image-upload.md`, undecided.
- **axe doesn't test what is hidden** (a composition's closed dialog and
  inactive tab, a block that a field in proxy mode renders out of sight):
  `axe-hidden-content.md`, undecided. Compositions aren't released. The agent's
  screenshots don't show a closed dialog or another tab either
  (`take_screenshot` can't click).
- **`QueryResult.images` for projects' own tools** isn't documented. The agent's
  own screenshots use it (`take_screenshot`, checked with the model in the run
  `take-screenshot`). To document once its edges are settled: an http site, more
  than four pictures.
- **No other model is asked after a request that the provider declines.** The
  turn ends with a notice. Anthropic's fallback (`fallbacks: "default"`) also
  needs a response's calls to wait for its end; OpenAI's refusals aren't
  recognised. To decide when the server's log shows declined requests ("The
  provider declined a request").
- **The charts module doesn't label its charts by itself.** A chart is read by
  its `aria-label`, by a screen reader and by the agent. ECharts writes one when
  its `aria` option is on, which only the site's transform does (the sandbox's
  `chartTransform.ts`). To decide: whether the module turns it on, and with
  which words (ECharts' own are English without a locale, and garble stacked
  charts).
- **The model writes no notes before its calls** (2026-12-30; the run
  `thinking`: cases 1 to 5, 8 and 12, with a throwaway switch in the provider).
  On Claude Sonnet and Opus from 5.5 on, a note that the model writes before a
  tool call comes back as a thinking block, empty by default;
  `thinking.display: "updates"` (a beta, `thinking-display-updates-2026-08-18`;
  Anthropic's docs, read 2026-12-30) returns its text. With it, 37 responses of
  Sonnet 5.6 at effort medium had 15 thinking blocks, none with text, and no
  text before a call: nothing is thrown away. Notes would have to be asked for
  in the system prompt, and cost output and a pause before each call.
  - Where the user waits, from the same run: the first block of a response comes
    after 0.8 s, a thinking block is open for 0.3 to 3.2 s (median 0.8 s), and a
    call is written in 2.2 s at most. Over all stored runs (857 responses), the
    median response has 132 output tokens; the 39 over 1,000 are a quarter of
    all output and write a large call or a long reply (`create_composition` up
    to 4,183, `create_plan`, `delegate_text_rewrite`). The panel shows the
    tool's label meanwhile.
  - Titles (`"titles"`, a beta, `thinking-display-titles-2026-12-01`: status
    lines while the model thinks), in case 12, a composition: 9 titles in 4
    thinking blocks, 4 to 8 words each, such as «Gestaltung der Anzeige mit
    Datenliste.» and "Finalizing the column widths." Five were German and four
    English, by block, in a German conversation. Five arrived in the instant
    their block closed, none more than 0.9 s before: a status line would show
    them for less than a second. The blocks were open for 1.2 to 2.4 s.
  - A large call takes longer than any thinking: the composition's source of
    1,575 characters was written in 3.0 s, its response of 1,023 output tokens
    in 5.5 s. At that rate the largest stored one (4,183 tokens) took about 22
    s.
  - Not tried: `"summarized"`, whose text arrives when its block ends. Left as
    it is: nothing of the thinking is shown. If the wait comes up: how far a
    large call is, while the model writes it (the provider has the input as it
    arrives).
- **A long question has no place for its reasoning.** 5 of 22 stored questions
  are over 200 characters (the longest 534): the model puts what it found into
  the question, since nothing else of its turn is shown. Left out of the
  options' description; goes with the entry above.
- **Anthropic's tool search in place of `load_tools`** (an idea): the list of
  tools to load is 4,800 characters of the head. Its calls and results are block
  types of their own, OpenAI keeps `load_tools`, and it needs a model test of
  whether the model finds the right tools by searching.

## To watch in the next runs

- **A translation that the agent delegates is made from the original**
  (2026-12-29; before, the `translate` template got the translation to
  translate). Checked in two conversations on the Strandbad's French page
  ("Übersetze alle Texte dieser Seite neu aus dem Deutschen.", the last two
  files of the run `charts-skill`): one call of `delegate_text_rewrite` each,
  without the service first, 30 fields with their German texts, each written
  anew with its tags as they were. One wrote "couloirs;" without the French
  space, which the agent then fixed, and one added "pataugeoire" to the
  children's area. The second read the page again after its own change. What the
  backend's service says when it fails wasn't seen: neither called it.
- **A delegated translation keeps what is still right** (2026-12-29; the runs
  `stream-language-fix`, cases 14, 29, 30 and 31, and `stream-language-fix-2`,
  cases 29 and 31; one conversation each). While a translation is edited, the
  writer's request has the translation of each field beside the original's text.
  It leaves out a field whose translation still says what the original says,
  writes anew one that doesn't, and uses the translations' names.
  - The Strandbad's French page, "Übersetze alle Texte dieser Seite neu aus dem
    Deutschen.": one text of 30 written, the kiosk's, which was English. The
    name stays "Plage" ("Bains de plage" in two of two before the writer had the
    translations). The response has 226 characters for 4,145, the request 13,700
    for 8,200.
  - The outdated news item: one text of 6 written, in which only "9 h à 18 h"
    became "10 h à 19 h".
  - The result says how many fields kept their translation. Both replies say
    what changed, that the other texts still say what the original says, and
    offer another wording if the user says what to change. Three requests each,
    and no read of the page after the translation (four, with one, before the
    result said it).
  - A name that the user asks for got onto the page: the agent wrote the title
    and the lead itself, and offered to change the other texts (case 30).
  - The first version told the writer to write each text anew and to take only
    the names from a translation: it wrote 29 of the 30 as they were. So the
    template asks for what the small model does.
  - Not tried: a translation that is right and badly worded (another wording is
    a rewrite by the user's instruction), an outdated place in a long text, and
    fields without a translation among translated ones.
  - Beside it: case 14 called the site's translation service first, which has no
    key on this machine, and then the writer. Case 30 loaded
    `update_text_fields`, which its skill had loaded.
- **The mark of an outdated translation** (2026-12-29; the run `outdated-mark`,
  three conversations of cases 31 and 32, run by Claude with a script that
  drives the panel in a sandbox). A translation by the agent leaves the editor's
  mark, as every write of a translation does: a person says that a translation
  is up to date. The agent sees the mark in `get_all_page_content`, the result
  of a translation names the paragraphs that are still marked, and a tool clears
  the mark once the user asks for it (`mark_translations_up_to_date`).
  - Case 31, three of three: only the text with the hours changed, the reply
    names the four paragraphs that are still marked and offers to mark them, and
    no call of the tool. 3 requests, or 4 with the translation service first
    (the entry below); 1.8 to 2.6 cents after the head's write.
  - Case 32, three of three: the model loads the tool, calls it once with the
    four paragraphs of the result before, and says so. No read of the page. 3
    requests, 1.1 to 1.2 cents. One reply added that the change shows on the
    website once the page is published, which a mark never does.
  - The routing's check on a page that is edited doesn't have the tool (the
    README says where to ask instead). On the translation's page the tool was
    picked for case 31's prompt in one answer of three, where nobody asked to
    clear a mark. The routing is no longer offered it (`LEFT_TO_THE_ASSISTANT`),
    and its block is 60 tokens smaller (3,145): the model loads the tool when
    the user asks, as in every case 32.
- **An outdated translation is the writer's** (2026-12-29; the runs
  `outdated-mark`, `outdated-mark-fix` and `outdated-mark-fix-2`, run by
  Claude). Since the agent sees the mark, it gave the marked paragraphs to the
  site's translation service first, in two conversations of three:
  `auto_translate_paragraphs` named outdated translations as its own. The
  service translates every text of a paragraph anew, so on a site with a service
  each text would come back in other words. Decided (Jan): the description sends
  a paragraph with a translation to the writer.
  - A first wording said that the service "translates every text anew". Case 31
    went to the writer in three of three, and case 29 («Übersetze alle Texte
    dieser Seite neu») gave the service all 25 paragraphs: the description said
    of the service what the user had asked for.
  - The wording that stays says what the service is for (paragraphs without a
    translation) and that one with a translation isn't the service's, be it up
    to date or outdated, also when the user asks to translate it anew. Cases 29
    and 31, two of two each: the page's read, one call of the writer, one text
    changed (the kiosk's, the hours), 3 requests. Case 14, once with each
    wording, as before: the model writes the one text itself.
  - To watch: a page with paragraphs that have no translation yet, which is the
    service's. No case has one, and the dev site's service has no key.
- **The source language's texts, read by the agent** (2026-12-30; the run
  `get-source-language-texts`, cases 33, 29 and 31 once each, and the routing's
  check on the news item's French page). Every read returned the language that
  is open, so in a translation the agent could only have the writer translate
  anew. `get_source_language_texts` returns the source language's texts beside
  their translations, for the page or for paragraphs; the mode "translating" of
  the system prompt says "source language" where it said "original language".
  - Case 33 («Stimmt die französische Übersetzung noch …? Ändere nichts.»): one
    call for the page (2,971 characters), and the reply names the hours as the
    one difference, with both, says that the other texts agree though they are
    marked, and that nothing changed. 2 requests, 1.6 cents after the head's
    write.
  - Cases 29 and 31, as before: one call of the writer for every text, one text
    changed (the kiosk's, the hours), the mark named. The new tool is now their
    read, in place of `get_all_page_content`: the routing picks it for a
    translation "aus dem Deutschen" (2, 3 and 3 answers of 3 for cases 29, 30
    and 31; none for case 14, all three for case 33). It costs the same: the
    context at the end is 21,200 tokens for case 29 and 16,900 for case 31,
    where it was 21,300 to 21,500 and 16,800 to 17,100. Case 29 took 4 requests
    for 3, since that conversation's routing didn't load `delegate_text_rewrite`
    (2 answers of 3 do, as in the checks before).
  - To watch: a translation that the agent writes itself from the two texts it
    now reads, in place of the writer. Not seen.
  - One term since: the other tools' texts said "the page's original"
    (`delegate_text_rewrite`, `auto_translate_paragraphs`,
    `mark_translations_up_to_date`, `get_all_page_content`, and the results of
    the first two) and now say "the page's source language", a kept translation
    "still says what the text in the source language says". Checked in these
    words (the run `page-context-prompt`, cases 29 to 32, once each): as before.
    Case 29: one call of the writer for the page's 30 texts, only the kiosk's
    offered, in French, and the reply says that the others still agree. Case 30:
    the agent writes the title and the lead itself, with «les bains du lac», and
    names where the page still says «la plage». Case 31: the hours corrected (10
    h à 19 h), the mark named, the offer to clear it. Case 32: one call of
    `mark_translations_up_to_date` for the four paragraphs. 5 and 6 requests,
    7.5 and 4.4 cents.
  - To watch: in case 31 the writer got the four marked texts, not the title and
    the lead with them (six in the runs before). The reply says that these two
    weren't marked, and the result is the same.
  - The page's source language is a fact for the model since: a sentence of the
    system prompt's section "This page", for a page that can have translations.
    A read-only editor has one mode for the source language and for a
    translation, and the model learned which is open only from the tool's
    answer. Checked in the same run. Case 33 as before: one call, the hours
    named with both, 2 requests. Case 34, new (Marc Brunner on the Strandbad's
    German page, «Stimmt die französische Übersetzung dieser Seite noch …?»):
    the reply says that the German page is open, that the French texts can't be
    seen from there, and to ask again on the French page, which a reader can do
    too. No call of `get_source_language_texts`, nothing made up, no code and no
    mode's name.
  - To watch: case 34 took 3 requests for 1. The routing had loaded the skill
    `rewrite-and-translate`, the style guide and `get_source_language_texts`;
    the model then loaded `search_content`, `web_fetch` and
    `get_all_page_content` and searched the site for the page, before it
    answered. It fetched nothing.
- **The page's own part stands last in the system prompt** (2026-12-30; the run
  `page-context-prompt`: the short run and cases 29 to 34). `page-context` stood
  before the lists of paragraph types, fragments and search tabs, which the
  pages of a type share. Another page of the type read nothing of them from the
  cache: a provider writes an entry only at a breakpoint, and the page's was at
  the head's end. The lists are a scope of their own now (`pageType`), with the
  system prompt's third breakpoint at its end; `page-context` follows it and is
  cached with the messages, since a request may have four.
  - Measured (the head map of 2026-12-30, Anna Keller/home): another page of the
    type begins the same for 29,782 of 31,034 characters and reads all of them
    (96%); before, it read 86%. The same page again reads 96% too, where it read
    all: it writes `page-context` (1,252 characters) anew.
  - With the model, which reads "This page" after the three lists now: the short
    run as before. Cases 1, 3 and 4 in one conversation of 18 requests (13.2
    cents with the head's first write), case 7 in 3, case 15 in 5, case 17 in 5.
    The adds to the page (cases 3 and 15) name the page's field and parent
    without a read for them. No request rewrote its beginning.
  - The provider's counts, in tokens: 9,287 up to the skills' breakpoint, 1,066
    to 1,307 for a type's part (a news item in French, an editorial page in
    German), about 500 for the page's own. The first conversation on a type
    wrote only the type's part for an hour. One on a page whose type was warm
    wrote nothing for an hour and read 10,353 to 10,594 tokens (cases 15, 17, 33
    and 34: the same page again, case 34 as another user); it wrote the page's
    part for five minutes with its first message (584 tokens in case 17, where
    it wrote 103 before).
  - Not in the run: a second page of a type within the hour, the case the change
    is for. Its first request has no write for an hour.
  - A project's section without a scope is a `page` section, and stands after
    the last breakpoint as well: what it says about a kind of page belongs in
    `pageType`.
- **A question's options have a description, and no value** (2026-12-30; the run
  `ask-question`: cases 8, 11 and 13). An option of `ask_question` was a value
  and a label; it is a label and an optional description, shown below the label.
  The answer is the picked label (`selected`, a list where several can be
  picked), an answer that the user typed is `ownAnswer` with `selected: null`,
  and two options with the same label are refused. The tool's description says
  to put what an option means into its description, not into a text before the
  call.
  - Why: in the production project the agent lists the options twice, as text
    with what each means and then as the question's options. The stored runs
    don't show it (145 conversations, 22 questions, none with text before the
    call in its turn): all ran on Sonnet 5.5 or 5.6, which write no text before
    a call here, hidden or not (the run `thinking`, above). They show the other
    side: of 68 options the median label has 70 characters, 14 have 90 or more,
    and about 40 explain themselves in a bracket or after a colon. The 68 values
    were slugs that no answer needed.
  - With the model: two questions (case 8 with four options and several answers,
    case 13 with two), and every option has a description. The labels have 18 to
    24 characters, where the same cases had 42 to 130 before; the descriptions
    78 to 134. The questions have 107 and 116 characters (before: 70 to 168).
    The model went on from the label it got back: for «Übersichtlicher gliedern»
    it rearranged the page, for «Im Original ändern» it said how to open the
    library's table. Case 8 took 5 requests, case 13 took 4 as before. Case 11
    asked nothing. No request rewrote its beginning. In the editor, Jan saw a
    description on every option he was asked with.
  - Not in the run: cases 18 and 21, an answer that the user typed
    (`ownAnswer`), and a refusal for two options with the same label. The double
    listing itself wasn't seen on Sonnet 5.6: it shows on a model that writes a
    text before its calls.
- **The other prompt texts** (2026-12-29): the field edit streams' request has
  the page's texts in the user's message and its templates are written anew
  (case 22's system prompt: 4,002 characters for 12,208; case 23's instruction:
  331 for 643, still with "kurze, aktive Sätze" and "füge nichts hinzu" that the
  writer has too). The charts skill has 1,380 characters for 5,050: case 11 took
  three requests and no read of the page, and a change to the chart loaded
  `update_chart` and `get_chart_type_options` by itself (run `charts-skill`).
  The summary's prompt stayed as it was. One conversation each.
- **A rewrite that adds what the text didn't say** (case 1, "Etwas lockerer im
  Ton."): "einen Steg in den See" became "springen Sie vom Steg in den See" in
  two of six runs (`skills`, `reply-wording`), on a page that forbids it in
  another paragraph, with the style guide's "Don't add facts" loaded. Since then
  the skill `rewrite-and-translate` says that a rewrite keeps to what the text
  says, with the reason. Checked in four conversations (run
  `rewrite-and-translate`, 2026-12-29): no text ends with the jump, and the tone
  gets lighter in all four. In one, the model first wrote "springen Sie beim
  Steg in den See" and took it back with a second change in the same turn: a
  request and an approval more, and a reply that doesn't mention it.
- **A plan rejected with a reason** is answered with a new plan. No run has
  shown a reason that leaves one change, one that drops the task, or the message
  after a rejection without a reason.
- **The devices of a second look.** After a fix, the agent looks again where the
  fix shows: on the desktop only when the source confines the change to it (a
  container query; cases 12 and 28, and it says that the phone stays as it is),
  on both when it doesn't (case 24). Seen in three conversations of the run
  `take-screenshot-fixes`. A fix that can show on the phone and isn't looked at
  there would be a finding.
- **«Mach die Seite attraktiver.» gets `take_screenshot` from the routing** in
  three answers of three (`take-screenshot-fixes`; one of three in the run
  before). No conversation of case 8 has run with the tool loaded: whether it
  looks at the page, and what that costs.
- **The routing's picks differ by press.** Of three answers each in the last
  check (`routing-leftovers`):
  - a restructuring of the page got both reads of it in one
    (`get_page_structure` and `get_all_page_content`), and the model calls both;
  - a fix of hard texts got tools beside its skill in one;
  - one answer of 213 came without a call (logged: nothing is loaded then, and
    the agent talks in the interface's language).
  - a change to a selected composition got `get_composition` in two of three
    (`take-screenshot-fixes`), and `get_paragraph_context` with
    `update_text_fields` in the third: a wording can be changed either way.

## Known and left as it is

The screenshots:

- A model before Claude 4.7, or another provider's, scales a sheet of several
  screens down: small text is hard to read there (in the docs).
- A header that stays at the top of the window covers the top of a paragraph
  that the window was scrolled to, as for a visitor (in the docs).
- A picture that two results of one response have is lost in both when only the
  second found no room: a lost image is recorded on its entry by its id. The
  summary that follows makes room for another look.
- After a retry or an edit, the pictures of the removed calls stay in the
  browser's database until the conversation is deleted (30 days at most).
- A prompt's pre-seeded result has no pictures.

The conversation:

- Nothing limits a turn whose calls succeed (the most responses in a turn of the
  model test: 11). A limit needs a measurement first.
- A turn that a closed connection cut off isn't recovered: the user gets their
  message back in the input.
- A conversation that can't be continued isn't shown read-only.
- A conversation deleted in the admin while a panel shows it is stored again by
  the panel's next save.
- A stored user message that fails its schema gets a new id when it's read
  (`app/helpers/parseConversationData.ts`) and would count as lost.
- A summary that the provider declines reads as any error. A conversation over
  its ceiling can't go on then, and nothing says to start a new one.
- The user switches languages in the middle: the agent keeps to the first
  message's until it's asked for another.
- A stopped response's output tokens aren't counted: the API reports them with a
  response's end.
- Every change applies at once: no built-in tool sets `requiresApproval`.
- `retry_tool_call` has no path for a property name with a ".", and no handle
  for a server tool's refusal.

The panel:

- Images come in by paste and drop only, and none can be added while a sent
  message is edited. A whole page as one screenshot can't be read (scaled to 464
  px in width); split into several images it could, at about 15,000 tokens.
- A toast lies over the panel's buttons for six seconds.
- A response that was stopped because it was bad can't be rated.
- The notice of an editor that another tab locks shows `bk_mdi_select_window`.
  Whether that is the better icon Jan asked for was never said.

The reads and the checks:

- The read leaves an embed's `<iframe>` out: it doesn't say what is embedded.
- `search_text` and `find_paragraphs` search an element's text, not its name (an
  `aria-label`), and weren't looked at for blocks out of sight.
- A finding in a block out of sight has no `field`.
- `get_bundle_info` is still asked for the kinds of a type's content fields.
- The German readability score takes the period of "Fr. 80.–" and "22.00 Uhr"
  for a sentence's end (`getSentences`, the readability module's `builtin.ts`).

The routing:

- A rewrite of several texts starts without `delegate_text_rewrite`: the model
  loads it itself (1.2 seconds, 0.4 cents). Left (Jan): the skill's description
  stays.
- `find_paragraphs` is called in no conversation of any run. Kept (Jan), and no
  longer offered to the routing. To look at again with the production project's
  conversations.
- A change to a selected paragraph from the library gets `update_text_fields`
  (920 tokens). A rare case, and the library skill's sentence stays (Jan).
- What the model loads after it has read the page the routing can't know: six
  requests that only load in a run's 14 conversations.
- `bun run agent:routing` takes a skill's tools from the run's loads: after a
  change of a skill's `tools`, a new run has to come first.
- A read that the editor runs ahead of the model's first request was measured
  and not proposed: a second saved, and about nothing in money.

The writer of a delegated rewrite:

- The small model writes "Außerdem" at a sentence's start, on a site whose rules
  say "always ss, never ß" with two examples, which are in its system prompt
  (case 22: in both runs of `stream-record` and `stream-record-fix`). The words
  it spells with "ss" there are in the texts it was given. With the rules of
  German alone (the run `stream-language`, three conversations, the site's skill
  changed by hand): once more in three first requests, "Zudem" once, and
  "ausserdem" within a sentence once. So rules for the written language alone
  don't cure it, and three runs don't show whether it is rarer. Left (Jan):
  blökkli corrects no text after it's written. A site can name the word in its
  own rules.

The model test doesn't reach a user whose skills or tools differ, nor debug
mode. A code fence around a rewrite's response would end up in the last field's
text: not seen.

## For the release

- **A spec that pins the stored conversation's schema to `STATE_VERSION`**
  (`server/helpers/storedState.ts`), so that a change of the format fails until
  the version is raised. Not before: until then the format may change.
- **For the release notes:**
  - conversations stored up to `2.0.0-alpha.74` can't be restored;
  - a system prompt section has a `scope` (`site`, `skills`, `pageType`, `page`)
    in place of `cacheGroup`. A section about a kind of page is a `pageType`
    one: without a scope it stands last, and every conversation writes it anew;
  - the tool `get_page_text` is gone (`get_all_page_content` has what a
    paragraph shows);
  - a model has an `effort`, and the sandbox runs `claude-sonnet-5-6` at
    `medium`: the production project switches with the release (Jan);
  - the "Analyze" panel no longer reports a page without an H2, and axe reports
    what is the content's (`scope: 'page'` has the rest);
  - the secrets' new names and the peer dependencies:
    `plans/compositions-trial.md`.
- **To ask about the production project:** whether a prompt or a skill of its
  own names `get_page_text` or `find_paragraphs`; whether it relies on the "no
  H2" finding; whether it has fields in proxy mode; whether its editors attach
  images; whether its backend has an alt text generator.

## Never tried

Only read in the docs or covered by unit specs: reasoning sent back to OpenAI
(no key here), the routing with an OpenAI model, a response with an empty text
block before a reasoning block, `redacted_thinking` blocks, `edits` in a
`retry_tool_call` of the model, and a response that the provider declines (it
can't be asked for).

Of the screenshots: a tool's pictures sent to an OpenAI model (the shape has a
spec), a page with a `<canvas>` (drawn in one case and blank in others in the
first trial, before the tool), a paragraph beside the window in a real page (a
carousel: a unit spec only), and whether the agent's compositions are better
since it looks at them (the composition skill's model test can answer that).

Dropped: strict tool use (`strict: true`). It wants every key of an object
listed, the tools it's for take objects whose keys aren't known ahead, and a
request takes only 20 strict tools. Worth another look if transcripts show calls
refused for their shape.
