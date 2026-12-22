/*\
title: $:/plugins/rimir/md-bridge/convert.js
type: application/javascript
module-type: library

Converter between wikitext and markdown.

toMarkdown(wiki, text, options) -> markdown. options.title: the tiddler the text belongs to (context for
  transclusions and {{!!field}}). Never returns less than the input: on an error the input comes back unchanged.
fromMarkdown(wiki, text) -> wikitext.

Diagram fences: a fence whose language is the name of a typed block type (tiddlers tagged
$:/tags/rimir/outline/BlockType with behaviour typed, shipped by rimir/graphviz, rimir/mermaid) maps to a
$$$<content-type> block and back. These tiddlers are plain data; outline itself is not needed.

\*/
"use strict";

var BLOCK_TYPE_FILTER = "[all[shadows+tiddlers]tag[$:/tags/rimir/outline/BlockType]behaviour[typed]]";

var engine = null;

// markdown-it of the tiddlywiki/markdown plugin, with fixed options (independent of its rendering settings)
function markdownIt() {
	if(!engine) {
		var MarkdownIt = require("$:/plugins/tiddlywiki/markdown/markdown-it.js");
		engine = new MarkdownIt({html: true});
	}
	return engine;
}

// {name: contentType} and {contentType: name} of the typed block types
exports.diagramTypes = function(wiki) {
	var byName = {}, byContentType = {};
	$tw.utils.each(wiki.filterTiddlers(BLOCK_TYPE_FILTER), function(title) {
		var tiddler = wiki.getTiddler(title),
			name = tiddler && (tiddler.fields.name || "").trim(),
			contentType = tiddler && (tiddler.fields["content-type"] || "").trim();
		if(name && contentType) {
			byName[name] = contentType;
			byContentType[contentType] = name;
		}
	});
	return {byName: byName, byContentType: byContentType};
};

/* ---------- markdown -> wikitext ---------- */

// Index of the token closing the one at `i` (same nesting level, nesting -1)
function closingIndex(tokens, i) {
	var depth = 0;
	for(var j = i; j < tokens.length; j++) {
		depth += tokens[j].nesting;
		if(depth === 0) {
			return j;
		}
	}
	return tokens.length - 1;
}

function stripFinalNewline(text) {
	return text.replace(/\n$/, "");
}

/*
Walk block tokens from..to (exclusive) and return a list of wikitext blocks. ctx: {inline(token) -> text,
diagrams, listPrefix, quoteDepth}
*/
function walkBlocks(tokens, from, to, ctx) {
	var blocks = [];
	for(var i = from; i < to; i++) {
		var token = tokens[i],
			end = token.nesting === 1 ? closingIndex(tokens, i) : i;
		switch(token.type) {
			case "heading_open":
				blocks.push(new Array(parseInt(token.tag.substring(1), 10) + 1).join("!") + " " + ctx.inline(tokens[i + 1], true));
				break;
			case "paragraph_open":
				blocks.push(ctx.inline(tokens[i + 1], ctx.oneLine));
				break;
			case "bullet_list_open":
			case "ordered_list_open":
				blocks = blocks.concat(walkList(tokens, i, end, ctx));
				break;
			case "blockquote_open":
				blocks = blocks.concat(walkQuote(tokens, i, end, ctx));
				break;
			case "fence":
			case "code_block":
				blocks.push(codeBlock(token, ctx));
				break;
			case "hr":
				blocks.push("---");
				break;
			case "table_open":
				blocks.push(walkTable(tokens, i, end, ctx));
				break;
			case "html_block":
				blocks.push(stripFinalNewline(token.content));
				break;
		}
		i = end;
	}
	return blocks;
}

function codeBlock(token, ctx) {
	var language = (token.info || "").trim().split(/\s+/)[0],
		body = stripFinalNewline(token.content),
		contentType = language && ctx.diagrams.byName[language];
	if(contentType) {
		return "$$$" + contentType + "\n" + body + "\n$$$";
	}
	return "```" + language + "\n" + body + "\n```";
}

