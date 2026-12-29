# Compositions trial: what's left

A fresh agent session set up compositions in a real Liip project (Drupal
multi-site, Rokka, Tailwind v4) from the setup skill and the docs only. Its
report: `/home/dulnan/Development/winterthur/compositions-trial.md` (41
findings). Every finding is fixed, decided or dropped (2026-12-15 to
2026-12-23); git has each with its commit
(`git log -- plans/compositions-trial.md`).

## Open

- **The frame in the model test** (proposed 2026-12-17, not decided): the briefs
  ask for a frame too, the agents write the composition paragraph's `options`
  beside the source, texts and `paragraphs`, and the check reads them.
- **The setup skill's Rokka component** is written from the module's code and
  not tested in a Rokka project: the second trial run tests it.

## For the release notes

What the next release's changelog must name (the `changelog` skill), from the
decisions above:

- **The tokens' secret has new names** (F4 + F5): Drupal
  `$config['paragraphs_blokkli.settings']['auth_secret']` (was
  `paragraphs_blokkli_agent.settings`), Nuxt `NUXT_BLOKKLI_AUTH_SECRET` (was
  `NUXT_BLOKKLI_AGENT_AUTH_SECRET`), in every environment. The two variables may
  have different names; their values must match. Without them, the agent is
  hidden and compositions don't compile. Delete the leftover
  `paragraphs_blokkli_agent.settings` from the config sync.
- **The agent's packages are peer dependencies** (F8, F22): install `turndown`,
  `mammoth`, `zod` (4.5 or newer) and the provider's SDK; Nuxt stops at start
  and names a missing one. zod is no longer blökkli's own copy: the project's
  tools and blökkli's share the app's.
- **Database updates** (F6): `drush updb`, then `drush cex`.
- **A placed component's root can be a component** (F15, F40): `rootTag: 'a'` in
  `defineBlokkli()` names the element it renders (`<NuxtLink>`, the site's link
  component); without it, the build warns. blökkli reads placed components with
  Vue's parser: a component that edits several fields takes no text (warning).
- **The dev server notices the project's `blokkli/` folder** (F27): new files
  there (compositions, agent tools, prompts, chart types) and edited guides
  (`site.md`, `guide.md`) arrive without a restart.

## For the second trial run

What the client project needs, and what only it can test:

- `tokens.ts`: `frame` for `layoutWidth` (`small`: `0: 100vw − 32`,
  `768: 83.33vw − 29`, `1024: 83.33vw − 57`, `1280: 66.67vw − 56`, `1380: 864`;
  `normal` from `container`; `full`).
- The composition component renders `BaseSection` from the options, passes
  `frame` and `atTop`; the image component renders `placement.sources` in a
  `<picture>` with Rokka. The setup skill's Rokka component is written from the
  module's code, not tested in a Rokka project.
- `rootTag: 'a'` on `Link/Composition.vue`; nuxt-page-dependencies 1.2.1.
