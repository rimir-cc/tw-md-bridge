/*\
title: $:/plugins/rimir/md-bridge/test/test-convert.js
type: application/javascript
tags: [[$:/tags/test-spec]]

Tests for the md-bridge converter: markdown -> wikitext (fromMarkdown) and wikitext -> markdown (toMarkdown).

\*/
"use strict";

describe("md-bridge scaffold", function() {
	it("is loaded and exposes the converter", function() {
		expect($tw.wiki.getTiddler("$:/plugins/rimir/md-bridge")).toBeDefined();
		var convert = require("$:/plugins/rimir/md-bridge/convert.js");
		expect(typeof convert.fromMarkdown).toBe("function");
		expect(typeof convert.toMarkdown).toBe("function");
	});
});

describe("md-bridge fromMarkdown blocks", function() {
	var convert = require("$:/plugins/rimir/md-bridge/convert.js");
	function md(text) {
		return convert.fromMarkdown($tw.wiki, text);
	}

	it("converts headings (ATX and setext)", function() {
		expect(md("# A\n\ntext")).toBe("! A\n\ntext");
		expect(md("A\n===")).toBe("! A");
		expect(md("### C")).toBe("!!! C");
	});

	it("converts nested mixed lists with a marker run per level", function() {
		expect(md("- a\n  - b\n    1. c\n- d")).toBe("* a\n** b\n**# c\n* d");
		expect(md("1. a\n2. b")).toBe("# a\n# b");
	});

	it("turns task list items into bullets with a box character", function() {
		expect(md("- [ ] todo\n- [x] done")).toBe("* ☐ todo\n* ☑ done");
	});

	it("converts quotes, nested quotes as deeper levels", function() {
		expect(md("> q\n> > qq")).toBe("> q\n>> qq");
	});

	it("keeps code blocks untouched, markup inside included", function() {
		expect(md("```js\nvar a = '**x**' + {{y}};\n```")).toBe("```js\nvar a = '**x**' + {{y}};\n```");
	});

	it("turns a fence named after a diagram block type into a typed block; other languages stay code", function() {
		expect(md("```graphviz\ndigraph{a}\n```")).toBe("$$$text/vnd.graphviz\ndigraph{a}\n$$$");
		expect(md("```unknownlang\nx\n```")).toBe("```unknownlang\nx\n```");
	});

	it("keeps rules, converts tables, keeps raw HTML blocks", function() {
		expect(md("a\n\n---\n\nb")).toBe("a\n\n---\n\nb");
		expect(md("| h1 | h2 |\n|---|---|\n| a | b |")).toBe("|!h1 |!h2 |\n|a |b |");
		expect(md("<div>raw</div>")).toBe("<div>raw</div>");
	});

	it("keeps links and code in table cells intact; only a | in plain cell text is escaped", function() {
		var wikitext = md("| Hotel | Note |\n|---|---|\n| [Puri](https://x.org/a?b=1&c=2) | a \\| b `c\\|d` |");
		expect(wikitext).toBe("|!Hotel |!Note |\n|[[Puri|https://x.org/a?b=1&c=2]] |a &#124; b `c|d` |");
		// It renders as a two-column row with a real link
		var html = $tw.wiki.renderText("text/html", "text/vnd.tiddlywiki", wikitext);
		expect(html).toContain("<a class=\"tc-tiddlylink-external\" href=\"https://x.org/a?b=1&amp;c=2\"");
		expect((html.match(/<td\b/g) || []).length).toBe(2);
	});
});

describe("md-bridge fromMarkdown inline", function() {
	var convert = require("$:/plugins/rimir/md-bridge/convert.js");
	function md(text) {
		return convert.fromMarkdown($tw.wiki, text);
	}
	function plain(wikitext) {
		return $tw.wiki.renderText("text/plain", "text/vnd.tiddlywiki", wikitext).trim();
	}

	it("converts emphasis, code and strikethrough", function() {
		expect(md("**b** __b2__ *i* _i2_ `c` ~~s~~")).toBe("''b'' ''b2'' //i// //i2// `c` ~~s~~");
	});

	it("converts links and autolinks", function() {
		expect(md("[text](https://x.org)")).toBe("[[text|https://x.org]]");
		expect(md("[t](#My%20Title)")).toBe("[[t|My Title]]");
		expect(md("<https://x.org>")).toBe("https://x.org");
	});

	it("converts images", function() {
		expect(md("![alt](https://x.org/a.png)")).toBe("[img[alt|https://x.org/a.png]]");
	});

	it("keeps inline HTML", function() {
		expect(md("a <b>raw</b> c")).toBe("a <b>raw</b> c");
	});

	it("escapes text that would be wikitext markup by accident", function() {
		var source = "see https://x.org//path and ''quotes'' and {{curly}} and [[brackets]]",
			out = md(source);
		expect(plain(out)).toBe(source);
		expect(md("CamelCase word")).toBe("~CamelCase word");
	});

	it("converts inline markup inside list items", function() {
		expect(md("- **a** b")).toBe("* ''a'' b");
	});
});

