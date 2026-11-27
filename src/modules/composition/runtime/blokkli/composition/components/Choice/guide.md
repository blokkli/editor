One option at a time, as a radio group: an image switcher, a choice between
plans. Like `<Tabs>`: inside the root, the list (`data-part="list"`) with a
trigger per option (`data-part="trigger"`), then the panels
(`data-part="panel"`, a `<div>` each; an `<Option>`'s class goes on its panel).
`data-state="active"` or `"inactive"` on triggers and panels; `--index` and
`--count` on the root. `default` is the `value` shown first. `label` names the
group for screen readers ("Plan", "View"): write it in the page's language.

Inactive panels are hidden for you, as in `<Tabs>`: don't set `display` on a
panel's class. Each panel holds its own content: a choice that would repeat
content in several panels (an "All" option) isn't one.