/*
A list from `open` to `close`: one line per item, the marker run of the enclosing lists plus its own (* bullet,
# ordered). An item's first paragraph is its line; nested lists follow as deeper lines; other blocks inside an item
(code, more paragraphs) end the list there and follow as blocks of their own.
*/
function walkList(tokens, open, close, ctx) {
	var marker = ctx.listPrefix + (tokens[open].type === "ordered_list_open" ? "#" : "*"),
		result = [],
		lines = [];
	function flush() {
		if(lines.length) {
			result.push(lines.join("\n"));
			lines = [];
		}
	}
	for(var i = open + 1; i < close; i++) {
		if(tokens[i].type !== "list_item_open") {
			continue;
		}
		var itemEnd = closingIndex(tokens, i),
			first = true;
		for(var j = i + 1; j < itemEnd; j++) {
			var t = tokens[j],
				tEnd = t.nesting === 1 ? closingIndex(tokens, j) : j;
			if(first && t.type === "paragraph_open") {
				lines.push(marker + " " + taskBox(ctx.inline(tokens[j + 1], true)));
				first = false;
			} else if(t.type === "bullet_list_open" || t.type === "ordered_list_open") {
				if(first) {
					lines.push(marker);
					first = false;
				}
				var nested = walkList(tokens, j, tEnd, $tw.utils.extend({}, ctx, {listPrefix: marker}));
				lines.push(nested[0]);
				if(nested.length > 1) {
					flush();
					result = result.concat(nested.slice(1));
				}
			} else {
				if(first) {
					lines.push(marker);
					first = false;
				}
				flush();
				result = result.concat(walkBlocks(tokens, j, tEnd + 1, $tw.utils.extend({}, ctx, {listPrefix: ""})));
			}
			j = tEnd;
		}
		i = itemEnd;
	}
	flush();
	return result;
}

// A task list item's [ ] / [x] as a box character
function taskBox(text) {
	return text.replace(/^\[ \]\s+/, "☐ ").replace(/^\[[xX]\]\s+/, "☑ ");
}

// A quote: each line of its blocks prefixed with > (nested quotes: >>)
function walkQuote(tokens, open, close, ctx) {
	var depth = ctx.quoteDepth + 1,
		prefix = new Array(depth + 1).join(">"),
		result = [];
	for(var i = open + 1; i < close; i++) {
		var t = tokens[i],
			tEnd = t.nesting === 1 ? closingIndex(tokens, i) : i;
		if(t.type === "blockquote_open") {
			result = result.concat(walkQuote(tokens, i, tEnd, $tw.utils.extend({}, ctx, {quoteDepth: depth})));
		} else {
			walkBlocks(tokens, i, tEnd + 1, $tw.utils.extend({}, ctx, {quoteDepth: depth, oneLine: true})).forEach(function(block) {
				result.push(block.split("\n").map(function(line) {
					return prefix + " " + line;
				}).join("\n"));
			});
		}
		i = tEnd;
	}
	return [result.join("\n")];
}

// A table: header cells as |!cell |, body cells as |cell |
function walkTable(tokens, open, close, ctx) {
	var rows = [], row = null;
	for(var i = open + 1; i < close; i++) {
		var t = tokens[i];
		if(t.type === "tr_open") {
			row = [];
		} else if(t.type === "tr_close") {
			rows.push("|" + row.join("|") + "|");
		} else if(t.type === "th_open" || t.type === "td_open") {
			row.push((t.type === "th_open" ? "!" : "") + ctx.inline(tokens[i + 1], true, true) + " ");
			i = closingIndex(tokens, i);
		}
	}
	return rows.join("\n");
}

