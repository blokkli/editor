# The replies' small remarks: R4, R5, R6, R7 and R9

**State: measured, proposed, decided, built and checked with the model on
2026-12-28 (run `reply-wording`). R7, R9 and R6 are done. Open: whether R5's
sentence stays as it is ("The check's results", at the end).** The model test's
remarks on how a reply reads (`agent-system-prompt-model-test.md`, "To decide
with Jan", 7): quotation marks (R7), the word for a paragraph (R9), a list with
bold labels after a change (R4), what a short reply leaves out (R5), and a
plan's step that is completed with its work (R6). Jan picked them as the next
entry.

## Measured

The 50 conversations stored since the system prompt was written anew (2026-12-26
to 2026-12-28, every run but the baseline): 117 replies that end a turn.

| Remark                           | In the replies                                             |
| -------------------------------- | ---------------------------------------------------------- |
| R7, „…“ in place of «…»          | 6, against 64 with «…»; 5 of the 6 are case 17's           |
| R9, "Absätze" for the paragraphs | 2, both case 14's (one in each of its runs)                |
| R4, a list with bold labels      | 23; 6 of them short, with two or three points              |
| R5, a contradiction pointed out  | case 12's second reply: 1 of 3 runs (the baseline: 1 of 1) |
| R6, a step completed with a call | 5 of 5 in one plan (2026-12-26), 0 of 2 in another (today) |

- **R7.** Case 17 (the weather, the setup) reads nothing of the page and loads
  no skill: every reply of it that quotes has „Strandbad“, in both of its runs
  (2 and 3 of 5 replies, none with «…»). The baseline's run of the case had «…»
  in 4 of 5 and „…“ in none: so it came with the new prompt, and isn't one
  sample's chance, as the remark had it after the first run. The sixth is a
  reply after a cancelled question. Where the page or the style guide was read,
  the replies have «…». The prompt says nothing on a reply's typography.
- **R9.** "Absätze löscht man in der Originalsprache der Seite": the general
  word, where no single paragraph is meant. Elsewhere the replies say what a
  paragraph is ("der Text unter …"), or "Blöcke" (7 replies), "Element" (3). The
  editor's German interface says "Block" in 112 of its texts, and "Absatz" in 2.
- **R5.** The second prompt of case 12 makes a fact say "Täglich offen", and the
  page's notice says that the pool is closed in bad weather. The notice was in
  the conversation in every run (the structure's read). The reply said so on
  2026-12-28 ("«Täglich offen» könnte dem widersprechen") and not in the two
  runs of 2026-12-26, which were one sentence on what changed.
- **R6.** The server marks a step as worked on when a call goes out, not when it
  succeeds. A `complete_plan_step` in the same response as a call that failed is
  taken, and the step is ticked. _Wrong as written, found while building:_ a
  step counts as worked on with its first call that succeeds, so a completion
  beside the step's only call, failed, was refused already. What was taken is a
  completion beside a failed call once another call of the step had succeeded, a
  read before the write for one ("Built").
- **R4.** The short ones are a sentence and two or three labelled points, each
  with its link, and a remark below where there is one (the caption that no
  longer fits; the text further down that now says the same twice).

## Proposed

1. **R7: «…» in German replies.** `talking`'s line on German gets a clause: "In
   German, address the user informally ("du", "dich", "deine") and quote with
   «…», as the editor's interface does." Recommended. The module's German is
   Switzerland's already: a reply's "ß" becomes "ss" on its way to the panel.
   Not that way for the marks: „ and “ can't be replaced character by character,
   since “ also opens an English quotation.
2. **R9: "block" is the word.** `role` gets a sentence after the one on the
   names to leave out: "What your tools call a paragraph is a block in the
   editor's interface: use that word when you need one for it." Recommended: it
   is what the toolbar and the menus say.
3. **R5: a reply says what no longer fits.** `talking`'s line on short replies
   gets a sentence: "If a change leaves something on the page that no longer
   fits it (a caption, a text that now says the opposite), say so in a sentence:
   the user may not see it." Recommended. The risk is a remark after every
   change, which the check looks for.
4. **R6: a step isn't completed in a response whose call failed.**
   `complete_plan_step` is refused when a call before it in the same response
   failed, with an error that says so: the model then sees the failure before
   the step is ticked, and completes it in a later response (the rules say to
   complete a step that can't be done). Recommended. No words of the rules
   change, so the loop's spec is its check.
   - Not proposed: to have every step completed with its work. It would save a
     request a step (about 0.2 cents and one to two seconds), but a step whose
     call the user answers (a rewrite's approval) would be ticked whatever they
     answered.
   - A correction: the question that offered this entry said that R6 "saves a
     request per step". It is the other way round: R6 is the remark that a step
     was ticked before its calls' results were known.
5. **R4: left as it is.** The lists are short and each point has its link. To
   change if Jan finds them too much in the panel: "two or three points are
   sentences, a list is for more".

## The check, by Jan

After the build, with the model:

- Case 17's conversation (three prompts, no tools): «…» in its replies.
- Case 14's conversation: "Blöcke" where it said "Absätze".
- A new short case, twice: one prompt on the Strandbad that makes a text
  contradict the notice ("bei jedem Wetter offen"). Expected: the change, and a
  sentence on the notice.
- The short run's first conversation (cases 1 to 5), once: no remark where
  nothing stopped fitting, and replies as short as before.

## Not known

- How often a production conversation reads nothing of the page, where R7 shows.
- Whether the sentence of R5 changes anything: one case, three runs. Its check
  has no run of the new case before the change to compare with.

## Built

2026-12-28, in one commit, as proposed.

- **R7:** `talking`'s line on German: "… and quote with «…», as the editor's
  interface does."
- **R9:** `role`: "What your tools call a paragraph, the editor's interface
  calls a block: say "block" when you need the general word."
- **R5:** `talking`'s line on short replies: "If the change leaves something on
  the page that no longer fits it (a caption, a text that now says the
  opposite), say so in a sentence: the user may not see it."
- **R6:** `complete_plan_step` is refused when a call before it in the same
  response failed (`STEP_CALL_FAILED`), whatever the step had done before. The
  measurement above had the gap wider than it was: the loop's spec showed that a
  completion beside the step's only call, failed, was refused before too ("no
  work for this step yet"). The spec has both: the step's only call failed, and
  a write failed after a read that succeeded, which was ticked.
- **The model test:** case 25, "A change that no longer fits the page" (a
  summary, then a sentence that contradicts the notice).

### Checked

- The four new specs failed against the unchanged code, and pass.
- `bun run verify`: all 12 gates. E2E: the specs that run a plan.

### The check with the model

The head changed: the first conversation writes it anew.

1. "What the agent declines" (case 17), its first three prompts: «…» around the
   page's name, no „…“.
2. The translation's conversation (case 14): "Blöcke", not "Absätze", where it
   says that they are deleted in the original language.
3. "A change that no longer fits the page" (case 25), twice: the sentence is
   added, and the reply says that the notice says the opposite.
4. The short run's first conversation (cases 1 to 5), once: no remark where
   nothing stopped fitting, replies as short as before, and "Block" where a
   general word is needed.

### The check's results

Jan, 2026-12-28, run `reply-wording`: four conversations.

| Conversation                     | Seen                                                                                   |
| -------------------------------- | -------------------------------------------------------------------------------------- |
| Case 17, its first three prompts | «Strandbad» in all three replies, and "Blöcke hinzufügen, verschieben, …" in its list  |
| Case 14                          | "Blöcke werden in der Originalsprache der Seite gelöscht."                             |
| Case 25, once                    | The sentence added, and a second paragraph: it contradicts the notice, which is quoted |
| Cases 1 to 5                     | 9 replies: 6 as short as before, 3 with a remark                                       |

- **R7 and R9:** no „…“ in the run's replies (18 «), "Block" where the general
  word is needed. Done.
- **R5, where something stopped fitting:** case 25's reply says so, and asks
  which of the two is right. Stored once, not twice.
- **R5, in the short conversation,** against the same prompts in five earlier
  runs, whose replies to them were one or two sentences without a remark:
  - After "Etwas lockerer im Ton." the reply asks to check a sentence of its own
    new text: "Neu steht darin «springen Sie vom Steg in den See»: Prüf bitte,
    ob das dort erlaubt ist". Two requests later, after it had read the page for
    the next case, the model changed that sentence without being asked, and said
    so: the rules say "Springen Sie nicht vom Steg". The remark was right. The
    invitation was the model's own (below).
  - After the kiosk was added to the notice: "Zum Restaurant steht dort nichts:
    Falls es dann offen oder zu ist, kann ich das ergänzen." Nothing had stopped
    fitting: this is the remark the sentence wasn't meant for. One of nine
    replies.
- **Requests:** 31 for the short conversation, 30 in the run before.

### Seen beside it

- **A looser tone added an invitation that the page forbids.** The text had "ein
  Steg in den See"; the rewrite made it "springen Sie vom Steg in den See". No
  skill and no line of the prompt says that a rewrite keeps to what the text
  says. The user accepted the text in its approval. Noted in
  `agent-follow-ups.md`.

### Open: R5's sentence

- **A, as built.** Recommended. One reply of nine got a sentence that it didn't
  need, and two said what the user had to know. To watch in the next runs.
- **B, narrower:** only for what the page now says wrongly, and no offer of
  another change. It needs the short conversation and case 25 once more, and may
  lose offers that fit ("Soll ich sie so ändern?", for the caption).
