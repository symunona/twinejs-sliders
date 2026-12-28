/**
 * Reading a story with the keyboard.
 *
 * Four keys, and they mean what they mean on a remote control: Right is "on", Left is
 * "back", Up and Down pick between the ways out, Enter takes the one that is picked. Plus
 * Tab, which shows and hides the buttons on screen, and Shift+R, which goes to the start screen.
 *
 * | key | in a scene | when the scene is over |
 * |---|---|---|
 * | Right | next beat | the only way out, if there is exactly one |
 * | Left | previous line, then out of the passage | out of the passage |
 * | Up / Down | move between the ways out | same |
 * | Enter | follow the picked way out | same |
 * | Tab | the buttons on screen, on and off (`controls.ts`) | same |
 * | Shift+R | start screen | same |
 *
 * The selection is the DOM's own focus rather than a highlight this file tracks. Every
 * link in the player is already a focusable element that activates itself on Enter — a
 * bubble `<a>`, a `<passage-link>`, a clickable entity with `role="link"` — so focus
 * costs nothing, survives a re-render, matches what a Tab-key reader sees, and reaches a
 * screen reader without a word of ARIA here. The alternative, an index into a list of
 * links, would need all of that written again and would disagree with Tab the moment a
 * reader used both. Tab itself is taken; Shift+Tab still walks the links.
 *
 * Nothing here is scene-specific: a prose passage with two `[[links]]` steers exactly the
 * same way, which is the point — the reader cannot tell which passages happen to hold a
 * scene, and should not have to.
 */

import {restart} from '../actions';
import {get} from '../state';
import {closeControls, controlsKey, toggleControls} from './controls';
import {goHome, preloading} from './preload';
import {followOnly, links, stepBackward, stepForward} from './steering';

/**
 * Keys we take over. Everything else, including Space, is left to the browser.
 *
 * Tab and Shift+R are not in here: they are handled before this set is consulted, because
 * the arrows deliberately do not look at Shift and adding them to this table would have to.
 */
const HANDLED = new Set([
	'ArrowDown',
	'ArrowLeft',
	'ArrowRight',
	'ArrowUp',
	'Enter'
]);

let listening = false;

function isTyping(target: EventTarget | null): boolean {
	const el = target as HTMLElement | null;

	if (!el || !(el instanceof HTMLElement)) {
		return false;
	}

	return (
		el.isContentEditable ||
		el instanceof HTMLInputElement ||
		el instanceof HTMLTextAreaElement ||
		el instanceof HTMLSelectElement
	);
}

/** Not from the test tools beside a test play, which are the author's, with their own Tab. */
function tabIsOurs(target: EventTarget | null): boolean {
	return (
		!(target instanceof Element) ||
		target === document.body ||
		target === document.documentElement ||
		target.closest('#page, article') !== null
	);
}

function move(delta: number): void {
	const list = links();

	if (list.length === 0) {
		return;
	}

	const at = list.indexOf(document.activeElement as HTMLElement);
	const next =
		at === -1
			? delta > 0
				? 0
				: list.length - 1
			: (at + delta + list.length) % list.length;

	list[next].focus();
}

function onKeyDown(event: KeyboardEvent): void {
	if (
		// The story behind the loading screen is not being read yet.
		preloading() ||
		event.defaultPrevented ||
		event.altKey ||
		event.ctrlKey ||
		event.metaKey ||
		isTyping(event.target)
	) {
		return;
	}

	// To the start screen, where Restart is. A scene hides the footer and its restart link. A
	// test play has no start screen: there it starts over at once.
	if (event.shiftKey && (event.key === 'R' || event.key === 'r')) {
		event.preventDefault();

		if (get('config.testing')) {
			restart();
		} else {
			void goHome();
		}

		return;
	}

	if (controlsKey(event)) {
		return;
	}

	if (event.key === 'Tab' && !event.shiftKey && tabIsOurs(event.target)) {
		event.preventDefault();
		toggleControls();
		return;
	}

	if (event.key === 'Escape') {
		closeControls();
		return;
	}

	if (!HANDLED.has(event.key)) {
		return;
	}

	switch (event.key) {
		case 'ArrowRight':
			if (stepForward()) {
				event.preventDefault();
			}

			return;

		case 'ArrowLeft':
			if (stepBackward()) {
				event.preventDefault();
			}

			return;

		case 'ArrowUp':
			event.preventDefault();
			move(-1);
			return;

		case 'ArrowDown':
			event.preventDefault();
			move(1);
			return;

		case 'Enter': {
			// A focused link handles its own Enter — `<passage-link>` and the entity links
			// both listen for it, and an `<a href>` gets it from the browser. Pressing it
			// for them would navigate twice.
			if (links().includes(document.activeElement as HTMLElement)) {
				return;
			}

			if (followOnly()) {
				event.preventDefault();
			}
		}
	}
}

/** Long enough for the click that moved the focus to reach the player it was meant for. */
const REFOCUS_MS = 300;

/**
 * Take the keyboard back from a linked video's player.
 *
 * Clicking inside an iframe gives it the focus, and every key after that goes to another
 * site's page: the arrows would be dead for the rest of the scene. The player keeps playing.
 */
function onWindowBlur(): void {
	window.setTimeout(() => {
		const el = document.activeElement;

		if (el instanceof HTMLIFrameElement && el.closest('sliders-stage')) {
			el.blur();
			window.focus();
		}
	}, REFOCUS_MS);
}

/** Idempotent: the story may re-init (the editor preview does) without stacking listeners. */
export function initKeyboard(): void {
	if (listening) {
		return;
	}

	listening = true;
	document.addEventListener('keydown', onKeyDown);
	window.addEventListener('blur', onWindowBlur);
}