/*
Plain text as wikitext that renders as that text: markup sequences get one character as an entity, a block marker
at the start of a line too, CamelCase words a ~. URLs are left alone (an entity would break the link).
*/
var URL_RE = /(?:file|http|https|mailto|ftp|irc|news|data|skype):[^\s<>{}\[\]`|"\\^]+(?:\/|\b)/g,
	MARKUP_RE = /''|\/\/|__|\^\^|,,|~~|\{\{|\}\}|\[\[|\]\]|<<|>>|@@|--|`|\$\$|&(?=[a-zA-Z#][a-zA-Z0-9]*;)/g,
	ENTITY = {"'": "&#39;", "/": "&#47;", "_": "&#95;", "^": "&#94;", ",": "&#44;", "~": "&#126;", "{": "&#123;",
		"}": "&#125;", "[": "&#91;", "]": "&#93;", "<": "&lt;", ">": "&gt;", "@": "&#64;", "-": "&#45;", "`": "&#96;",
		"$": "&#36;", "&": "&amp;"};

function escapePart(text) {
	var wikiLink = new RegExp("(^|[^\\w~])(" + $tw.config.textPrimitives.wikiLink + ")", "mg");
	return text.replace(MARKUP_RE, function(seq) {
		return ENTITY[seq.charAt(0)] + seq.substring(1);
	}).replace(/(^|\n)([!*#>;:|])/g, function(all, start, ch) {
		return start + "&#" + ch.charCodeAt(0) + ";";
	}).replace(wikiLink, "$1~$2");
}

function escapeText(text) {
	var out = "", last = 0, m;
	URL_RE.lastIndex = 0;
	while((m = URL_RE.exec(text))) {
		out += escapePart(text.substring(last, m.index)) + m[0];
		last = m.index + m[0].length;
	}
	return out + escapePart(text.substring(last));
}

var INLINE_MARKS = {strong_open: "''", strong_close: "''", em_open: "//", em_close: "//", s_open: "~~", s_close: "~~"};

// Text of inline tokens from..to (exclusive), without markup (link captions, image alt)
function plainText(tokens, from, to) {
	var text = "";
	for(var i = from; i < to; i++) {
		if(tokens[i].type === "text" || tokens[i].type === "code_inline" || tokens[i].type === "text_special") {
			text += tokens[i].content;
		}
	}
	return text;
}

// Inline tokens as wikitext; oneLine: soft line breaks as spaces (a list item, heading, cell or quote line ends at a
// line break in wikitext); cell: in a table cell, where a | in plain text would end the cell (a | inside a link, code or
// HTML does not: those parse before the cell's end is looked for)
function walkInline(tokens, oneLine, cell) {
	var out = "";
	for(var i = 0; i < tokens.length; i++) {
		var t = tokens[i];
		if(INLINE_MARKS[t.type]) {
			out += INLINE_MARKS[t.type];
		} else if(t.type === "text" || t.type === "text_special") {
			out += cell ? escapeText(t.content).replace(/\|/g, "&#124;") : escapeText(t.content);
		} else if(t.type === "softbreak") {
			out += oneLine ? " " : "\n";
		} else if(t.type === "hardbreak") {
			out += "<br>";
		} else if(t.type === "code_inline") {
			out += t.content.indexOf("`") === -1 ? "`" + t.content + "`" : "``" + t.content + "``";
		} else if(t.type === "html_inline") {
			out += t.content;
		} else if(t.type === "image") {
			out += "[img[" + (t.content || plainText(t.children || [], 0, (t.children || []).length)) + "|" + t.attrGet("src") + "]]";
		} else if(t.type === "link_open") {
			var close = i;
			while(close < tokens.length && tokens[close].type !== "link_close") {
				close++;
			}
			var href = t.attrGet("href") || "",
				inner = tokens.slice(i + 1, close),
				caption = plainText(inner, 0, inner.length);
			if(t.markup === "autolink" || t.markup === "linkify") {
				out += href.replace(/^mailto:/, "");
			} else if(hasMarkup(inner) || /\||\]\]/.test(caption)) {
				// A [[caption|target]] caption is not parsed: a caption with markup becomes an HTML link
				out += href.charAt(0) === "#" ?
					"<$link to=\"" + safeDecode(href.substring(1)).replace(/"/g, "&quot;") + "\">" + walkInline(inner, oneLine, cell) + "</$link>" :
					"<a href=\"" + href.replace(/"/g, "&quot;") + "\">" + walkInline(inner, oneLine, cell) + "</a>";
			} else {
				out += "[[" + caption + "|" + (href.charAt(0) === "#" ? safeDecode(href.substring(1)) : href) + "]]";
			}
			i = close;
		}
	}
	return out;
}

// True when inline tokens hold more than plain text (emphasis, code, HTML, images)
function hasMarkup(tokens) {
	return tokens.some(function(t) {
		return t.type !== "text" && t.type !== "softbreak";
	});
}

function safeDecode(text) {
	try {
		return decodeURIComponent(text);
	} catch(e) {
		return text;
	}
}

// Inline content of an inline token as wikitext
function inlineText(token, oneLine, cell) {
	return token && token.type === "inline" ? walkInline(token.children || [], oneLine, cell) : "";
}

exports.fromMarkdown = function(wiki, text) {
	var tokens = markdownIt().parse(text || "", {}),
		ctx = {inline: inlineText, diagrams: exports.diagramTypes(wiki), listPrefix: "", quoteDepth: 0};
	return walkBlocks(tokens, 0, tokens.length, ctx).join("\n\n");
};

/* ---------- wikitext -> markdown ---------- */

var BLOCK_TAGS = {h1: 1, h2: 1, h3: 1, h4: 1, h5: 1, h6: 1, p: 1, ul: 1, ol: 1, dl: 1, blockquote: 1, table: 1, hr: 1,
		div: 1, pre: 1},
	INLINE_WRAP = {strong: ["**", "**"], b: ["**", "**"], em: ["*", "*"], i: ["*", "*"], s: ["~~", "~~"],
		strike: ["~~", "~~"], del: ["~~", "~~"], u: ["<u>", "</u>"], sup: ["<sup>", "</sup>"], sub: ["<sub>", "</sub>"],
		mark: ["<mark>", "</mark>"]};

// Widgets that only wrap content: their children count. Other widgets (list, button, actions, macro calls, ...)
// produce nothing: their children are a template or an action
var MARKDOWN_TYPES = {"text/x-markdown": 1, "text/markdown": 1, "text/x-frontmattered-markdown": 1},
	TRANSPARENT = {set: 1, let: 1, vars: 1, tiddler: 1, reveal: 1, link: 1, keyboard: 1, qualify: 1, importvariables: 1},
	MAX_DEPTH = 10;

/*
The parse tree as content: wrappers replaced by their children, transclusions by the transcluded content (wikitext
parsed in the same mode, block or inline; other types as a typed block, see mdTyped), macro calls and other widgets
dropped. `seen`: the titles being transcluded on this path; a cycle or a path deeper than MAX_DEPTH puts the
title as text.
*/
function expand(nodes, ctx, seen) {
	var out = [];
	$tw.utils.each(nodes || [], function(node) {
		if(node.type === "text" || node.type === "entity" || node.type === "codeblock" || node.type === "void" ||
			node.type === "image" || node.type === "md-raw") {
			out.push(node);
		} else if(node.type === "element") {
			out.push($tw.utils.extend({}, node, {children: expand(node.children, ctx, seen)}));
		} else if(node.type === "transclude") {
			out = out.concat(expandTransclusion(node, ctx, seen));
		} else if(node.type === "tiddler" && attr(node, "tiddler")) {
			// {{Title}} and <$tiddler>: its content in the context of that tiddler ({{!!field}} reads it)
			out = out.concat(expand(node.children, $tw.utils.extend({}, ctx, {title: attr(node, "tiddler")}), seen));
		} else if(TRANSPARENT[node.type]) {
			out = out.concat(expand(node.children, ctx, seen));
		}
	});
	return out;
}

function expandTransclusion(node, ctx, seen) {
	if(attr(node, "$variable") || attr(node, "$index")) {
		return [];
	}
	var title = attr(node, "$tiddler") || attr(node, "tiddler") || ctx.title,
		field = attr(node, "$field") || attr(node, "field") || "text",
		tiddler = ctx.wiki.getTiddler(title),
		block = !!node.isBlock;
	if(!tiddler) {
		return [];
	}
	var key = field === "text" ? title : title + "!!" + field;
	if(seen.indexOf(key) !== -1 || seen.length >= MAX_DEPTH) {
		return [{type: "text", text: field === "text" ? title : ""}];
	}
	var inner = $tw.utils.extend({}, ctx, {title: title});
	if(field !== "text") {
		var value = tiddler.getFieldString(field);
		return value ? expand(ctx.wiki.parseText("text/vnd.tiddlywiki", value, {parseAsInline: !block}).tree, inner,
			seen.concat([key])) : [];
	}
	var type = tiddler.fields.type || "",
		info = $tw.config.contentTypeInfo[type];
	// Images and other binary content: nothing a text reader could use
	if(tiddler.fields._canonical_uri || /^image\//.test(type) || (info && info.encoding === "base64")) {
		return [];
	}
	if(MARKDOWN_TYPES[type]) {
		return [{type: "md-raw", text: tiddler.fields.text || "", isBlock: block}];
	}
	if(type !== "" && type !== "text/vnd.tiddlywiki") {
		return [{type: "void", parseType: type, text: tiddler.fields.text || "", isBlock: true}];
	}
	return expand(ctx.wiki.parseText("text/vnd.tiddlywiki", tiddler.fields.text || "", {parseAsInline: !block}).tree,
		inner, seen.concat([key]));
}

function attr(node, name) {
	var a = node.attributes && node.attributes[name];
	return a && a.type === "string" ? a.value : null;
}

function isBlockNode(node) {
	return node.type === "codeblock" || node.type === "void" || (node.type === "element" && BLOCK_TAGS[node.tag]) ||
		!!node.isBlock;
}

// Block nodes as a list of markdown blocks; runs of inline nodes form a paragraph
function mdBlocks(nodes, ctx) {
	var blocks = [], run = [];
	function flush() {
		var text = mdInline(run, ctx).trim();
		if(text) {
			blocks.push(text);
		}
		run = [];
	}
	$tw.utils.each(nodes || [], function(node) {
		if(!isBlockNode(node)) {
			run.push(node);
			return;
		}
		flush();
		blocks = blocks.concat(mdBlock(node, ctx));
	});
	flush();
	return blocks;
}

function mdBlock(node, ctx) {
	if(node.type === "md-raw") {
		var raw = node.text.trim();
		return raw ? [raw] : [];
	}
	if(node.type === "codeblock") {
		return ["```" + (attr(node, "language") || "") + "\n" + (attr(node, "code") || "") + "\n```"];
	}
	if(node.type === "void") {
		return mdTyped(node.parseType || "", node.text || "", ctx);
	}
	var tag = node.tag;
	if(/^h[1-6]$/.test(tag)) {
		return [new Array(parseInt(tag.charAt(1), 10) + 1).join("#") + " " + mdInline(node.children, ctx).trim()];
	}
	switch(tag) {
		case "p":
			// (a transcluded diagram inside splits the paragraph)
			return mdBlocks(node.children, ctx);
		case "ul":
		case "ol":
			return [mdList(node, "", ctx).join("\n")];
		case "blockquote":
			return [mdBlocks(node.children, ctx).join("\n").split("\n").map(function(line) {
				return line ? "> " + line : ">";
			}).join("\n")];
		case "table":
			return [mdTable(node, ctx)];
		case "hr":
			return ["---"];
		case "dl":
			var parts = [];
			$tw.utils.each(node.children, function(child) {
				var inner = mdInline(child.children, ctx).trim();
				if(inner) {
					parts.push(child.tag === "dt" ? "**" + inner + "**" : inner);
				}
			});
			return parts;
		default:
			// div, pre and other containers: their content
			return mdBlocks(node.children, ctx);
	}
}

// A typed block ($$$type): a diagram or other non-wikitext content as a fence, wikitext converted
function mdTyped(type, text, ctx) {
	if(type === "" || type === "text/vnd.tiddlywiki") {
		return mdBlocks(expand(ctx.wiki.parseText("text/vnd.tiddlywiki", text).tree, ctx, []), ctx);
	}
	var name = ctx.diagrams.byContentType[type] || type.split("/").pop();
	return ["```" + name + "\n" + text.replace(/\n$/, "") + "\n```"];
}

// Lines of a list; nested lists indented by the width of the parent's marker
function mdList(node, indent, ctx) {
	var lines = [],
		marker = node.tag === "ol" ? "1. " : "- ";
	$tw.utils.each(node.children, function(li) {
		if(li.type !== "element" || li.tag !== "li") {
			return;
		}
		var own = [], nested = [], blocks = [],
			inner = indent + new Array(marker.length + 1).join(" ");
		$tw.utils.each(li.children, function(child) {
			if(child.type === "element" && (child.tag === "ul" || child.tag === "ol")) {
				nested = nested.concat(mdList(child, inner, ctx));
			} else if(child.type === "void" || child.type === "codeblock") {
				// A diagram or code in the item: a fence under the item's line
				mdBlock(child, ctx).forEach(function(block) {
					blocks = blocks.concat(block.split("\n").map(function(line) { return inner + line; }));
				});
			} else {
				own.push(child);
			}
		});
		lines.push((indent + marker + mdInline(own, ctx).trim().replace(/\n/g, " ")).replace(/\s+$/, ""));
		lines = lines.concat(blocks, nested);
	});
	return lines;
}

// A pipe table; the first row is the header
function mdTable(node, ctx) {
	var rows = [];
	(function collect(nodes) {
		$tw.utils.each(nodes, function(n) {
			if(n.type === "element" && n.tag === "tr") {
				var cells = [];
				$tw.utils.each(n.children, function(cell) {
					if(cell.type === "element" && (cell.tag === "td" || cell.tag === "th")) {
						cells.push(mdInline(cell.children, ctx).trim().replace(/\n/g, " ").replace(/\|/g, "\\|"));
					}
				});
				rows.push(cells);
			} else if(n.children) {
				collect(n.children);
			}
		});
	})(node.children);
	if(!rows.length) {
		return "";
	}
	var width = Math.max.apply(null, rows.map(function(r) { return r.length; })),
		line = function(cells) {
			var full = cells.slice();
			while(full.length < width) {
				full.push("");
			}
			return "| " + full.join(" | ") + " |";
		},
		separator = [];
	for(var i = 0; i < width; i++) {
		separator.push("---");
	}
	var out = [line(rows[0]), line(separator)];
	rows.slice(1).forEach(function(r) {
		out.push(line(r));
	});
	return out.join("\n");
}

// Inline nodes as markdown text
function mdInline(nodes, ctx) {
	var out = "";
	$tw.utils.each(nodes || [], function(node) {
		var piece = mdInlineNode(node, ctx);
		// A dropped node between two spaces leaves one space
		if(/ $/.test(out) && /^ /.test(piece)) {
			piece = piece.substring(1);
		}
		out += piece;
	});
	return out;
}

function mdInlineNode(node, ctx) {
	switch(node.type) {
		case "text":
			return node.text;
		case "entity":
			return $tw.utils.entityDecode(node.entity);
		case "link":
			return mdInline(node.children, ctx);
		case "codeblock":
			return "`" + (attr(node, "code") || "") + "`";
		case "element":
			if(INLINE_WRAP[node.tag]) {
				var inner = mdInline(node.children, ctx);
				return inner ? INLINE_WRAP[node.tag][0] + inner + INLINE_WRAP[node.tag][1] : "";
			}
			if(node.tag === "code") {
				var code = mdInline(node.children, ctx);
				return code.indexOf("`") === -1 ? "`" + code + "`" : "`` " + code + " ``";
			}
			if(node.tag === "a") {
				var href = attr(node, "href") || "",
					caption = mdInline(node.children, ctx);
				return !href || caption === href ? caption || href : "[" + caption + "](" + href + ")";
			}
			if(node.tag === "br") {
				return "<br>";
			}
			if(node.tag === "img") {
				return attr(node, "alt") || attr(node, "title") || "";
			}
			return mdInline(node.children, ctx);
		case "image":
			return attr(node, "alt") || attr(node, "tooltip") || "";
		case "md-raw":
			return node.text.trim().replace(/\s*\n\s*/g, " ");
		default:
			return mdInline(node.children, ctx);
	}
}

exports.toMarkdown = function(wiki, text, options) {
	options = options || {};
	try {
		var ctx = {wiki: wiki, title: options.title || "", diagrams: exports.diagramTypes(wiki)};
		var tree = expand(wiki.parseText("text/vnd.tiddlywiki", text || "").tree, ctx, ctx.title ? [ctx.title] : []);
		return mdBlocks(tree, ctx).join("\n\n");
	} catch(e) {
		return text;
	}
};
