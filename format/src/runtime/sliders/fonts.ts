/**
 * The faces this story sets its words in, down before the first scene shows.
 *
 * Panels fit their type by measuring it, so a face that lands late is a visible jump. The
 * browser fetches a face only once something is drawn in it; this asks by name instead,
 * with the story's own letters, so a Korean story gets the slices it needs and no more.
 */

import {injectBubbleFonts, injectHangulFonts} from '@sliders/render-dom';
import {BUBBLE_FONTS, hasHangul} from '@sliders/scene-types';

const CAP_MS = 5000;

/** Looks that bring a face along without naming it. */
const LOOK_FONTS: [RegExp, string][] = [
	[/\b(?:comms|terminal|title|caption)\b/, 'russo-one'],
	[/\b(?:shard|impact)\b/, 'titan-one']
];

/** Family names `text` is set in, the Korean fallbacks included when it has Korean. */
export function fontFamilies(text: string): string[] {
	const ids = new Set(
		BUBBLE_FONTS.filter(font => text.includes(font.id)).map(font => font.id)
	);

	for (const [look, id] of LOOK_FONTS) {
		if (look.test(text)) {
			ids.add(id);
		}
	}

	const korean = hasHangul(text);
	const out = new Set<string>();

	for (const font of BUBBLE_FONTS) {
		if (!ids.has(font.id)) {
			continue;
		}

		const named = Array.from(font.stack.matchAll(/'([^']+)'/g), m => m[1]);

		out.add(named[0]);

		if (korean) {
			out.add(named[1]);
		}
	}

	return Array.from(out);
}

function loaded(link: HTMLLinkElement | null | undefined): Promise<void> {
	return new Promise(resolve => {
		if (!link || link.sheet) {
			resolve();
			return;
		}

		link.addEventListener('load', () => resolve(), {once: true});
		link.addEventListener('error', () => resolve(), {once: true});
	});
}

/** Never rejects and never takes longer than the cap: a fallback face is still a story. */
export async function loadStoryFonts(text: string): Promise<void> {
	const families = fontFamilies(text);

	if (families.length === 0 || !document.fonts?.load) {
		return;
	}

	const letters = Array.from(new Set(text)).join('');
	const load = async () => {
		injectBubbleFonts();
		await Promise.all([
			loaded(document.getElementById('sliders-bubble-fonts') as HTMLLinkElement | null),
			hasHangul(text) ? loaded(injectHangulFonts()) : undefined
		]);
		await Promise.all(
			families.map(family =>
				document.fonts.load(`16px "${family}"`, letters).catch(() => undefined)
			)
		);
	};
	let timer: number | undefined;

	await Promise.race([
		load(),
		new Promise<void>(resolve => {
			timer = window.setTimeout(resolve, CAP_MS);
		})
	]);
	window.clearTimeout(timer);
}
