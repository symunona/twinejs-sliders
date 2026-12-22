/** Beat text as DOM: `[[links]]` and inline marks. Built node by node, never as HTML. */

import {hasHangul} from '@sliders/scene-types';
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
