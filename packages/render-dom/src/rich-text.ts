/** Beat text as DOM: `[[links]]` and inline marks. Built node by node, never as HTML. */

import {hasHangul, type LineIndent} from '@sliders/scene-types';
import {parseLinkText} from './dialogue';
import {parseMarkup, type MarkupNode} from './markup';
import {injectHangulFonts} from './styles';

export function renderRichText(target: HTMLElement, text: string): void {
	target.replaceChildren();
	append(target, parseMarkup(parseLinkText(text)));

	if (hasHangul(text)) {
		injectHangulFonts(target.ownerDocument);
	}
}

function append(target: HTMLElement, nodes: MarkupNode[]): void {
	const doc = target.ownerDocument;

	for (const node of nodes) {
		if (node.kind === 'text') {
			target.appendChild(doc.createTextNode(node.value));
			continue;
		}

		if (node.kind !== 'link') {
			const el = doc.createElement(node.kind);

			append(el, node.children);
			target.appendChild(el);
			continue;
		}

		const a = doc.createElement('a');

		a.className = 'sliders-link';
		a.href = '#';
		a.dataset.slidersLink = node.name;

		if (node.target) {
			a.dataset.slidersTarget = node.target;
		}

		a.textContent = node.name;
		target.appendChild(a);
	}
}

/**
 * Words with `indent:`: every line a block of its own. A list item's number or bullet stands
 * at the first indent, its words, wrapped ones too, at the second. A mark (`*bold*`) ends with
 * its line.
 */
export function renderIndented(
	target: HTMLElement,
	text: string,
	indents: readonly LineIndent[]
): void {
	target.replaceChildren(
		...text.split('\n').map((line, i) => {
			const el = target.ownerDocument.createElement('div');
			const indent = indents[i];

			renderRichText(el, line || '\u200b');

			if (typeof indent === 'number') {
				el.style.paddingLeft = `${indent}em`;
			} else if (indent) {
				hang(el, indent);
			}

			return el;
		})
	);
}

function hang(el: HTMLElement, [mark, words]: [number, number]): void {
	const first = firstText(el);
	const end = first?.data.indexOf(' ') ?? -1;

	el.style.paddingLeft = `${words}em`;

	if (!first || end < 1 || mark >= words) {
		return;
	}

	el.style.textIndent = `${mark - words}em`;

	const box = el.ownerDocument.createElement('span');

	first.splitText(end + 1);
	box.style.cssText = `display:inline-block;text-indent:0;min-width:${words - mark}em`;
	first.replaceWith(box);
	box.appendChild(first);
}

function firstText(node: Node): Text | undefined {
	for (const child of Array.from(node.childNodes)) {
		const text = child.nodeType === 3 ? (child as Text) : firstText(child);

		if (text) {
			return text;
		}
	}

	return undefined;
}
