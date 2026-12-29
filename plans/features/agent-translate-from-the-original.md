# The agent translates from the original

Proposed 2026-12-29, decided (option A) and built the same day. Open: the check
with the model. It began as "no case of the model test reaches the `translate`
template". The template isn't reached since it can't do what the agent's own
texts say it does.

## What there is

In a translation (the edit mode `translating`), a text gets translated in three
ways:

| Way                                                  | Who translates                | From                                                           |
| ---------------------------------------------------- | ----------------------------- | -------------------------------------------------------------- |
| `update_text_fields`                                 | the conversation's model      | the text the field has now, as the model read it               |
| `auto_translate_paragraphs`                          | the backend's service (DeepL) | the original: `loadTextFieldValuesForLanguage(sourceLanguage)` |
| `delegate_text_rewrite` with `template: 'translate'` | the writing model             | the text the field has now (`readAgentFieldValue`)             |

In the stored runs of the model test, the conversations on a French page made
six calls of `update_text_fields` and two of `auto_translate_paragraphs`, and
none of the `translate` template.

## What is wrong

1. **The `translate` template never has the original.** It gets the field's
   current text and the target language. For a text that isn't translated yet
   (the field still has it in another language) that works. For a text that is
   translated, it gets the French text to translate into French.
2. **The agent's texts send the model there for exactly that.**
   `auto_translate_paragraphs` answers a request for texts that are translated
   and up to date with "To retranslate a text anyway, use
   `delegate_text_rewrite` with `template: 'translate'`", and its description
   says to take it "when the user specifically wants the agent to do the
   translation, or when no backend translation service is configured".
3. **The agent can't read the original at all.** No tool returns a text in the
   page's source language while a translation is edited. In the check of
   2026-12-29 ("Übersetze alle Texte dieser Seite neu aus dem Deutschen.", run
   `stream-record-fix`) the model said so: "Ich sehe hier nur die französischen
   Texte, nicht die deutschen." It didn't delegate, which was right.
4. **A failed request of the service is told without its reason.** The backend's
   answer has `errors`; the tool's result says "returned no results" and to
   retry. The model then called it a second time, with fewer paragraphs. (On
   that machine DeepL has no key. The tool is offered when the module with the
   mutation is installed, with or without a key.)

## Options

**A: the `translate` template translates from the original.** In a translation,
`delegate_text_rewrite` loads the fields' texts in the page's source language
(the adapter method that `auto_translate_paragraphs` uses) and sends those to
the writer, with the source language named. The diff the user accepts is against
the translation as it is. Without the adapter method, or outside a translation,
the field's current text is translated, as now. The texts of
`auto_translate_paragraphs` then say what is true. The failed request's reason
reaches the model.

**B: the texts say what the template does.** No change to what is sent. The
tool's description and the two hints say that `translate` is for a text that a
field still has in another language, and nothing sends the model there to
translate anew. The failed request's reason reaches the model.

**C: no `translate` template.** The model translates a text itself; many texts
go to the service or aren't translated at once.

## Recommendation

A. A site without a translation service has no other way to translate a page's
texts at once, and "translate this again" is an ordinary request that today ends
in a French text translated into French or in a refusal. The source language is
the host's, as everywhere (never a parameter).

Not part of it, and a candidate of its own: a way for the agent to read the
original while a translation is edited (to check a translation against it).

## How it's checked

- Specs: the request's fields have the original's text in a translation; the
  template names both languages; without the adapter method the current text is
  sent. An E2E spec with a scripted stream on a French page.
- With the model (Jan): "Übersetze alle Texte dieser Seite neu aus dem
  Deutschen." on the Strandbad's French page. On a machine without DeepL's key
  the service fails first, which shows whether the reason and the hint now lead
  to the delegated translation.

## Built (2026-12-29)

Option A (Jan). While a translation is edited, `delegate_text_rewrite` with the
template `translate` loads the texts in the host's source language and the
request's fields have those; the template names both languages, which are the
editor's and not the model's. The diff is against the field's own text.
`auto_translate_paragraphs`' description and hints say what is true now, and a
failed request tells the service's reason and not to call it again.

Specs: `sourceTexts.spec.ts`, two cases in `templates/index.spec.ts`, and an E2E
test in `stream-record.test.ts` (a translated title of the fixtures' "Notices",
translated anew: the request has "Translated notice" and "from English into
German", whatever language the script's call names).
