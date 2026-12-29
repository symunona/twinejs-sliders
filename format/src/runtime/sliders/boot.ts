/**
 * The start screen: the buttons, the flags and the hint, in a strip under the cover. Every
 * story opens on it, and Home leads back to it (`goHome` in `preload.ts`).
 *
 * One button while the art loads, busy. `arm()` turns it into Play, or with a saved place
 * into Continue and Restart. Any of them is the gesture the sound deck needs.
 */

import {LANGUAGE_EVENT, languageRow} from './language';
import {touchOnly} from './touch';
import {uiText} from './ui-text';

export type BootChoice = 'go' | 'restart';

export interface Boot {
	choice: Promise<BootChoice>;
	/** The story is ready. `saved`: offer the way back to it. */
	arm(saved: boolean): void;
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

/** `Press [Tab] for the controls`, or on a phone the button that does the same. */
function writeHint(hint: HTMLElement): void {
	hint.replaceChildren(
		...uiText(touchOnly() ? 'hintTouch' : 'hint')
			.split(/(Tab|⋯)/)
			.map(part => {
				const el = document.createElement(
					part === 'Tab' || part === '⋯' ? 'kbd' : 'span'
				);

				el.textContent = part;
				return el;
			})
	);
}

export function mountBoot(): Boot {
	const root = document.createElement('div');
	const panel = document.createElement('div');
	const buttons = document.createElement('div');
	const more = document.createElement('div');
	const flags = languageRow();
	const hint = document.createElement('p');
	let saved = false;
	let loading = true;
	let choose!: (choice: BootChoice) => void;
	const choice = new Promise<BootChoice>(resolve => (choose = resolve));
	const go = button(() => choose('go'));
	const restart = button(() => choose('restart'));
	const words = () => {
		writeHint(hint);
		go.textContent = loading
			? uiText('loading')
			: `▶ ${uiText(saved ? 'continue' : 'play')}`;
		restart.textContent = `↺ ${uiText('restart')}`;
	};
	const boot: Boot = {
		arm(offer) {
			saved = offer;
			loading = false;
			go.disabled = false;
			go.removeAttribute('aria-busy');

			if (offer) {
				buttons.append(restart);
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
			root.remove();
		}
	};

	restart.classList.add('sliders-boot__restart');
	buttons.append(go);
	root.className = 'sliders-boot';
	buttons.className = 'sliders-boot__buttons';
	more.className = 'sliders-boot__more';
	hint.className = 'sliders-boot__hint';
	panel.className = 'sliders-boot__panel';

	if (flags) {
		more.append(flags);
	}

	more.append(hint);
	panel.append(buttons, more);
	root.append(panel);
	window.addEventListener(LANGUAGE_EVENT, words);
	boot.busy();
	document.body.append(root);
	return boot;
}
