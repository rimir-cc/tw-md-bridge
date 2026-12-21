/*\
title: $:/plugins/rimir/md-bridge/action-md-paste.js
type: application/javascript
module-type: widget

<$action-md-paste/>: reads the clipboard's text, converts it from markdown to wikitext and inserts it at the
editor's cursor (replace-selection), then closes the dropdown named by the variable dropdown-state (the editor
toolbar button's popup). When the clipboard cannot be read (no permission, no secure context) it does nothing, so
the dropdown with its paste field stays open.

\*/
"use strict";

var Widget = require("$:/core/modules/widgets/widget.js").widget,
	convert = require("$:/plugins/rimir/md-bridge/convert.js");

var MdPasteWidget = function(parseTreeNode, options) {
	this.initialise(parseTreeNode, options);
};

MdPasteWidget.prototype = new Widget();

MdPasteWidget.prototype.render = function(parent, nextSibling) {
	this.computeAttributes();
	this.execute();
};

MdPasteWidget.prototype.refresh = function(changedTiddlers) {
	return this.refreshChildren(changedTiddlers);
};

MdPasteWidget.prototype.invokeAction = function(triggeringWidget, event) {
	var self = this,
		view = this.document && this.document.defaultView,
		clipboard = view && view.navigator && view.navigator.clipboard,
		state = this.getVariable("dropdown-state");
	if(!clipboard || !clipboard.readText) {
		return true;
	}
	clipboard.readText().then(function(text) {
		self.dispatchEvent({
			type: "tm-edit-text-operation",
			param: "replace-selection",
			paramObject: {text: convert.fromMarkdown(self.wiki, text || "")}
		});
		if(state) {
			self.wiki.deleteTiddler(state);
		}
	}, function() {
		// No access: the dropdown with its paste field stays open
	});
	return true;
};

exports["action-md-paste"] = MdPasteWidget;
