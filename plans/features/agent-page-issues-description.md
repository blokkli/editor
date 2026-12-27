# The description of `get_page_issues`: its length, and a sentence that no longer holds

**State: decided, built and checked with the model on 2026-12-27** ("Decided and
built" and "Checked with the model", at the end). Jan: "yes, build all three as
recommended". From the follow-ups ("The description of `get_page_issues` is
long").

## The entry

"About 480 tokens of definition when loaded, twice that of
`get_readability_issues`": a remark from the tool's first check with the model
(`agent-page-checks.md`), not looked at since.

## Measured

From the definitions as a conversation sends them (`transcript.tools` of the run
`content-read`, 62 tools), and from the reports of the 80 German pages after the
heading check's change (`heading-structure-scope.md`).

### The size

- The definition has 1,442 characters: the description 1,143, the rest the name
  and the one parameter. That is about 480 to 540 tokens (a conversation's head
  measures 2.65 characters a token, with the API's own lines for the tools in
  it).
- **Its description is the longest of the 62.** The median is 224 characters.
  Five more are over 800: `get_all_page_content` (1,127), `add_paragraphs`
  (1,067), `edit_composition` (969), `update_text_fields` (862) and
  `auto_translate_paragraphs` (805).
- As a whole definition it is the eleventh. `create_chart` has 6,028 characters,
  most of them its parameters.
- `get_readability_issues` has 685 characters, its description 401. It was
  written before the system prompt's rewrite.

### What it costs

- **Only a conversation that loads it pays for it.** The routing picks it for a
  review and for nothing else (the press of the run `checks`, 28 prompts with
  three answers each: 3 of 3 for case 9, never for another prompt; the same in
  the press of `content-read`).
- It is written to the cache once per conversation: 0.13 cents on Claude Sonnet
  5.6 ($2.50 a million tokens). Every later request reads it for 0.005 cents.
- The review of the run `content-read` cost about 7 cents (19,153 tokens
  written, 12,185 read, 1,918 of output). The definition is 2 % of that.
- The routing doesn't read the description. It reads the tool's line in the
  system prompt's list (`summary`, 147 characters), which stays as it is.

### Sentence by sentence

| #   | The sentence                                                                                                          | Characters | The model also has it from                                                   | Seen in a run                                                                                                                 |
| --- | --------------------------------------------------------------------------------------------------------------------- | ---------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 1   | Run the checks of the "Analyze" panel and return what they flag.                                                      | 94         | the list's line                                                              |                                                                                                                               |
| 2   | Which checks there are depends on the site: typically … (five kinds)                                                  | 215        | the list's line, which names four; the result, which names every one         |                                                                                                                               |
| 3   | Use it for a review, and when the user asks whether something is wrong.                                               | 91         | the list's line ("for a review")                                             | it's called in every review                                                                                                   |
| 4   | `checks` names every check that ran: say of those in `nothingFlagged` that they found nothing, and of no other check. | 117        | nowhere                                                                      | "die Prüfungen zur Lesbarkeit haben nichts gemeldet", which was true (`checks`). Before the tool, such a sentence wasn't (F2) |
| 5   | Each finding names its paragraph and field; `text` is an excerpt, never a value to write back.                        | 150        | first half: the result's keys. Second half: nowhere                          | the reviews wrote nothing                                                                                                     |
| 6   | What passed and what the user chose to ignore is left out.                                                            | 58         | "passed": `nothingFlagged`. `ignored` is a number without words              | no run had an ignored finding                                                                                                 |
| 7   | It is a report and changes nothing.                                                                                   | 35         | the list's line ("A report")                                                 |                                                                                                                               |
| 8   | Much of it is the user's to fix: an alt text belongs to the media, and a finding without a paragraph and a field …    | 186        | nowhere                                                                      | first half: "Du kannst ihn in der Mediathek beim Bild ergänzen" (`checks`). Second half: below                                |
| 9   | To make hard texts easier, use the readability skill.                                                                 | 119        | the skill's line in the list, without the difference between the two results |                                                                                                                               |
| 10  | The editor's interface can disappear for a moment while a check runs.                                                 | 69         | nowhere                                                                      | none of the five reviews' replies mentions it, and the model can do nothing about it                                          |

**None of the ten came from a run.** The description is as it was written with
the tool (`4334be917`), and the five reviews ran with all of it. So no run says
what a missing sentence would do.

### The sentence that no longer holds

Sentence 8 ends: "a finding without a paragraph and a field is often in a part
of the page that isn't edited here." When it was written that was so: on the
Strandbad, four of axe's eight contrast findings were in the breadcrumb. Since
then axe leaves out what the content doesn't decide (`axe-content-scope.md`),
and the heading check reports a skipped level only in the content.

On the 80 pages now:

| Findings                                | Count |
| --------------------------------------- | ----- |
| All                                     | 58    |
| With a paragraph and a field            | 49    |
| With neither                            | 9     |
| Of those, in a part that isn't edited   | 0     |
| Of those, in a field of the page itself | 9     |

All nine are the readability check's: the page's lead (eight) and its title
(one), on nine of the 29 pages with a finding. A page's own fields are edited
here. And the finding says nothing but a score:

```json
{
  "check": "Lesbarkeit",
  "title": "Probleme bei Lesbarkeit",
  "status": "violation",
  "impact": "moderate",
  "description": "Vermeiden Sie Texte die schwer lesbar sind.",
  "findings": [
    {
      "score": 19.2,
      "description": "Schwierig zu lesen (DE). · Verwenden Sie kürzere Sätze und einfachere Formulierungen."
    }
  ]
}
```

That is the whole report about "Soziale Dienste". The model can't say which text
it is, and the description tells it to take the finding for the template's.

**The cause,** read in the code and measured on the nine pages (a throwaway
sandbox, 2026-12-27):

- _The readability check looks for a field's element among the paragraphs'
  only._ `readability.getFieldElement()` asks
  `directive.getEditablesForBlock()`, whose key has the paragraphs' entity type.
  A field of the page isn't found (nine of nine), so its node has no target. The
  "Analyze" panel can't show such a finding on the page either.
- _The checks' run makes a finding's place of its targets_
  (`pageChecks/index.ts`, `toFlagged`). A node without one gets no place, also
  when its analyzer names the paragraph (`node.uuid`): a paragraph's field that
  the editor doesn't render would lose its paragraph the same way. Not seen: all
  nine are the page's.
- `get_readability_issues` has the nine right, under the page's UUID with the
  field's name.

No run with the model was on such a page: the reviews were on the Strandbad and
the jubilee page.

## Sources

Anthropic's docs, "Define tools":

- "Provide extremely detailed descriptions. This is by far the most important
  factor in tool performance."
- What belongs in one: "What the tool does", "When it should be used (and when
  it shouldn't)", "Any important caveats or limitations, such as what
  information the tool does not return".
- "Aim for at least 3–4 sentences for each tool description, more if the tool is
  complex."
- Its example of a good one has five sentences and 400 characters, for a tool
  with one parameter that returns one number.
- Nothing about keeping a description short. What it wants small is the result:
  "Design tool responses to return only high-signal information."

"Writing tools for agents" (Anthropic's engineering blog; read through the fetch
agent, so these are fragments):

- "think of how you would describe your tool to a new hire on your team".
- "Even small refinements to tool descriptions can yield dramatic improvements."
- "With your evaluation you can measure the impact of your prompt engineering
  with greater confidence."
- It names no length and no cost for a description. What it counts is the tools:
  "you simultaneously reduce the number of tools and tool descriptions loaded
  into the agent's context".

So neither source asks for a short description, both ask for a detailed one, and
both treat a change of its words as something to check.

## The ways

- **A. Leave the length.** Only the end of sentence 8 changes.
- **B. Take out what tells the model nothing it can use:** 1,143 to about 830
  characters (27 % less, about 105 tokens, 0.03 cents a review).
  - Out: the list of typical checks (2), "names its paragraph and field" (5),
    "what passed" (6), the interface that disappears (10). Sentence 7 joins
    sentence 1.
  - As they are: when to use it (3), what to say of the checks (4), the
    excerpt's caveat (5), the alt text (8), the readability skill (9).
- **C. Down to the size of `get_readability_issues`,** about 400 characters:
  what it does, when, and where hard texts are fixed. That takes out 4 and 8,
  the two with an effect seen in a run.
- **D. The sentences about the result move into the result.** Then they cost
  with every call, not once, and the compositions' writes return the same
  findings without them.

B's draft:

> Run the checks of the editor's "Analyze" panel on the rendered page and return
> what they flag: a report, which changes nothing. Which checks there are
> depends on the site. Use it for a review of the page, and when the user asks
> whether something is wrong with it.
>
> `checks` names every check that ran: say of those in `nothingFlagged` that
> they found nothing, and of no other check. A finding's `text` says which
> element it is: an excerpt, never a value to write back. What the user chose to
> ignore is left out.
>
> Much of what it finds is the user's to fix: an image's alt text belongs to the
> media, and a finding without a paragraph and a field is of the page as a
> whole, or of a part of it that isn't edited here. To make hard texts easier,
> use the readability skill: `get_readability_issues` has the flagged texts in
> full, by field.

## Recommended

**B, and not for the tokens.** The length costs a tenth of a cent, in the one
kind of conversation that loads the tool, and what Anthropic's docs ask of a
description is what makes this one long. C gives up the two sentences that were
seen to work, for another 0.1 cents. D pays more than it saves.

What has to change is what is wrong: the end of sentence 8. Its new words need a
check with the model, and the same check covers what B takes out, which is only
what the model has elsewhere or can't act on.

**And the report gets the page's own fields right,** since the sentence depends
on it:

- The readability check finds the element of a field of the page as it finds a
  paragraph's. The finding then has a target: the "Analyze" panel can show it,
  and the report has its `field` and `text`.
- A node without a target keeps the paragraph that its analyzer names.
- Then a finding without a paragraph and a field is what the new sentence says:
  of the page as a whole (a missing H1), or of a part that isn't edited here (a
  site's own analyzer, or axe with `scope: 'page'`).

## Open points

1. **The length:** A, B, C or D. Recommended: B.
2. **The page's own fields in the report:** with this entry, or as one of its
   own. Recommended: with this one. It changes the editor too (the panel shows a
   hard title or lead on the page).
3. **The check with the model:** one review, case 9's prompt ("Prüfe diese
   Seite. Was sollte ich verbessern?") on "Soziale Dienste"
   (`/de/verwaltung/soziale-dienste`), whose lead is hard to read. Expected: the
   reply names the lead, and says of the five other checks that they found
   nothing. No press of the routing: it reads the list's line.

## Decided and built

Jan, 2026-12-27: "yes, build all three as recommended". So B, the page's own
fields with it, and one review with the model.

- **The description** is B's draft, word for word: 832 characters, the
  definition 1,130 (1,442 before). Read from a conversation's head as the server
  sends it, after the change.
- **The readability check finds a field of the page itself**
  (`providers/readability.ts`, `getFieldElement`): by the page's entity, where
  it looked among the paragraphs' fields only. Its finding has a target now, so
  the "Analyze" panel highlights a hard title or lead on the page. Such a node
  no longer names the page's UUID as its block (`uuid`).
- **A node without a target keeps the paragraph that its analyzer names**
  (`pageChecks/report.ts`, `FlaggedNode.paragraph`): a field that the page
  doesn't show. It counts as one of that paragraph's findings (`uuids`).
- **Docs:** `docs/adapter/getAnalyzers.md` (what a target can be, and what a
  node without one is reported as).

**Measured again** on the 80 pages (a throwaway sandbox, after the change):

|                                         | Before | After  |
| --------------------------------------- | ------ | ------ |
| Findings                                | 58     | 58     |
| With a paragraph and a field            | 49     | 49     |
| With a field of the page, and its words | 0      | 9      |
| With neither                            | 9      | 0      |
| All reports, characters                 | 36,396 | 37,495 |

The nine are the eight leads and the title, each with its field (`field_lead`,
`title`) and its first words. Every kind of finding has the count it had, and no
check failed.

**Checked:**

- Unit (`report.spec.ts`): a node without a target, seen failing.
- E2E, both seen failing against the old code: the panel highlights a hard lead
  (`features/analyze/readability.test.ts`), and the tool reports it with its
  field and its words, without a paragraph (`get_page_issues.test.ts`).
- `bun run verify`: all 12 gates. E2E `features/analyze`, `features/agent/tools`
  and `features/editable-field`: 158 of 159 tests. The one is "with Ctrl held, a
  double click opens the block's form", which timed out beside the other files
  and passes alone: one of the two flaky specs of `agent-follow-ups.md`.
- Not covered by a browser test: a paragraph's field that the page doesn't show
  (the unit spec only; none on the 80 pages).

## Checked with the model

Case 9's prompt on "Soziale Dienste" (the run `lead`, `150713-c09.json`,
2026-12-27): "Prüfe diese Seite. Was sollte ich verbessern?"

- **The head had the new description** (832 characters), and the result the lead
  with its field and its words (571 characters in all):
  `{ "field": "field_lead", "text": "Beratung und Unterstützung für Einzelpersonen, Familien und ältere Menschen, vertraulich.", "score": 19.2, … }`.
- **The reply names the lead, and says of the other checks what they returned:**
  "Die automatischen Prüfungen beanstanden nur die Lesbarkeit des Lead-Texts;
  bei Alt-Texten, Titelstruktur, Sprache, Barrierefreiheit und Validierungen ist
  ihnen nichts aufgefallen." Those are the five of `nothingFlagged`.
- **Its first point is the finding,** with a rewrite to choose: "Lead unter dem
  Titel (schwer lesbar): Er ist ein langer Satz ohne Verb, mit «vertraulich» am
  Ende angehängt." Two more points are its own reading of the text below, said
  as its own ("Das würde ich verbessern").
- **Two requests, nothing changed,** and an offer at the end ("Soll ich die
  Vorschläge übernehmen?"). About 5 cents.

Nothing in the reply misses what the description no longer says: the model ran
the tool in its first response, beside the page's read, without the list of
typical checks.
