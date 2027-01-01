# The agent's question: its finding, and several at once

Proposed 2027-01-01, decided the same day (Jan): 1 A, 2 A, and the card's UX
first. **Step 1, now:** Jan tries the card in the styleguide (the entry
"Question", its variants "MOCK …": `Mock.story.vue` and the story's additions,
throwaway and not committed, so only on the laptop). **Step 2:** the build.

## What happens today

Measured on the 18 questions of the runs stored on the laptop (17
conversations), and read in the code.

- **The question is the card's header:** medium weight, in the grey bar
  (`ToolCard`'s `title`). It is all the user sees of the turn: no response with
  a question had a text before it, and the tool's description says to explain
  options in their description, "not in a text before the call".
- **So the finding goes into the question.** 28 to 307 characters, 4 over 200
  (the other machine's runs: 5 of 22). A long one says what the agent did and
  found, and asks in its last sentence: "Die zwei Einleitungstexte sind gekürzt.
  Für die FAQ: Die Hunde-Frage gibt es schon (…). Zu Parkkarte und Abfallmarken
  habe ich keine Fakten (…). Wie soll ich vorgehen?" (228).
- **After the answer** the conversation's row is `question -> answer`, and the
  model gets the same string back as `label`: the question once more.
- **Two decisions in one question:** 5 of the 18, all of one case under the old
  prompt (an FAQ entry that exists, and facts that are missing). Their options
  mix both decisions, so some answers can't be given. One conversation asked the
  two in two responses. None since the new prompt.
- **Two calls in one response work already** (tried with a mock script): the
  cards come one after the other, and the model gets both answers with one
  request. No stored response did it, and nothing tells the user that a second
  question follows.
- **Anthropic's tool for the same models** (`AskUserQuestion`, the Agent SDK's
  "Handle approvals and user input"): `questions` ("1-4 questions with 2-4
  options each"), each with `question` ("The full question text to display"),
  `header` ("Short label for the question (max 12 characters)"), `options`
  (`label`, `description`) and `multiSelect`; the answers are a record by
  question. The page gives no reason for several in a call. The shape has no
  field for a finding: the question carries it, and is shown as text below its
  header.

## Decided

1. **Where the finding goes.**
   - **A, the question is text** (recommended): it moves from the header into
     the card's body, in the reply's type, as long as it needs. A new `header`
     (two or three words) is the card's title, and after the answer the row is
     `header -> answer`. Anthropic's shape.
   - **B, a field of its own:** `context` holds the finding and is the body's
     text; the question stays the header, short. Two fields the model has to
     keep apart.
   - **C, a text before the call:** an assistant message, then the card. Sonnet
     5.6 at `medium` writes none unless the prompt asks for it, and the
     production project's model listed the options twice that way.
2. **Several questions in a call.**
   - **A, `questions`, 1 to 4** (recommended): one card, a question at a time
     with its place ("1 of 2") and a way back, one "Confirm". An answer per
     question in the result, `paragraphUuids` per question. The evidence of need
     is thin (one case), but the tool's shape changes with 1 anyway: one change,
     one check with the model, and options that mix two decisions were the worst
     of the stored questions.
   - **B, as it is:** the description says "one decision per question", and to
     call the tool twice in a response for two.
3. **The card's look** is tried in the styleguide first (the entry "Question":
   its story is there), as variants of mock questions: a long question as text,
   the header, the steps. Jan picks, then it's built.

## What is built then

- The tool's schema, descriptions and result (`tools/ask_question/`), its card,
  the row's label; `answer.ts` and its spec.
- The places that name the tool's shape: the rejection hints in
  `fieldDiffApproval.ts` ("2 or more alternative texts for each" becomes a
  question each), the styleguide's story, the E2E helper `answerAgentQuestion`
  and the specs that script a question (seven files), the docs and the skills.
- Stored conversations with a question of the old shape: unreleased, so they
  become unreadable (no conversion).
- A check with the model, three cases: a request that the user may not do (case
  21), a table from the library (case 13), and the FAQ with two decisions (case
  3).

Left as it is: what of the model's thinking is shown (noted in the list).
