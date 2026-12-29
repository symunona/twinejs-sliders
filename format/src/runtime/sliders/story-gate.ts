/**
 * Whether the story runs at all.
 *
 *     loading -> home -> playing
 *                 ^---------'  Home, Shift+R
 *
 * Until the reader presses Play the story is HELD: nothing is rendered, so there is no stage,
 * no sound, no timer, no passage variable that could run behind the start screen. The save is
 * not even put back and the story's own JavaScript has not run. `startStory()` does all that,
 * in the order Chapbook does it.
 *
 * After that Home covers a story that stands still. `atHome()` is for whatever comes up late.
 *
 * A test play is never held.
 */

import {ifid} from '../story/story';

let held = false;
let home = false;
let begin: ((restart: boolean) => void) | undefined;

/** `true`: nothing runs from here on until `startStory()`. */
export function holdStory(on: boolean): void {
	held = on;
}

export function storyHeld(): boolean {
	return held;
}

/** What starts the story: now, or when the reader says so. */
export function onStoryStart(start: (restart: boolean) => void): void {
	if (held) {
		begin = start;
	} else {
		start(false);
	}
}

/** `restart`: from the top, whatever was saved. */
export function startStory(restart: boolean): void {
	held = false;

	try {
		begin?.(restart);
	} catch (error) {
		// The story's own JavaScript, mostly. For the error screen; the story still shows.
		window.setTimeout(() => {
			throw error;
		});
	}

	begin = undefined;
	// The first render was dropped while held (`display/events.ts`). Calls in one tick are one
	// render, so a save put back just now does not make it two.
	window.dispatchEvent(
		new CustomEvent('state-change', {
			detail: {name: 'trail', previous: undefined, value: undefined}
		})
	);
}

/** The start screen is up over a story that was playing. */
export function atHome(): boolean {
	return home;
}

export function setHome(on: boolean): void {
	home = on;
}

function restartKey(): string {
	return `sliders-restart-${ifid()}`;
}

/** The page is about to reload because of a restart: the story then starts by itself. */
export function noteRestart(): void {
	try {
		window.sessionStorage.setItem(restartKey(), '1');
	} catch {
		// Private mode: the start screen asks once more.
	}
}

/** Was this load a restart? Reading it takes it. */
export function takeRestart(): boolean {
	try {
		const noted = window.sessionStorage.getItem(restartKey()) !== null;

		window.sessionStorage.removeItem(restartKey());
		return noted;
	} catch {
		return false;
	}
}