describe("md-bridge toMarkdown", function() {
	var convert = require("$:/plugins/rimir/md-bridge/convert.js");
	function wt(text) {
		return convert.toMarkdown($tw.wiki, text, {title: "T"});
	}

	it("converts headings and paragraphs", function() {
		expect(wt("! A\n\ntext")).toBe("# A\n\ntext");
		expect(wt("!!! C")).toBe("### C");
	});

	it("converts nested mixed lists with indentation per level", function() {
		expect(wt("* a\n** b\n**# c\n* d")).toBe("- a\n  - b\n    1. c\n- d");
		expect(wt("# a\n# b")).toBe("1. a\n1. b");
	});

	it("converts quotes and quote blocks", function() {
		expect(wt("> q\n>> qq")).toBe("> q\n> > qq");
		expect(wt("<<<\nquoted\n<<<")).toBe("> quoted");
	});

	it("keeps code blocks untouched", function() {
		expect(wt("```js\n''not bold''\n```")).toBe("```js\n''not bold''\n```");
	});

	it("converts inline formatting", function() {
		expect(wt("''b'' //i// `c` ~~s~~ __u__ ^^p^^ ,,d,,")).toBe("**b** *i* `c` ~~s~~ <u>u</u> <sup>p</sup> <sub>d</sub>");
	});

	it("turns internal links into their text and external links into markdown links", function() {
		expect(wt("[[Some Title]] and [[text|Other]]")).toBe("Some Title and text");
		expect(wt("[[x|https://x.org]] [ext[https://y.org]]")).toBe("[x](https://x.org) https://y.org");
	});

	it("converts tables, rules and definition lists", function() {
		expect(wt("|!h1 |!h2 |\n|a |b |")).toBe("| h1 | h2 |\n| --- | --- |\n| a | b |");
		expect(wt("---")).toBe("---");
		expect(wt(";term\n:def")).toBe("**term**\n\ndef");
	});

	it("round-trips through fromMarkdown", function() {
		var source = "! A\n\n* a\n** b\n\npara ''b''";
		expect(convert.fromMarkdown($tw.wiki, wt(source))).toBe(source);
	});
});

