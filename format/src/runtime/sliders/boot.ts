/**
 * The start screen: the buttons, the flags and the hint, in a strip under the cover. Every
 * story opens on it, and Home leads back to it (`goHome` in `preload.ts`).
 *
 * One button while the art loads, busy. `arm()` turns it into Play, or with a saved place
 * into Continue and Restart. Any of them is the gesture the sound deck needs.
 */

import {WAIT_CUE_CSS, WAIT_CUE_SVG} from '@sliders/render-dom';
import {LANGUAGE_EVENT, languageRow} from './language';
import {SOUND_EVENT, readerMuted, speakerIcon, toggleSound} from './sound-switch';
import {touchOnly} from './touch';
import {uiText} from './ui-text';

export type BootChoice = 'go' | 'restart';

export interface Boot {
	choice: Promise<BootChoice>;
	/** The story is ready. `saved`: offer the way back to it. `sound`: it has some. */
	arm(saved: boolean, sound: boolean): void;
	/** Loading again: Restart needs the art of another passage. */
	busy(): void;
	/** Pressed: no second press. */
	hold(): void;
	remove(): void;
}

function button(press: () => void): HTMLButtonElement {
	const el = document.createElement('button');

	el.type = 'button';
	el.className = 'sliders-boot__play';
	el.addEventListener('click', press);
	return el;
}

const KEYS = /(Tab|Esc|⋯|←|→)/;

/** The words of a hint, its keys drawn as keys. */
function writeHint(
	hint: HTMLElement,
	text: 'hand' | 'handTouch' | 'hint' | 'hintEsc' | 'hintKeys' | 'hintTouch'
): void {
	hint.replaceChildren(
		...uiText(text)
			.split(KEYS)
			.map(part => {
				const el = document.createElement(KEYS.test(part) ? 'kbd' : 'span');

				el.textContent = part;
				return el;
			})
	);
}

/** The speaker and what it is for. Sound is on; a press turns it off, the next one on again. */
function soundButton(): {el: HTMLButtonElement; words: () => void} {
	const el = document.createElement('button');
	const words = () => {
		const text = document.createElement('span');

		text.textContent = uiText('soundHint');
		el.innerHTML = speakerIcon();
		el.append(text);
		el.title = uiText(readerMuted() ? 'unmute' : 'mute');
		el.setAttribute('aria-pressed', String(!readerMuted()));
	};

	el.type = 'button';
	el.className = 'sliders-boot__sound';
	el.addEventListener('click', toggleSound);
	return {el, words};
}

/** Bottom right, where a scene shows it: the hand, and an arrow from what it means. */
function handCue(): {el: HTMLElement; words: () => void} {
	const el = document.createElement('div');
	const style = document.createElement('style');
	const text = document.createElement('p');

	el.className = 'sliders-boot__hand';
	text.className = 'sliders-boot__hint';
	// The renderer's styles come with the first scene. Here there may be none yet.
	style.textContent = WAIT_CUE_CSS;
	el.innerHTML =
		'<svg class="sliders-boot__pointer" viewBox="0 0 44 24" aria-hidden="true">' +
		'<path d="M2 7c12-6 27-4 38 8M41 5l-1 10-10-1"/></svg>' +
		WAIT_CUE_SVG;
	el.prepend(style, text);
	return {
		el,
		words: () => writeHint(text, touchOnly() ? 'handTouch' : 'hand')
	};
}

/** The big button, whatever it says now (Continue, Play). Nothing while it loads. */
export function pressBoot(): void {
	document
		.querySelector<HTMLButtonElement>(
			'.sliders-boot__play:not(.sliders-boot__restart)'
		)
		?.click();
}

/** `hand`: scenes of this story show the hand, so say what it is. */
export function mountBoot(hand: boolean): Boot {
	const root = document.createElement('div');
	const panel = document.createElement('div');
	const buttons = document.createElement('div');
	const more = document.createElement('div');
	const flags = languageRow();
	const arrows = document.createElement('p');
	const hint = document.createElement('p');
	const esc = document.createElement('p');
	const cue = handCue();
	const speaker = soundButton();
	let saved = false;
	let loading = true;
	let choose!: (choice: BootChoice) => void;
	const choice = new Promise<BootChoice>(resolve => (choose = resolve));
	const go = button(() => choose('go'));
	const restart = button(() => choose('restart'));
	const words = () => {
		writeHint(arrows, 'hintKeys');
		writeHint(hint, touchOnly() ? 'hintTouch' : 'hint');
		writeHint(esc, 'hintEsc');
		cue.words();
		// Fingers only: no keys.
		arrows.hidden = touchOnly();
		esc.hidden = touchOnly();
		speaker.words();
		go.textContent = loading
			? uiText('loading')
			: `▶ ${uiText(saved ? 'continue' : 'play')}`;
		restart.textContent = `↺ ${uiText('restart')}`;
	};
	const boot: Boot = {
		arm(offer, sound) {
			saved = offer;
			loading = false;
			go.disabled = false;
			go.removeAttribute('aria-busy');

			if (offer) {
				buttons.append(restart);
			}

			if (sound) {
				more.before(speaker.el);
			}

			words();
			go.focus();
		},
		busy() {
			loading = true;
			go.disabled = true;
			go.setAttribute('aria-busy', 'true');
			restart.remove();
			words();
		},
		choice,
		hold() {
			go.disabled = true;
			restart.disabled = true;
		},
		remove() {
			window.removeEventListener(LANGUAGE_EVENT, words);
			window.removeEventListener(SOUND_EVENT, speaker.words);
			root.remove();
		}
	};

	restart.classList.add('sliders-boot__restart');
	buttons.append(go);
	root.className = 'sliders-boot';
	buttons.className = 'sliders-boot__buttons';
	more.className = 'sliders-boot__more';
	arrows.className = 'sliders-boot__hint sliders-boot__arrows';
	hint.className = 'sliders-boot__hint';
	esc.className = 'sliders-boot__hint sliders-boot__esc';
	panel.className = 'sliders-boot__panel';

	if (flags) {
		more.append(flags);
	}

	more.append(arrows, hint, esc);
	panel.append(buttons, more);
	root.append(panel);

	if (hand) {
		root.append(cue.el);
	}

	window.addEventListener(LANGUAGE_EVENT, words);
	window.addEventListener(SOUND_EVENT, speaker.words);
	boot.busy();
	document.body.append(root);
	return boot;
}
