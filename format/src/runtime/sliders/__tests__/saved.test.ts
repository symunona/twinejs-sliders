/** Which saves are worth going back to. */

const mockVars: Record<string, unknown> = {};
const mockRestore = jest.fn(() => {
	Object.assign(
		mockVars,
		JSON.parse(window.localStorage.getItem('chapbook-Tale-IFID')!)
	);
});

jest.mock('../../state', () => ({
	canRestoreFromStorage: () => {
		const {key, storage} = jest.requireActual('../save-slot').saveSlot();

		return storage().getItem(key) !== null;
	},
	get: (name: string) => mockVars[name],
	reset: () => {
		for (const key of Object.keys(mockVars)) {
			delete mockVars[key];
		}
	},
	restoreFromStorage: () => mockRestore(),
	set: (name: string, value: unknown) => {
		mockVars[name] = value;
	}
}));
jest.mock('../../story/story', () => ({
	ifid: () => 'IFID',
	name: () => 'Tale',
	startPassage: () => ({name: 'Start'}),
	testPlay: () => mockVars['config.testing'] === true
}));
const mockStartVars = jest.fn();

jest.mock('../story-start-vars', () => ({
	applyStoryStartVars: () => mockStartVars()
}));
jest.mock('../../story', () => {
	const names = ['Start', 'Hall', 'Cellar'];

	return {
		ifid: () => 'IFID',
		name: () => 'Tale',
		passageNamed: (name: string) =>
			names.filter(n => n.toLowerCase() === name.toLowerCase()).map(n => ({name: n}))[0],
		startPassage: () => ({name: 'Start'})
	};
});
jest.mock('../player-deck', () => ({silenceDeck: jest.fn()}));

import {
	hasProgress,
	hasStoryScript,
	openingPassage,
	resetToStart,
	restoreSaved,
	savedState
} from '../saved';
import {resetStartBeat, takeStartBeat} from '../start-beat';

function save(value: unknown) {
	window.localStorage.setItem(
		'chapbook-Tale-IFID',
		typeof value === 'string' ? value : JSON.stringify(value)
	);
}

beforeEach(() => {
	window.localStorage.clear();
	mockRestore.mockClear();
	mockRestore.mockImplementation(() => {
		Object.assign(
			mockVars,
			JSON.parse(window.localStorage.getItem('chapbook-Tale-IFID')!)
		);
	});

	for (const key of Object.keys(mockVars)) {
		delete mockVars[key];
	}
});

it.each([
	[{}, 'none'],
	[{trail: ['Start']}, 'none'],
	[{trail: ['start']}, 'none'],
	[{trail: ['Start', 'Hall']}, 'progress'],
	[{trail: ['Hall']}, 'progress'],
	[{trail: ['Start', 'Hall', 'Start']}, 'progress'],
	[{trail: ['Start', 'Gone']}, 'stale'],
	[{trail: []}, 'stale'],
	[{trail: 'Hall'}, 'stale'],
	['{nonsense', 'stale']
])('reads %j as %s', (value, state) => {
	save(value);
	expect(savedState()).toBe(state);
});

describe('in a test play', () => {
	const KEY = 'chapbook-test-Tale-IFID-Start';

	beforeEach(() => {
		window.sessionStorage.clear();
		mockVars['config.testing'] = true;
	});

	it('knows nothing of the place of a real play', () => {
		save({trail: ['Start', 'Hall']});
		expect(savedState()).toBe('none');
		restoreSaved();
		expect(mockRestore).not.toHaveBeenCalled();
	});

	it('has a place of its own, in this tab', () => {
		window.sessionStorage.setItem(KEY, '{"trail":["Start","Hall"]}');
		mockRestore.mockImplementation(() => undefined);
		expect(savedState()).toBe('progress');
		expect(openingPassage()).toBe('Hall');
		restoreSaved();
		expect(mockRestore).toHaveBeenCalledTimes(1);
	});

	it('Play is fresh: variables of the first passage are not put back', () => {
		window.sessionStorage.setItem(KEY, '{"coins":3,"trail":["Start"]}');
		restoreSaved();
		expect(mockRestore).not.toHaveBeenCalled();
	});

	it('asks for the beat under test once per start, not when it goes on elsewhere', () => {
		document.body.innerHTML =
			'<tw-storydata data-sliders-start-beat="3"></tw-storydata>';
		resetStartBeat();
		window.sessionStorage.setItem(KEY, '{"trail":["Start","Hall"]}');
		mockRestore.mockImplementation(() => undefined);
		restoreSaved();
		expect(takeStartBeat()).toBeUndefined();
		resetToStart();
		expect(mockStartVars).toHaveBeenCalled();
		expect(takeStartBeat()).toBe(3);
	});
});

it('restores, minus the passages that are gone behind the reader', () => {
	save({coins: 3, trail: ['Start', 'Gone', 'Hall']});
	restoreSaved();
	expect(mockVars).toEqual({coins: 3, trail: ['Start', 'Hall']});
	expect(hasProgress()).toBe(true);
});

it('leaves a save alone that leads nowhere', () => {
	save({trail: ['Start', 'Gone']});
	restoreSaved();
	expect(mockRestore).not.toHaveBeenCalled();
});

it('forgets everything, and says so even in the first passage', () => {
	Object.assign(mockVars, {coins: 3});
	resetToStart();
	expect(mockVars).toEqual({trail: ['Start']});
	expect(hasProgress()).toBe(false);
});

it('knows a story with a script of its own', () => {
	document.body.innerHTML =
		'<tw-storydata><script type="text/twine-javascript"> </script></tw-storydata>';
	expect(hasStoryScript()).toBe(false);
	document.querySelector('script')!.textContent = 'x()';
	expect(hasStoryScript()).toBe(true);
});
