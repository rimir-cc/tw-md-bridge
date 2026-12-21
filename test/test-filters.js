/*\
title: $:/plugins/rimir/md-bridge/test/test-filters.js
type: application/javascript
tags: [[$:/tags/test-spec]]

Tests for the to-markdown and from-markdown filter operators.

\*/
"use strict";

describe("md-bridge filters", function() {
	it("to-markdown converts each input; the operand is the context tiddler", function() {
		var wiki = new $tw.Wiki();
		wiki.addTiddler({title: "T", caption: "Cap"});
		expect(wiki.filterTiddlers("[[! A]to-markdown[]]")).toEqual(["# A"]);
		expect(wiki.filterTiddlers("[[{{!!caption}}]to-markdown[T]]")).toEqual(["Cap"]);
		expect(wiki.filterTiddlers("[[! A]] [[!! B]] +[to-markdown[]]")).toEqual(["# A", "## B"]);
	});

	it("from-markdown converts each input", function() {
		expect($tw.wiki.filterTiddlers("[[# A]from-markdown[]]")).toEqual(["! A"]);
	});
});

describe("md-bridge copy button", function() {
	it("converts only when clicked, not when the toolbar renders", function() {
		var convert = require("$:/plugins/rimir/md-bridge/convert.js");
		$tw.wiki.addTiddler({title: "MDB button probe", text: "! A"});
		spyOn(convert, "toMarkdown").and.callThrough();
		try {
			$tw.wiki.renderTiddler("text/html", "$:/plugins/rimir/md-bridge/ui/copy-button",
				{variables: {currentTiddler: "MDB button probe", "tv-config-toolbar-icons": "yes"}});
			expect(convert.toMarkdown).not.toHaveBeenCalled();
		} finally {
			$tw.wiki.deleteTiddler("MDB button probe");
		}
	});
});
