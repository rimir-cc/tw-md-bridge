/*\
title: $:/plugins/rimir/md-bridge/filters.js
type: application/javascript
module-type: filteroperator

[<text>to-markdown<title>]  wikitext -> markdown, one output per input; the operand (optional) is the tiddler the
                            text belongs to (context for transclusions and {{!!field}})
[<text>from-markdown[]]     markdown -> wikitext, one output per input

\*/
"use strict";

var convert = require("$:/plugins/rimir/md-bridge/convert.js");

exports["to-markdown"] = function(source, operator, options) {
	var results = [];
	source(function(tiddler, text) {
		results.push(convert.toMarkdown(options.wiki, text, {title: operator.operand || ""}));
	});
	return results;
};

exports["from-markdown"] = function(source, operator, options) {
	var results = [];
	source(function(tiddler, text) {
		results.push(convert.fromMarkdown(options.wiki, text));
	});
	return results;
};
