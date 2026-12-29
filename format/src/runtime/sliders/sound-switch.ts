/**
 * The reader's own mute: the speaker on the start screen (`boot.ts`) and in the row Tab
 * brings up (`controls.ts`). Sound is on until they press one.
 *
 * Apart from the story's `sliders.mute`: a story that turns that off again must not make a
 * reader loud who asked for silence. `muted()` in `config.ts` is both. Kept for the tab, so a
 * reload or a restart stays silent; a new visit starts with sound.
 */

import {ifid} from '../story/story';

export const SOUND_EVENT = 'sliders-sound';

let silent: boolean | undefined;

function key(): string {
	return `sliders-silent-${ifid()}`;
}

export function readerMuted(): boolean {
	if (silent === undefined) {
		try {
			silent = window.sessionStorage.getItem(key()) !== null;
		} catch {
			silent = false;
		}
	}

	return silent;
}

export function toggleSound(): void {
	silent = !readerMuted();

	try {
		if (silent) {
			window.sessionStorage.setItem(key(), '1');
		} else {
			window.sessionStorage.removeItem(key());
		}
	} catch {
		// Private mode: until the page goes.
	}

	window.dispatchEvent(new CustomEvent(SOUND_EVENT));
}

const SPEAKER = 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z';

/** A speaker with waves, or crossed out. Stroke only, like the other buttons. */
export function speakerIcon(): string {
	const more = readerMuted()
		? 'M16 9.5l5 5M21 9.5l-5 5'
		: 'M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11';

	return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${SPEAKER}${more}"/></svg>`;
}

/** Tests only: a new page. */
export function resetSoundSwitch(): void {
	silent = undefined;
}
