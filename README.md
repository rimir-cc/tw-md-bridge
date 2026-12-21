# md-bridge

Markdown in and out of a wikitext TiddlyWiki. Your notes stay wikitext; markdown is converted at the edges — when you copy content out (to an LLM chat, to a colleague) and when you paste markdown in.

## Features

- **Copy as markdown** — a tiddler toolbar button copies the whole tiddler as markdown. Transcluded content is inlined, diagrams go out as fenced code blocks of their source, macro and widget calls are left out.
- **Paste markdown** — an editor toolbar button converts the clipboard's markdown to wikitext and inserts it at the cursor. Where the browser does not allow reading the clipboard, its dropdown offers a field to paste into.
- **Filter operators** — `to-markdown` and `from-markdown`.
- **Outline** — with rimir/outline, Ctrl-C copies a selection with markdown as its plain text, and Ctrl-Shift-V pastes markdown after the selection.

## Prerequisites

The `tiddlywiki/markdown` plugin must be installed (its markdown parser is used). Its rendering settings do not matter.

## License

MIT, see [LICENSE.md](LICENSE.md).