describe("md-bridge toMarkdown context", function() {
	var convert = require("$:/plugins/rimir/md-bridge/convert.js");
	function makeWiki(tiddlers) {
		var wiki = new $tw.Wiki();
		wiki.addTiddler({title: "BT graphviz", tags: "$:/tags/rimir/outline/BlockType", name: "graphviz",
			behaviour: "typed", "content-type": "text/vnd.graphviz"});
		(tiddlers || []).forEach(function(t) { wiki.addTiddler(t); });
		return wiki;
	}
	function wt(wiki, text) {
		return convert.toMarkdown(wiki, text, {title: "T"});
	}

	it("inlines transcluded wikitext, block and inline", function() {
		expect(wt(makeWiki([{title: "B", text: "* inner"}]), "x\n\n{{B}}")).toBe("x\n\n- inner");
		expect(wt(makeWiki([{title: "B", text: "''i''"}]), "a {{B}} c")).toBe("a **i** c");
	});

	it("puts diagrams out as fenced code of their source", function() {
		var wiki = makeWiki([{title: "G", type: "text/vnd.graphviz", text: "digraph{a}"}]);
		expect(wt(wiki, "{{G}}")).toBe("```graphviz\ndigraph{a}\n```");
		expect(wt(wiki, "$$$text/vnd.graphviz\ndigraph{a}\n$$$")).toBe("```graphviz\ndigraph{a}\n```");
	});

	it("keeps a diagram transcluded in a bullet or a paragraph, as a fence under it", function() {
		var wiki = makeWiki([{title: "G", type: "text/vnd.graphviz", text: "digraph{a}"}]);
		expect(wt(wiki, "* Build {{G}}\n* b")).toBe("- Build\n  ```graphviz\n  digraph{a}\n  ```\n- b");
		expect(wt(wiki, "see {{G}} here")).toBe("see\n\n```graphviz\ndigraph{a}\n```\n\nhere");
	});

	it("stops at a transclusion cycle and drops a missing target", function() {
		var wiki = makeWiki([{title: "A", text: "{{C}}"}, {title: "C", text: "{{A}}"}]),
			out = wt(wiki, "{{A}}");
		expect(out === "A" || out === "C").toBe(true);
		expect(wt(makeWiki(), "x\n\n{{Nope}}")).toBe("x");
	});

	it("resolves field transclusions against the context tiddler", function() {
		expect(wt(makeWiki([{title: "T", caption: "Cap"}]), "{{!!caption}}")).toBe("Cap");
	});

	it("drops macro calls and template widgets, keeps the content of wrappers", function() {
		var wiki = makeWiki();
		expect(wt(wiki, "a <<now>> b")).toBe("a b");
		expect(wt(wiki, "<$list filter='[[x]]'>item</$list>")).toBe("");
		expect(wt(wiki, "<$set name=v value=1>kept</$set>")).toBe("kept");
		expect(wt(wiki, "<$link to=X>label</$link>")).toBe("label");
		expect(wt(wiki, "<div>in div</div>")).toBe("in div");
	});

	it("returns the input unchanged when the conversion fails", function() {
		var wiki = makeWiki();
		wiki.parseText = function() { throw new Error("boom"); };
		expect(convert.toMarkdown(wiki, "''x''")).toBe("''x''");
	});
});

describe("md-bridge final review fixes", function() {
	var convert = require("$:/plugins/rimir/md-bridge/convert.js");
	function md(text) {
		return convert.fromMarkdown($tw.wiki, text);
	}
	function makeWiki(tiddlers) {
		var wiki = new $tw.Wiki();
		(tiddlers || []).forEach(function(t) { wiki.addTiddler(t); });
		return wiki;
	}

	it("a soft-wrapped list item, heading or cell stays on one line", function() {
		expect(md("- item one that wraps\n  onto a second line\n- item two")).toBe("* item one that wraps onto a second line\n* item two");
		expect(md("> quoted line\n> continues")).toBe("> quoted line continues");
	});

	it("an external link caption is plain text; a caption with markup becomes an HTML link", function() {
		expect(md("[GitHub](https://github.com)")).toBe("[[GitHub|https://github.com]]");
		expect(md("[a -- b](https://x.org)")).toBe("[[a -- b|https://x.org]]");
		expect(md("[**docs**](https://x.org)")).toBe("<a href=\"https://x.org\">''docs''</a>");
	});

	it("a field transclusion inside a transcluded tiddler reads that tiddler; a self-referencing field stops", function() {
		var wiki = makeWiki([{title: "H", caption: "HCAP", text: "{{T}}"}, {title: "T", caption: "TCAP", text: "name {{!!caption}}"}]);
		expect(convert.toMarkdown(wiki, "{{T}}", {title: "H"})).toBe("name TCAP");
		var loop = makeWiki([{title: "L", f: "y {{!!f}}", text: "{{!!f}}"}]),
			out = convert.toMarkdown(loop, "{{!!f}}", {title: "L"});
		expect(out).not.toBe("{{!!f}}");
		expect(out.indexOf("y")).toBe(0);
	});

	it("a transcluded image or other binary tiddler is left out", function() {
		var wiki = makeWiki([{title: "P.png", type: "image/png", text: "iVBORw0KGgo="}, {title: "U", type: "image/jpeg", _canonical_uri: "x.jpg"}]);
		expect(convert.toMarkdown(wiki, "a\n\n{{P.png}}\n\n{{U}}\n\nb", {title: "T"})).toBe("a\n\nb");
	});

	it("a transcluded markdown tiddler goes out as its markdown", function() {
		var wiki = makeWiki([{title: "M", type: "text/x-markdown", text: "## Sub\n\n- **x**"}]);
		expect(convert.toMarkdown(wiki, "intro\n\n{{M}}", {title: "T"})).toBe("intro\n\n## Sub\n\n- **x**");
	});
});
