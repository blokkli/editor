# The agent's other prompt texts

Proposed 2026-12-29, decided and built the same day. Open: the charts skill's
check with the model. Three texts weren't rewritten with the system prompt
(2026-12-26): the summary's prompt, the field edit streams' templates and the
charts skill. What each is, how often the model test's stored runs used it (71
conversations under `tmp/agent-test/`), and what to change.

What the system prompt was written by: for the model that reads it (plain
sentences, a rule with its reason, no capitals for emphasis), each fact once,
and a text only where its task needs it. Anthropic's guide says the same of
emphasis: "CRITICAL: You MUST …" makes current models apply a rule too widely,
and plain wording does better
(https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices).

## The summary's prompt: no change

`SUMMARY_REQUEST` (`server/helpers/cut.ts`) was written on 2026-12-18 and
changed on 2026-12-21 and 23, a week before the system prompt, and already reads
as the system prompt does: plain sentences, each rule with its reason, no
emphasis. No stored conversation has a summary, so there is nothing measured to
change it by, and a check takes the lowered ceiling and a long conversation.

## The field edit streams' templates

`server/templates/` (written 2026-03): the request of `delegate_text_rewrite`,
to the small model (Claude Haiku 5.5 on the sandbox), with a system prompt of
its own. Nine calls in the stored runs: seven `rewrite`, two `fix_readability`,
in cases 22 and 23 and once in case 1. The requests themselves weren't stored
then: a transcript has the call and its result. Since 2026-12-29 a
conversation's file has them (`streams`: the system prompt and the message as
the small model got them, and its response).

What is wrong, by weight:

1. **The conversation's model writes the style guide into its instruction.** Six
   of the seven `rewrite` instructions repeat the site's rules ("Schweizer
   Rechtschreibung (ss statt ß), Anrede «Sie», einfache Sprache, kurze Sätze",
   "füge keine Fakten hinzu"). The stream's request already has them: a skill
   with `streamTemplates` goes into it. Nothing tells the model so: neither the
   tool's description nor the skill `rewrite-and-translate`. It costs output
   tokens of the large model in every delegated rewrite, and the rules then
   reach the writer twice, once in the model's own paraphrase.
2. **The page's text is in the system prompt.** `buildOutputFormatBlock` writes
   the fields' current values into it, and the skill's rules come after them.
   Text from the page gets the system's standing there, which the conversation
   never gives it (a note with `data: true` is always text of the user message).
   And the instructions sit on both sides of the data.
3. **`rewrite` has no instructions of its own.** On a site without a style
   skill, a delegated rewrite is told nothing about keeping to the text. The
   rule that the skill `rewrite-and-translate` got today is for the
   conversation's model only.
4. **`generate_content`'s default says to use headings** in an HTML field
   ("paragraphs, headings, lists"). A heading is a title paragraph on most
   sites; the sandbox's style guide says so, and replaces the default.
5. **Emphasis and repeats.** 18 words in capitals for emphasis ("Do NOT",
   "ONLY", "ALL", "NO"), two sections that say when to use which mode, and
   `fix_readability` and `translate` say their task in the system prompt and
   again as the user's message.

One call in the stored runs came back as "produced no changes" for a request to
shorten a text (`baseline`, case 1, on 2026-12-26). Seen once, and not explained
by any of the above: the request isn't stored.

### Proposed

- **The request's two parts.** The system prompt has what the writer is, the
  task's rules (the template's), the site's rules (the skills' text, or the
  template's defaults) and the format. The user's message has the fields and
  then the task (the instruction, the target language, the flagged segments).
  The fields are numbered as now.
- **The texts,** written anew by the system prompt's rules: one section on the
  format with one example of each mode, each rule once, a reason where a rule
  has one (why plain fields take no tags, why nothing may stand outside the
  markers: the editor reads the response as edits), no capitals.
- **`rewrite`'s defaults:** keep the meaning and every piece of information, add
  none, keep the HTML structure. `generate_content`'s default loses its
  headings.
- **The tool's description** of `delegate_text_rewrite` says what the writer
  has: the fields' texts and the site's writing rules. So an instruction says
  what to change, and repeats neither.

The format's markers and the parser stay as they are.

### Decided

Jan, 2026-12-29: as proposed. First a run with the templates as they are, so
that the two compare: cases 22 and 23 and the translation case, with the
streams' requests in the files.

### The run before (`stream-record`, 2026-12-29)

With the templates as they were, three conversations:

