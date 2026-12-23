/**
 * The measuring grid's switch: what it is stored under and how a stage hears of it.
 *
 * Apart from `grid.ts` because the switch itself sits in the test tools
 * (`format/src/test-tools`), a script of its own that has no story state to import.
 */

export const GRID_KEY = 'sliders.player.grid';

/** On `window` when the switch flips; every stage on the page follows it. */
export const GRID_EVENT = 'sliders-grid-change';

/** What the author last chose, whatever kind of play this is. */
export function gridWanted(): boolean {
	try {
		return window.localStorage.getItem(GRID_KEY) === 'true';
	} catch {
		return false;
	}
}

export function setGridOn(on: boolean): void {
	try {
		if (on) {
			window.localStorage.setItem(GRID_KEY, 'true');
		} else {
			window.localStorage.removeItem(GRID_KEY);
		}
	} catch {
		// Storage blocked: the switch still works for this play.
	}

	window.dispatchEvent(new CustomEvent(GRID_EVENT, {detail: {on}}));
}
