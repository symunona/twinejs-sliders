/**
 * The buttons on screen: back, forward, home, a speaker when the
 * story has sound, and a flag per language. Tab
 * shows them, Tab hides them, Escape goes to the start screen.
 *
 * On `<body>`, outside the stage, so a press on one is not also a click on the stage. They
 * do what the arrow keys do (`steering.ts`), greyed out when that is nothing.
 *
 * Opened, the first live button has the focus, and the arrows walk the row, or a reader
 * without a mouse could see them and not press them. A mouse press takes no focus: the
 * arrow keys go on turning pages.
 *
 * A device with nothing but touch has no Tab: there a small button in the same corner is on
 * screen all the time and does the same (`initControlsButton`).
 */

import {LANGUAGE_EVENT, languageRow} from './language';
import {goHome, storyHasSound} from './preload';
import {SOUND_EVENT, readerMuted, speakerIcon, toggleSound} from './sound-switch';
import {
	canStepBackward,
	canStepForward,
	stepBackward,
	stepForward
} from './steering';
import {touchOnly} from './touch';
import {uiText} from './ui-text';

type Word = Parameters<typeof uiText>[0];

interface Step {
	button: HTMLButtonElement;
	enabled: () => boolean;
	word: Word;
}

const ICONS: Partial<Record<Word, string>> = {
	back: 'M15 5l-7 7 7 7',
	forward: 'M9 5l7 7-7 7',
	controls: 'M5 12h.01M12 12h.01M19 12h.01',
	home: 'M4 11.5 12 5l8 6.5M6.5 10v9h11v-9'
};

let root: HTMLElement | undefined;
/** The button that is there on a phone. */
let toggle: HTMLButtonElement | undefined;
let steps: Step[] = [];
let speaker: HTMLButtonElement | undefined;
let observer: MutationObserver | undefined;
let frame: number | undefined;
/** Who had the focus before, for when the row goes. */
let before: HTMLElement | undefined;
/** The button with the focus. Turning a page blurs it (`go()`); it gets it back. */
let focused: HTMLElement | undefined;

function iconButton(word: Word): HTMLButtonElement {
	const button = document.createElement('button');

	button.type = 'button';
	button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[word]}"/></svg>`;
	return button;
}

function step(word: Word, enabled: () => boolean, press: () => void): Step {
	const button = iconButton(word);

	button.addEventListener('click', () => {
		if (enabled()) {
			press();
			refreshSoon();
		}
	});
	return {button, enabled, word};
}

function refresh(): void {
	root?.setAttribute('aria-label', uiText('controls'));

	for (const {button, enabled, word} of steps) {
		button.title = uiText(word);
		button.setAttribute('aria-label', uiText(word));
		// Not `disabled`: that drops the focus of the reader who just pressed it.
		button.setAttribute('aria-disabled', String(!enabled()));
	}

	if (speaker) {
		const word = uiText(readerMuted() ? 'unmute' : 'mute');

		speaker.innerHTML = speakerIcon();
		speaker.title = word;
		speaker.setAttribute('aria-label', word);
	}
}

function refreshToggle(): void {
	toggle?.setAttribute('aria-label', uiText('controls'));
	toggle?.setAttribute('aria-expanded', String(root !== undefined));
}

function refreshSoon(): void {
	if (frame === undefined) {
		frame = window.requestAnimationFrame(() => {
			frame = undefined;

			if (root) {
				refresh();
			}
		});
	}
}

function items(): HTMLElement[] {
	return Array.from(root?.querySelectorAll<HTMLElement>('button, a') ?? []);
}

function onTrail(event: Event): void {
	if ((event as CustomEvent<{name: string}>).detail?.name !== 'trail') {
		return;
	}

	refreshSoon();

	if (focused && document.activeElement === document.body) {
		focused.focus();
	}
}

/** A press anywhere else: the reader is back in the story, and so are the keys. */
function onPointerDown(event: Event): void {
	if (!root?.contains(event.target as Node)) {
		focused = undefined;
	}
}

