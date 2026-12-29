/** Before Play nothing of the story runs, and the save the start screen offers survives. */

jest.mock('lodash-es', () => jest.requireActual('lodash'));
jest.mock('../../logger', () => ({
	createLoggers: () => ({log: () => undefined, warn: () => undefined})
}));
jest.mock('../../story/story', () => ({
	ifid: () => 'IFID',
	name: () => 'Story',
	testPlay: () => false
}));

import {initState, purgeFromStorage, set} from '../../state/state';
import {
	holdStory,
	noteRestart,
	onStoryStart,
	startStory,
	storyHeld,
	takeRestart
} from '../story-gate';

const KEY = 'chapbook-Story-IFID';

it('starts the story once, and then asks for the first render', () => {
	const seen: string[] = [];
	const heard = (event: Event) =>
		seen.push(`render ${(event as CustomEvent).detail.name} ${storyHeld()}`);

	holdStory(true);
	onStoryStart(restart => seen.push(`start ${restart}`));
	expect(seen).toEqual([]);
	window.addEventListener('state-change', heard);
	startStory(true);
	window.removeEventListener('state-change', heard);
	expect(seen).toEqual(['start true', 'render trail false']);
});

it('starts at once when nothing holds it', () => {
	const start = jest.fn();

	holdStory(false);
	onStoryStart(start);
	expect(start).toHaveBeenCalledWith(false);
});

it('leaves the save alone until then', () => {
	initState();
	window.localStorage.setItem(KEY, '{"trail":["A","B"]}');
	holdStory(true);
	set('config.random.seed', 'x');
	expect(window.localStorage.getItem(KEY)).toBe('{"trail":["A","B"]}');
	startStory(false);
	set('coins', 1);
	expect(window.localStorage.getItem(KEY)).toContain('"coins":1');
	// Hard restart on the error screen: gone, and no throw when it is gone already.
	purgeFromStorage(true);
	expect(window.localStorage.getItem(KEY)).toBeNull();
	purgeFromStorage(true);
});

it('takes the note of a restart once', () => {
	expect(takeRestart()).toBe(false);
	noteRestart();
	expect(takeRestart()).toBe(true);
	expect(takeRestart()).toBe(false);
});
