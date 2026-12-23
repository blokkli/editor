# The model test

Whether a model writes good compositions from what the agent reads, and nothing
else. Run it after a change to that: the guide (`runtime/agent/guide.ts`), the
skill or the tools' descriptions, a component's `guide.md`, or the sandbox's
`site.md` and tokens.

The four briefs are sections of one page, "850 Jahre Blockingen": a hero with a
mosaic of photos and a number that counts up (`brief-hero.md`), three festival
days in columns that become tabs on phones (`brief-programme.md`), three cards
that are links as a whole (`brief-mitmachen.md`), and a timeline whose moments
appear one after another (`brief-chronik.md`).

1. **What the agent reads:** in the sandbox's editor (the dev server), open the
   sidebar "Test cases", then in the browser's console save to two files the
   guide,
   `(await window.__BLOKKLI__.test.runAgentTool('get_composition_guide', {})).guide`,
   and the tool as the model gets it,
   `window.__BLOKKLI__.test.getAgentToolDefinition('create_composition')`.
2. **One agent per brief,** in parallel, Sonnet, with only these two files and
   the brief: no tools, no repository. It writes the source, its texts (a JSON
   object, by key) and the placed paragraphs' values (`paragraphs`).
3. **Compile** the four sources against the sandbox, in the container (the
   secret is there), from files below the repository:
   `bun run blokkli composition compile --url https://blokkli.ddev.site --strict <files>`.
   Errors and warnings show what the guide left unclear.
4. **Read the sources** against their briefs: tokens rather than raw values, the
   site's classes, the right mechanic, every word in `texts`, the placed
   paragraphs' tags and their values (every key, the fields by their names, the
   values' shapes). A text that appears twice has one key (a day's tab and its
   column's head in the programme), words that are only equal by chance have
   their own (its two events at 14.00), and no content is written twice for
   another width. A mistake that two agents make is a gap in the guide: fix the
   guide, never the brief.
5. **Changes,** when what the agent reads about them changed: give an agent the
   guide, the skill, a finished programme with its texts, and the definitions of
   `edit_composition` and `update_text_fields`, and ask for the calls it would
   make. "Only in the tab, Friday should read «Fr»" is an edit that gives the
   tab a key of its own; "Rename «Eröffnung» to «Auftakt»" is one
   `update_text_fields`.

**Done when** all four compile with `--strict` without warnings, and no mistake
recurs across the briefs.