- **Case 22** (`fix_readability`, four fields): two requests. The first had a
  system prompt of 12,208 characters and wrote all four fields anew (no search
  and replace), and one of them with "Außerdem": the style guide stood after the
  fields, at the prompt's end. The "ß" was accepted and is on the stored page.
  The second request, a retry for one field, replaced one sentence. 11 edits
  accepted, as in the two runs before.
- **Case 23** (`rewrite`, two fields): one request. The instruction has 643
  characters, of which the task is the first 200: the rest repeats the style
  guide ("Schweizer Rechtschreibung (ss statt ß)", "nichts hinzufügen", "keine
  Überschriften").
- **The translation case** (14) made no stream: the model translates one text
  itself, with `update_text_fields`. No case reaches the `translate` template.

### Built (2026-12-29)

As proposed. `resolveTemplate` puts the template's own text, the writing rules
and the format into the system prompt, and the fields and the task into the
user's message; `templates/index.spec.ts` has the rules. The tool's description
and its `instruction` say what the writer has.

### The run after (`stream-record-fix`, 2026-12-29)

|                                            | Before                             | After                      |
| ------------------------------------------ | ---------------------------------- | -------------------------- |
| Case 22: the stream's system prompt        | 12,208 characters, with the fields | 4,002, nothing of the page |
| Case 22: requests of the stream            | 2 (one retry)                      | 1                          |
| Case 22: edits accepted                    | 11                                 | 11                         |
| Case 23: the instruction                   | 643 characters                     | 331                        |
| Case 23: output tokens of the conversation | 944                                | 697                        |

- **Every field got its edit** in both cases, and no response had text outside
  the markers.
- **Case 23's instruction** no longer has the style guide's spelling, times and
  headings. It still says "in kurzen, aktiven Sätzen und einfacher Sprache" and
  "Behalte alle Angaben … bei, füge nichts hinzu", which the writer has too.
- **Case 22 still has "Außerdem"**, the same word in the same sentence as
  before, with the rule now ahead of the format and the fields. The small model
  writes "gemäss", "massstabgetreu" and "regelmässig" beside it. Not the
  layout's: a habit of the model with this word. Open.
- **Case 22 still writes all four fields anew.** Each has two or three flagged
  sentences that are most of its text.
- **The `translate` template wasn't reached.** For "Übersetze alle Texte dieser
  Seite neu aus dem Deutschen." the model called `auto_translate_paragraphs`
  twice (the backend's service, which has no key on this machine: no results),
  and then told the user so, without `delegate_text_rewrite`. Its template is
  checked by its spec only.

One conversation each: a direction, not a measurement.

## The charts skill

`src/modules/charts/runtime/blokkli/skills/charts.ts` (2026-05, its tools list
changed 2026-12-26): 5,050 characters. Loaded in three stored conversations,
each with one `get_chart_data` and one `create_chart`, none refused. Once
loaded, it is in every later request of the conversation.

About half of it says what the tools' descriptions and schemas say: the list of
tools with what each does, the workflow (read, then update), the advanced tools'
three descriptions, that colours are in the schema. A section "IMPORTANT" has
the two rules that no description has.

### Proposed

A text of what no tool says, about a third of today's:

- which tools come with the skill and which to load for which task (as now);
- a chart is made with `create_chart` and changed with `update_chart`, not with
  the paragraph tools, and why: they find the option that holds the chart's
  data;
- the types in two groups (one series with a colour per category; several series
  with a colour each), and the age pyramid's split;
- advanced charts: for what the structured types can't show, and no conversion
  between the two kinds;
- a chart bound to a data source: its categories and series can't be changed
  until the user unbinds it.

Left to the tools: the options of a type (`get_chart_type_options`), the number
and date formats and the options that take `null` (the schemas' descriptions;
moved there where one is missing).

### How it's checked

With the model (Jan): the case `numbers-chart`, and one change to an existing
chart ("Mach daraus ein gestapeltes Balkendiagramm."), which no case has and
which needs the two tools that the skill doesn't load.

### Built (2026-12-29)

Jan: as proposed. The text has 1,380 characters for 5,050, in six lines, and a
spec (`skills/charts.spec.ts`: its length, every chart tool by name, the
paragraph tools with the reason). Nothing had to move into a schema: the
formats, the options that take `null` and the colours are described there, a
type's options come from `get_chart_type_options`, and `update_chart` says
itself why it refuses the data of a chart with a data source.

The check with the model is open (Jan), as above.
