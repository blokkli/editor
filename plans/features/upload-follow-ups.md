# Uploads: what's left

Pasting and dropping files uploads them with progress, and fills in the media's
fields before it's saved (built 2026-10 to 2026-11; `docs` and the commits
describe it). Parked:

- Setting the focal point of an existing image, such as a block's (waiting: it
  belongs to the file, so it changes every page using the image, outside the
  edit state; better as "edit this media" with the same descriptions).
- Alt texts from the agent's model, for any backend (parked by the user,
  2026-10-11: it belongs to a bigger feature, images for the agent, such as
  uploading them in the chat; that one is proposed in
  `agent-attached-image-upload.md`, undecided). And generating the alt texts of
  all of a dialog's images at once.
- Adding a dropped file to a multi-value media field ("Add to …", as media
  library items can).
- Rendering a node's fields with the same descriptions, saved through
  `update_host_entity_field_value`.
- More widgets: multi-value options first, then formatted text and entity
  references.

Dropped: starting the uploads while the user places the files. A drag from the
operating system gives the browser no file contents until the drop.
