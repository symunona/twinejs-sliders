/**
 * The reader's place, kept by Chapbook in localStorage: is there one worth offering, and is
 * it still a place in this story. The start screen asks (`preload.ts`), `runtime/index.ts`
 * restores.
 */

import {
	canRestoreFromStorage,
	get,
	reset,
	restoreFromStorage,
	set
} from '../state';
import {ifid, name, passageNamed, startPassage} from '../story';
import {clearResume} from './history';
import {silenceDeck} from './player-deck';

/** Same as `initState()` in `state.ts`, which keeps it to itself. */
function saveKey(): string {
	return `chapbook-${name()}-${ifid()}`;
}

/** The passages of a trail this story still has. */
function known(trail: unknown[]): string[] {
	return trail.filter(
		(passage): passage is string =>
			typeof passage === 'string' && passageNamed(passage) !== undefined
	);
}

/** Beyond the opening of the story. Beats are not saved, so its first passage is not. */
function pastStart(trail: string[]): boolean {
	return (
		trail.length > 1 ||
		(trail.length === 1 &&
			passageNamed(trail[0])?.name !== startPassage()?.name)
	);
}

/**
 * - `none`: nothing saved, or nothing past the opening. Plays as it always did.
 * - `progress`: worth asking about.
 * - `stale`: unreadable, or its passage is gone (the story was exported again).
 */
export function savedState(): 'none' | 'progress' | 'stale' {
	if (get('config.testing') || !canRestoreFromStorage()) {
		return 'none';
	}

	try {
		const vars = JSON.parse(window.localStorage.getItem(saveKey()) ?? '{}');
		const trail = vars?.trail;

		if (trail === undefined) {
			return 'none';
		}

		if (!Array.isArray(trail) || known(trail.slice(-1)).length === 0) {
			return 'stale';
		}

		return pastStart(known(trail)) ? 'progress' : 'none';
	} catch {
		return 'stale';
	}
}

/** Puts the save back, unless it leads nowhere. Not in a test play. */
export function restoreSaved(): void {
	if (
		get('config.testing') ||
		!canRestoreFromStorage() ||
		savedState() === 'stale'
	) {
		return;
	}

	restoreFromStorage();

	const trail = get('trail');

	// A passage behind the reader may be gone too. Back would stop on it.
	if (Array.isArray(trail) && known(trail).length < trail.length) {
		set('trail', known(trail));
	}
}

/** The passage the reader will open on, before anything is put back. */
export function openingPassage(): string | undefined {
	if (savedState() === 'progress') {
		const vars = JSON.parse(window.localStorage.getItem(saveKey()) ?? '{}');

		return known(vars.trail).pop();
	}

	return startPassage()?.name;
}

/** The reader is past the opening right now. */
export function hasProgress(): boolean {
	const trail = get('trail');

	return Array.isArray(trail) && pastStart(known(trail));
}

/** The story has JavaScript of its own, which only a reload runs from the top. */
export function hasStoryScript(): boolean {
	return Array.from(
		document.querySelectorAll('tw-storydata [type="text/twine-javascript"]')
	).some(script => script.textContent?.trim());
}

/** Everything forgotten and the first passage rendered, in this page. */
export function resetToStart(): void {
	silenceDeck();
	clearResume();
	reset();
	// `reset()` renders nothing when the trail was never set: still in the first passage.
	set('trail', [startPassage()!.name]);
}

/** Where Restart leads. */
export function firstPassage(): string | undefined {
	return startPassage()?.name;
}