function open(): void {
	const row = document.createElement('div');
	const flags = languageRow();

	root = row;
	before =
		document.activeElement instanceof HTMLElement
			? document.activeElement
			: undefined;
	steps = [
		step('back', canStepBackward, stepBackward),
		step('forward', canStepForward, stepForward),
		step('home', () => true, () => void goHome())
	];

	row.className = 'sliders-controls';
	row.setAttribute('role', 'toolbar');
	row.append(...steps.map(({button}) => button));

	if (storyHasSound()) {
		speaker = document.createElement('button');
		speaker.type = 'button';
		speaker.className = 'sliders-controls__sound';
		speaker.addEventListener('click', toggleSound);
		row.append(speaker);
	}

	if (flags) {
		row.append(flags);
	}

	row.addEventListener('mousedown', event => event.preventDefault());
	row.addEventListener('focusin', event => {
		focused = event.target as HTMLElement;
	});
	refresh();
	refreshToggle();
	document.body.append(row);
	steps.find(({enabled}) => enabled())?.button.focus();

	// What there is to go to changes with every beat, timed ones too.
	observer = new MutationObserver(refreshSoon);
	observer.observe(document.querySelector('#page') ?? document.body, {
		attributeFilter: ['data-pending', 'data-waiting'],
		childList: true,
		subtree: true
	});
	window.addEventListener('state-change', onTrail);
	window.addEventListener(LANGUAGE_EVENT, refresh);
	window.addEventListener(SOUND_EVENT, refresh);
	document.addEventListener('pointerdown', onPointerDown);
}

export function closeControls(): void {
	if (!root) {
		return;
	}

	const had = root.contains(document.activeElement);

	observer?.disconnect();
	window.removeEventListener('state-change', onTrail);
	window.removeEventListener(LANGUAGE_EVENT, refresh);
	window.removeEventListener(SOUND_EVENT, refresh);
	document.removeEventListener('pointerdown', onPointerDown);
	root.remove();
	root = undefined;
	steps = [];
	speaker = undefined;
	refreshToggle();

	if (had && before?.isConnected) {
		before.focus();
	}

	before = undefined;
	focused = undefined;
}

export function toggleControls(): void {
	if (root) {
		closeControls();
	} else {
		open();
	}
}

/**
 * The button for a device with touch only. The loading screen hides it with the rest of the
 * page.
 */
export function initControlsButton(): void {
	if (toggle || !touchOnly()) {
		return;
	}

	toggle = iconButton('controls');
	toggle.className = 'sliders-controls-toggle';
	toggle.addEventListener('mousedown', event => event.preventDefault());
	toggle.addEventListener('click', toggleControls);
	window.addEventListener(LANGUAGE_EVENT, refreshToggle);
	refreshToggle();
	document.body.append(toggle);
}

/**
 * A key pressed while one of the buttons has the focus. `true` = it was theirs, and the
 * story must not also turn a page. Enter on a button is left to the browser.
 */
export function controlsKey(event: KeyboardEvent): boolean {
	const row = items();
	const at = row.indexOf(document.activeElement as HTMLElement);

	if (at < 0) {
		return false;
	}

	const go = (to: number) => {
		event.preventDefault();
		row[(to + row.length) % row.length].focus();
		return true;
	};

	switch (event.key) {
		case 'ArrowLeft':
		case 'ArrowUp':
			return go(at - 1);

		case 'ArrowRight':
		case 'ArrowDown':
			return go(at + 1);

		case 'Tab':
			if (event.shiftKey) {
				return false;
			}

			event.preventDefault();
			closeControls();
			return true;

		// A link does not answer to Space by itself.
		case ' ':
			if (row[at] instanceof HTMLAnchorElement) {
				event.preventDefault();
				row[at].click();
			}

			return true;

		case 'Enter':
			return true;
	}

	return false;
}
