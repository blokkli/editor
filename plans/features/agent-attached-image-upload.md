# The agent puts an attached image on the page

**State: proposed on 2026-12-28; left for later, undecided** (Jan: "I'd defer
this, it's not super important"). From the follow-ups ("The agent can't put an
attached image on the page. That needs an upload to the media library."). It is
also the feature that "Alt texts from the agent's model" was parked for
(`upload-follow-ups.md`, 2026-10-11: "it belongs to a bigger feature, images for
the agent, such as uploading them in the chat").

Since then (2026-12-29) a tool's result can have images (`QueryResult.images`,
the agent's screenshots). The model reads them named by their place in the
result ("Picture 1"). The label proposed below for an attached image ("Image
3:") would be a second way to name an image: to settle with open point 2.

## The problem

The user attaches a photo and writes "put this below the intro" or "use it as
the teaser's image". The agent sees the image and can't do it: no tool takes an
attached image. The system prompt tells it to say so: "You can't put such an
image on the page: none of your tools takes it. If the user asks for that, tell
them so, and that they can drag the file onto the page themselves."

The user then handles the file a second time, and places it themselves. A pasted
screenshot has no file to drag.

## What the code has

- **The editor uploads files already**, in a dialog: `UploadDialog` takes
  `File`s, uploads them, shows each media's form (the alt text, a focal point,
  what the backend's form has), and ends with `{ type, mediaId }` per file, or a
  cancel. A file whose content the library has isn't stored again: its media is
  used (Drupal: with the `filehash` module or Rokka). The dialog can't be
  skipped. The page's paste and drop and the media library mount it; nothing
  else can call it.
- **Once a media exists, the agent can place it:** `add_media_paragraph` and
  `replace_media_field` take a `mediaId` and a `mediaBundle`, as `search_media`
  returns them, with the paragraph types that can show the media
  (`targetBundles`).
- **An attached image is a copy.** `agent.images.attach(file)` keeps a JPEG that
  it encodes anew, at most 2576 px on its longer edge and 2.4 MB, on white where
  the file was transparent. The file itself is dropped. The copy is in memory
  and, once the message is sent, in the browser's database for 30 days. The
  attachment keeps the file's name, also when that ends in `.png`.
- **The model has no name for an image.** A message's images are sent as they
  are, before its text, without a label, a number or the file's name. It could
  only count them.
- **A tool can't reach the images:** the tool context has the editor and the
  adapter. A tool's component can (`useAgent()`).
- **Drupal** checks an upload by its name's extension and its size before it is
  sent (`png gif jpg jpeg webp`, 10 MB in the sandbox), and by its content on
  the server. It names a form's alt text field only "if pbGenerateUploadAltText
  can generate it".

## Measured

- The sandbox's largest image style is 1440 px wide, and its 29 seeded images
  are 1536 × 1024 (the largest 0.54 MB). The copy's 2576 px is more than the
  site shows.
- The media type takes `png gif jpg jpeg webp` up to 10 MB. A copy is a JPEG of
  2.4 MB at most, so it is never refused for its type or size once its name ends
  in `.jpg`.

Not measured: a label is a few tokens per image, and the tool would be one to
load (a line in the system prompt's list, and its definition only where it's
used).

## Sources

Anthropic's docs, "Vision" (read 2026-12-28):

- "When sending several images, introduce each one with a short text label
  (`Image 1:`, `Image 2:`, and so on) so you can refer to them by name in your
  prompt and in follow-up turns."
- "In a multi-turn conversation, add new images in later `user` turns the same
  way. Claude has access to every image from earlier turns".
- "Claude works best when images come before text."
- "Does Claude read image metadata? No, Claude does not parse or receive any
  metadata from images passed to it."
- Models from Claude 4.7 on look at 2,576 px on the long edge at most: the
  copy's size.

## Proposed

1. **Each image gets a label.** The editor numbers the images of a conversation
   as it sends them, the server records the number on the image, and the
   providers send "Image 3:" before it. Images recorded before this have none,
   and are sent as they were: nothing of a stored conversation is rewritten.
2. **A new tool, `upload_attached_images`** (to load, editing only, with a
   component): it takes the labels of one or several images and opens the
   editor's upload dialog with their files. The user fills in the media's fields
   and confirms, or cancels. The result has, per image, what `search_media`
   returns for a media: `mediaId`, `mediaBundle`, `targetBundles`.
3. **The agent places the media with the tools it has:** `add_media_paragraph`
   for a new paragraph, `replace_media_field` for an existing one's image.
4. **The system prompt's sentence changes** from "You can't" to how it's done,
   and keeps the drag onto the page as the way where the tool isn't offered (the
   section is the same for every user, so it can't know).
5. **The tool is offered** where the adapter has the four upload methods and the
   user may upload images (`getUploadMediaBundle`).

What the user does for "put this below the intro": attach, write, fill in the
alt text in the dialog, confirm. Three requests at least: the upload's call, the
call that places the media, and the reply.

## Open points

1. **Which file is uploaded.**
   - **A, the file as it was attached, while the editor has it** (the session
     the image was attached in), and the copy otherwise (after a reload, in a
     restored conversation). The dialog then says that a copy is uploaded.
     Recommended. The media library gets the user's file, as a drag onto the
     page gives it: full size, transparency, and a file that the library has
     already is found and not stored twice. What it costs: the images provider
     keeps the files (a dropped file stays on disk until it's read; a pasted one
     is in memory), and there are two paths to test.
   - **B, always the copy.** One path, the same after a reload, never refused
     for its type or size, and without a photo's place and time. But a
     transparent PNG arrives on white, a file larger than 2576 px smaller, and
     the library never recognises a file it has.
   - **C, only the file,** and a refusal after a reload ("attach it again"). No
     copy in the library, and no upload from a restored conversation.
2. **How the model names an image.** Recommended: the label, as the docs say.
   The other way is a picker in the panel that shows the conversation's images
   for the user to choose: no change to what the model reads, but a click more
   for the usual case of one image, and the model can't say which image goes
   where when there are two.
3. **One tool that uploads, or one that uploads and places.** Recommended: it
   only uploads. Placing is what the agent does with a media from the library
   already, in both ways (a new paragraph, an existing one's image), and a
   second tool for it would repeat `add_media_paragraph`'s parameters. It costs
   one request more.
4. **The alt text from the model** (the parked item). The model has seen the
   image and knows the page's language and what the image is for. Recommended:
   the tool takes a suggested alt text per image, and the dialog shows it in the
   alt text field for the user to change or confirm. Only where the form names
   that field, which Drupal does when it has a generator (the sandbox has one).
   A site without one gets nothing pre-filled until the module names the field
   regardless: a change in the submodule and to the adapter's contract, left for
   after this.
5. **The routing is told how many images the message has.** It gets the
   message's text and the selected types today. Recommended: yes, so that "put
   this on the page" loads the tool with the first request. To check with the
   routing's button, with a case that has an image.
6. **A check with the model,** by Jan: two new cases. One image and "put it
   below the intro"; two images and "the second one as the teaser's image". Each
   needs an image pasted by hand. The label, the tool's description and the
   system prompt's sentence are words the model reads.

## What it takes

- The images provider keeps the files and hands out a file by an image's number
  (open point 1).
- The number: from the editor with `start`, on the log's image block, in both
  providers, with specs. The summary's request tells the model to keep the
  labels of images it still needs.
- The tool with its component, which mounts `UploadDialog`; the dialog takes
  values to start with (open point 4).
- The system prompt's sentence, the tool's line in the list, the routing's
  request (open point 5).
- Specs: the provider's (the label), the loop's (the number is recorded), E2E
  with the mock (attach, the tool's call, the dialog, the media placed; a
  cancel; an image whose bytes are gone).
- Docs: the architecture's "Images", the tools' list, the `agent` skill.

## Not known

- Whether the one production project's editors attach images at all: the feature
  is from 2026-12-23 and not released.
- Whether that project's backend has an alt text generator, and so a named field
  (open point 4).
- How well the model picks the right label among several images: the check's
  second case.
- OpenAI: the label is built the same way and can't be tried (no key here).
