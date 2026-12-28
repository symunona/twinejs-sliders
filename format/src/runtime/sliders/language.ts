/**
 * Which language the reader reads (`docs/sliders/20-i18n.md`), and the flags that change it.
 *
 * The scenes are written in the story's main language. Every other one is a `lang` asset in
 * the manifest: line id -> words. Picked before the preload plan and the scene index are
 * built. A flag only swaps the words on stage: the passage is not rendered again, or its vars
 * would run twice.
 */

import {localizeScene} from '@sliders/scene-core';
import type {LangLine, LangSpec, Scene} from '@sliders/scene-types';
import {get} from '../state';
import {ifid} from '../story';
import {manifestArt} from './assets';
import {flagSvg} from './flags';

/** On `window`, after the language changed. */
export const LANGUAGE_EVENT = 'sliders-language';

const DEFAULT_MAIN = 'en';

let codes: string[] = [];
let specs = new Map<string, LangSpec>();
let current = DEFAULT_MAIN;
let said = false;

/** `ko-KR` -> `ko`. */
function base(code: string): string {
	return code.toLowerCase().split(/[-_]/)[0];
}

/** The offered language a wish means: the very one, else one that differs by region. */
export function matchLanguage(
	offered: readonly string[],
	wish: string | null | undefined
): string | undefined {
	return wish
		? offered.find(code => code.toLowerCase() === wish.toLowerCase()) ??
				offered.find(code => base(code) === base(wish))
		: undefined;
}

function storageKey(): string {
	return `sliders-lang-${ifid()}`;
}

function saved(): string | null {
	try {
		return window.localStorage.getItem(storageKey());
	} catch {
		return null;
	}
}

/**
 * Reads the story's languages and picks one: `?lang=`, the reader's last pick, the browser's
 * languages in its order, the main one. Once per page load, after the manifests are reset.
 *
 * Test and Test from here play the main language with no flags, like they play no cover;
 * `?lang=` still works there.
 */
export function initLanguage(): void {
	const translations = manifestArt()
		.assets.map(meta => meta.lang)
		.filter((spec): spec is LangSpec => Boolean(spec?.code && spec.lines));
	const main = translations[0]?.main ?? DEFAULT_MAIN;

	specs = new Map(translations.map(spec => [spec.code, spec]));
	specs.delete(main);
	codes = specs.size > 0 ? [main, ...specs.keys()] : [];

	const wished = matchLanguage(
		codes,
		new URLSearchParams(window.location.search).get('lang')
	);

	if (get('config.testing')) {
		current = wished ?? main;
		codes = [];
		said = true;
	} else {
		const explicit = wished ?? matchLanguage(codes, saved());

		said = explicit !== undefined;
		current =
			explicit ??
			(navigator.languages ?? [navigator.language])
				.map(code => matchLanguage(codes, code))
				.find(Boolean) ??
			main;
	}

	if (specs.size > 0) {
		document.documentElement.lang = current;
	}
}

/** The languages on offer, main first. Empty when there is nothing to pick. */
export function languages(): readonly string[] {
	return codes;
}

export function language(): string {
	return current;
}

/** The reader has not said which: not in the address, not on an earlier visit. */
export function languageUnsaid(): boolean {
	return codes.length > 1 && !said;
}

function lines(): Record<string, LangLine> | undefined {
	return specs.get(current)?.lines;
}

/** Every translated word of the language on, for the font loader. */
export function languageText(): string {
	return Object.values(lines() ?? {})
		.map(line => line.text)
		.join('\n');
}

/** A scene as the reader's language has it. */
export function translated(scene: Scene): Scene {
	return localizeScene(scene, lines());
}

function pick(code: string): void {
	said = true;

	try {
		window.localStorage.setItem(storageKey(), code);
	} catch {
		// Private mode: the pick lasts for this visit.
	}

	// The address wins over the saved pick, so a reload would undo this one.
	const url = new URL(window.location.href);

	if (url.searchParams.has('lang')) {
		url.searchParams.set('lang', code);

		try {
			window.history.replaceState(window.history.state, '', url.href);
		} catch {
			// A page with no address of its own (blob:, srcdoc).
		}
	}

	if (code !== current) {
		current = code;
		document.documentElement.lang = code;
		window.dispatchEvent(new Event(LANGUAGE_EVENT));
	}
}

/** The language's own name for itself: `한국어`. */
function ownName(code: string): string {
	try {
		return new Intl.DisplayNames([code], {type: 'language'}).of(code) ?? code;
	} catch {
		return code;
	}
}

/**
 * The row of flags, for the start screen and the controls (`controls.ts`). Real links, so one
 * can be copied or opened in a tab; a plain click swaps the words in place and downloads
 * nothing again.
 */
export function languageRow(): HTMLElement | undefined {
	if (codes.length < 2) {
		return undefined;
	}

	const root = document.createElement('nav');
	const links = codes.map(code => {
		const link = document.createElement('a');
		const url = new URL(window.location.href);
		const name = ownName(code);

		url.searchParams.set('lang', code);
		link.href = url.href;
		link.hreflang = code;
		link.lang = code;
		link.title = name;
		link.setAttribute('aria-label', name);
		link.innerHTML = flagSvg(code) ?? '';

		if (!link.firstChild) {
			link.textContent = code.toUpperCase();
		}

		link.addEventListener('click', event => {
			if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
				return;
			}

			event.preventDefault();
			pick(code);
			mark();
		});
		root.append(link);
		return {code, link};
	});
	const mark = () => {
		for (const {code, link} of links) {
			if (code === current) {
				link.setAttribute('aria-current', 'true');
			} else {
				link.removeAttribute('aria-current');
			}
		}
	};

	root.className = 'sliders-languages';
	root.setAttribute('aria-label', 'Language');
	mark();
	return root;
}

/** The flags, top right of the start screen. */
export function mountLanguages(): {remove(): void} | undefined {
	const root = languageRow();

	if (!root) {
		return undefined;
	}

	document.body.append(root);
	return {remove: () => root.remove()};
}
