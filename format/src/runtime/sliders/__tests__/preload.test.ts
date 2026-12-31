/**
 * The player's loading, end to end over the real plan and queue: what is fetched before
 * the page shows, in what order the rest follows, the boot screen when the opening scene
 * has sound, and the stop when a click outruns the art.
 */

import {
	assets,
	characters,
	passages as fixturePassages,
	sceneOf as fixtureSceneOf,
	urls
} from '../__fixtures__/preload-story';

jest.mock('../../logger', () => ({
	createLoggers: () => ({log: () => undefined, warn: () => undefined})
}));
jest.mock('../../story/story', () => ({ifid: () => 'IFID'}));
jest.mock('../../story', () => {
	const {passages} = jest.requireActual('../__fixtures__/preload-story');

	return {
		passageNamed: (name: string) =>
			passages
				.filter((p: {name: string}) => p.name.toLowerCase() === name.toLowerCase())
				.map((p: {name: string; text: string}) => ({name: p.name, source: p.text}))[0],
		passages: () =>
			passages.map((p: {name: string; text: string}) => ({
				name: p.name,
				source: p.text
			}))
	};
});
let mockAt = 'Start';

jest.mock('../history', () => ({currentPassage: () => mockAt}));
jest.mock('../../actions', () => ({restart: jest.fn()}));
jest.mock('../../state', () => ({
	get: (name: string) =>
		name === 'config.testing'
			? mockSaved.testing
			: name === 'sliders.handCue'
			? mockSaved.hand
			: false
}));
jest.mock('@sliders/render-dom', () => ({
	WAIT_CUE_CSS: '',
	WAIT_CUE_SVG: '<svg class="sliders-wait-cue-icon"></svg>',
	holdParticles: () => undefined
}));

const mockSaved = {hand: true, progress: false, reset: 0, state: 'none', testing: false};

jest.mock('../saved', () => ({
	firstPassage: () => 'Start',
	openingPassage: () => mockAt,
	hasProgress: () => mockSaved.progress,
	hasStoryScript: () => false,
	resetToStart: () => {
		mockSaved.reset++;
		mockAt = 'Start';
	},
	savedState: () => mockSaved.state
}));
jest.mock('../scene-graph', () => ({
	sceneOf: (name: string) => jest.requireActual('../__fixtures__/preload-story').sceneOf(name)
}));

const routed: {source?: (url: string, key: string) => Promise<string>} = {};

jest.mock('../assets', () => {
	const fixture = jest.requireActual('../__fixtures__/preload-story');

	return {
		manifestArt: () => ({
			assets: fixture.assets,
			characters: fixture.characters,
			urls: fixture.urls
		}),
		routeUrls: (source: (url: string, key: string) => Promise<string>) => {
			routed.source = source;
		}
	};
});

const lang = {codes: [] as string[], text: ''};

jest.mock('../language', () => ({
	LANGUAGE_EVENT: 'sliders-language',
	language: () => 'en',
	languageText: () => lang.text,
	languageRow: () => {
		if (lang.codes.length < 2) {
			return undefined;
		}

		const nav = document.createElement('nav');

		nav.className = 'sliders-languages';
		return nav;
	}
}));

import {
	autoplayAllowed,
	goHome,
	pendingFor,
	preloadArt,
	preloading,
	whenRevealed
} from '../preload';
import {muted} from '../config';
import {resetSoundSwitch} from '../sound-switch';
import {noteRestart, onStoryStart, storyHeld} from '../story-gate';

/** fetch() that answers when the test releases a url. */
const downloads = new Map<string, () => void>();
const fetched: string[] = [];

function release(name: string): Promise<void> {
	const url = `https://art.test/${name}`;
	const done = downloads.get(url);

	if (!done) {
		throw new Error(`${name} was never fetched (fetched: ${fetched.join(', ')})`);
	}

	downloads.delete(url);
	done();
	return flush();
}

async function flush(): Promise<void> {
	for (let i = 0; i < 10; i++) {
		await new Promise(resolve => setTimeout(resolve, 0));
	}
}

const names = () => fetched.map(url => url.replace('https://art.test/', ''));

function setAutoplayPolicy(policy: string | undefined): void {
	Object.defineProperty(navigator, 'getAutoplayPolicy', {
		configurable: true,
		value: policy === undefined ? undefined : () => policy
	});
}

beforeAll(() => {
	// Kept as fixture imports so the mocks and the assertions read the same story.
	expect(fixturePassages.length).toBeGreaterThan(0);
	expect(fixtureSceneOf('Start')).toBeDefined();
	expect(assets.length + characters.length).toBeGreaterThan(0);
	expect(Object.keys(urls).length).toBeGreaterThan(0);
});

beforeEach(() => {
	Object.assign(lang, {codes: [], text: ''});
	Object.assign(mockSaved, {
		hand: true,
		progress: false,
		reset: 0,
		state: 'none',
		testing: false
	});
	started.length = 0;
	window.sessionStorage.clear();
	mockAt = 'Start';
	downloads.clear();
	fetched.length = 0;
	document.body.innerHTML = '<div id="page"><article></article></div>';
	document.documentElement.className = '';
	setAutoplayPolicy('allowed');
	(globalThis as {fetch?: unknown}).fetch = jest.fn(
		(url: string) =>
			new Promise(resolve => {
				fetched.push(url);
				downloads.set(url, () =>
					resolve({
						arrayBuffer: async () => new ArrayBuffer(8),
						body: null,
						headers: {get: () => null},
						ok: true
					})
				);
			})
	);
	URL.createObjectURL = jest.fn(() => `blob:${fetched.length}`);
	// jsdom implements no media playback; the probe's teardown would log per test.
	jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
	jest.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined);
	window.requestAnimationFrame = (cb: FrameRequestCallback) =>
		window.setTimeout(() => cb(0), 0);
});

/** Each start of the story: `false` = goes on, `true` = from the top. */
const started: boolean[] = [];

/** As `runtime/index.ts` does it, with a first render the moment the story starts. */
function init(): void {
	preloadArt();
	onStoryStart(restart => {
		started.push(restart);
		document.querySelector('article')!.innerHTML = '<div>story</div>';
	});
}

async function firstArt(): Promise<void> {
	await release('hall');
	await release('theme');
	await release('mira-idle');
}

/** The start screen, its art down. */
async function toHome(): Promise<void> {
	init();
	await flush();
	await firstArt();
}

const labels = () =>
	Array.from(document.querySelectorAll('.sliders-boot__buttons button'), el =>
		el.textContent!.replace(/^\W+/, '')
	);
const click = (name: string) =>
	Array.from(document.querySelectorAll<HTMLElement>('.sliders-boot button'))
		.find(el => el.textContent!.includes(name))!
		.click();

/** Past the start screen. */
async function openStory(): Promise<void> {
	await toHome();
	click('Play');
	await whenRevealed();
	await flush();
}

describe('player preload', () => {
	it('fetches only the opening scene before the page shows', async () => {
		init();
		await flush();

		expect(preloading()).toBe(true);
		expect(document.querySelector('.sliders-preload')).not.toBeNull();
		expect(names()).toEqual(['hall', 'theme', 'mira-idle']);

		await release('hall');
		await release('theme');
		expect(preloading()).toBe(true);
		// Tier 1 waits for the reveal even with slots free.
		expect(names()).toEqual(['hall', 'theme', 'mira-idle']);

		await release('mira-idle');
		click('Play');
		await whenRevealed();
		expect(preloading()).toBe(false);
		expect(document.querySelector('.sliders-preload')).toBeNull();
	});

	it('then fetches the rest nearest first', async () => {
		await openStory();

		expect(names().slice(3)).toEqual(['forest', 'lamp', 'secret', 'cave', 'unused']);
	});

	it('moves art a stage asks for to the front', async () => {
		preloadArt();
		await flush();

		const cave = routed.source!('https://art.test/cave', 'cave');

		await flush();
		expect(names()).toEqual(['hall', 'theme', 'mira-idle', 'cave']);
		await release('cave');
		await expect(cave).resolves.toMatch(/^blob:/);
	});

	it('holds a click until its passage art is down, blocking every other link', async () => {
		await openStory();
		await release('forest');
		await release('lamp');

		const orphan = document.createElement('passage-link');
		const other = document.createElement('passage-link');
		const went: string[] = [];

		orphan.setAttribute('to', 'Orphan');
		other.setAttribute('to', 'A');
		orphan.addEventListener('click', () => went.push('Orphan'));
		other.addEventListener('click', () => went.push('A'));
		document.body.append(orphan, other);

		expect(pendingFor('Orphan')).toEqual(['https://art.test/secret']);
		expect(pendingFor('A')).toEqual([]);

		orphan.click();
		expect(went).toEqual([]);
		expect(document.documentElement.classList.contains('sliders-nav-wait')).toBe(true);
		expect(orphan.classList.contains('sliders-link-loading')).toBe(true);
		expect(orphan.getAttribute('aria-busy')).toBe('true');

		other.click();
		expect(went).toEqual([]);

		await release('secret');
		expect(went).toEqual(['Orphan']);
		expect(document.documentElement.classList.contains('sliders-nav-wait')).toBe(false);
		expect(orphan.classList.contains('sliders-link-loading')).toBe(false);

		other.click();
		expect(went).toEqual(['Orphan', 'A']);
	});

	it('goes straight through when the art is already down', async () => {
		await openStory();
		await release('forest');

		const link = document.createElement('passage-link');
		let went = 0;

		link.setAttribute('to', 'A');
		link.addEventListener('click', () => went++);
		document.body.append(link);
		link.click();
		expect(went).toBe(1);
	});

	describe('cover', () => {
		function mountCover(at?: number) {
			const cover = document.createElement('div');

			cover.className = 'sliders-cover';

			if (at !== undefined) {
				cover.dataset.at = String(at);
			}

			document.body.append(cover);
			return cover;
		}

		it('never holds the story back when it has not painted', async () => {
			const cover = mountCover();

			await openStory();
			expect(preloading()).toBe(false);
			expect(cover.isConnected).toBe(false);
		});

		it('stays up under the bar until the reveal, then fades', async () => {
			const cover = mountCover(performance.now() - 60000);

			await toHome();
			expect(preloading()).toBe(true);
			expect(cover.classList.contains('sliders-cover--out')).toBe(false);
			click('Play');
			await whenRevealed();
			expect(cover.classList.contains('sliders-cover--out')).toBe(true);
		});
	});

	describe('start screen', () => {
		const flags = () => document.querySelector('.sliders-languages');

		it('holds the story until Play, also where the browser allows sound', async () => {
			await toHome();
			expect(labels()).toEqual(['Play']);

			// Neither time, nor a press beside the button, nor a key.
			document.body.click();
			document.dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowRight'}));
			await flush();
			expect(started).toEqual([]);
			expect(storyHeld()).toBe(true);
			expect(preloading()).toBe(true);
			expect(document.querySelector('article')!.childElementCount).toBe(0);
			expect(names()).toEqual(['hall', 'theme', 'mira-idle']);

			click('Play');
			await whenRevealed();
			expect(started).toEqual([false]);
			expect(preloading()).toBe(false);
			expect(document.documentElement.classList.contains('sliders-home')).toBe(false);
			expect(autoplayAllowed()).toBe(true);
			expect(document.querySelector('.sliders-boot')).toBeNull();
		});

		it('has a speaker when the story has sound: on, a press mutes, kept for the tab', async () => {
			const speaker = () =>
				document.querySelector<HTMLElement>('.sliders-boot__sound')!;

			init();
			await flush();
			expect(speaker()).toBeNull();
			await firstArt();
			expect(speaker().textContent).toBe('Turn sounds on for the full experience');
			expect(speaker().getAttribute('aria-pressed')).toBe('true');
			expect(muted()).toBe(false);
			speaker().click();
			expect(speaker().getAttribute('aria-pressed')).toBe('false');
			expect(muted()).toBe(true);
			// Not a start.
			expect(started).toEqual([]);
			// A reload.
			resetSoundSwitch();
			expect(muted()).toBe(true);
			speaker().click();
			expect(muted()).toBe(false);
			resetSoundSwitch();
			expect(muted()).toBe(false);
		});

		it('is busy while the art loads', async () => {
			init();
			await flush();
			expect(labels()).toEqual(['Loading…']);
			expect(
				document.querySelector<HTMLButtonElement>('.sliders-boot__play')?.disabled
			).toBe(true);
		});

		it('has the flags of a translated story', async () => {
			Object.assign(lang, {codes: ['en', 'ko']});
			init();
			expect(flags()).not.toBeNull();
			await flush();
			await firstArt();
			click('Play');
			await whenRevealed();
			expect(flags()).toBeNull();
		});

		it('offers a reader with a saved place the way back', async () => {
			mockSaved.state = 'progress';
			await toHome();
			expect(labels()).toEqual(['Continue', 'Restart']);

			const arrows = () =>
				document.querySelector<HTMLElement>('.sliders-boot__arrows')!;
			const hint = () =>
				document.querySelector('.sliders-boot__hint:not(.sliders-boot__arrows)');

			expect(arrows().textContent).toBe('Press ← → to move between slides');
			expect(arrows().querySelectorAll('kbd')).toHaveLength(2);
			expect(arrows().hidden).toBe(false);
			expect(hint()?.textContent).toBe(
				'Press Tab for the controls'
			);

			const esc = () => document.querySelector<HTMLElement>('.sliders-boot__esc')!;
			const hand = () => document.querySelector('.sliders-boot__hand p');

			expect(esc().textContent).toBe('Press Esc to toggle this screen');
			expect(esc().hidden).toBe(false);
			expect(hand()?.textContent).toBe(
				'When you see this, you can use the → right arrow key or click anywhere to continue!'
			);
			// The same line on a phone: `touch.ts`.
			window.matchMedia = (() => ({
				matches: true
			})) as unknown as typeof window.matchMedia;
			window.dispatchEvent(new Event('sliders-language'));
			expect(hint()?.textContent).toBe(
				'Tap ⋯ for the controls'
			);
			expect(arrows().hidden).toBe(true);
			expect(esc().hidden).toBe(true);
			expect(hand()?.textContent).toBe(
				'When you see this, tap anywhere to continue!'
			);
			delete (window as Partial<Window>).matchMedia;
			expect(started).toEqual([]);
			click('Continue');
			await whenRevealed();
			expect(preloading()).toBe(false);
			expect(started).toEqual([false]);
		});

		it('explains the hand, not in a story that has none', async () => {
			await toHome();
			expect(
				document.querySelector('.sliders-boot__hand .sliders-wait-cue-icon')
			).not.toBeNull();
			click('Play');
			await whenRevealed();
			mockSaved.hand = false;
			void goHome();
			expect(document.querySelector('.sliders-boot')).not.toBeNull();
			expect(document.querySelector('.sliders-boot__hand')).toBeNull();
		});

		it('Restart waits for the art of the first passage, then starts from the top', async () => {
			mockSaved.state = 'progress';
			mockAt = 'Orphan';
			init();
			await flush();
			await release('secret');
			click('Restart');
			await flush();
			expect(started).toEqual([]);
			expect(preloading()).toBe(true);
			await firstArt();
			await whenRevealed();
			expect(started).toEqual([true]);
			expect(preloading()).toBe(false);
		});

		it('offers Play when the save leads nowhere', async () => {
			mockSaved.state = 'stale';
			await toHome();
			expect(labels()).toEqual(['Play']);
		});

		it('is skipped by a load that is a restart', async () => {
			noteRestart();
			await toHome();
			await whenRevealed();
			expect(started).toEqual([false]);
			expect(preloading()).toBe(false);
			// Once: the next load asks again.
			await flush();
			document.body.innerHTML = '<div id="page"><article></article></div>';
			init();
			await flush();
			expect(storyHeld()).toBe(true);
		});

		it('still asks after a restart where the browser blocks sound', async () => {
			setAutoplayPolicy('allowed-muted');
			noteRestart();
			await toHome();
			expect(labels()).toEqual(['Play']);
			expect(started).toEqual([]);
		});

		it('asks after a restart when the probe itself throws', async () => {
			setAutoplayPolicy(undefined);
			jest.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => {
				throw new DOMException('nope', 'NotAllowedError');
			});
			noteRestart();
			await toHome();
			expect(labels()).toEqual(['Play']);
		});

		it('is there in a test play as well, with Continue after a reload', async () => {
			mockSaved.testing = true;
			await toHome();
			expect(labels()).toEqual(['Play']);
			expect(started).toEqual([]);
			click('Play');
			await whenRevealed();
			mockSaved.progress = true;
			void goHome();
			expect(labels()).toEqual(['Continue', 'Restart']);
			click('Continue');
			await flush();

			document.body.innerHTML = '<div id="page"><article></article></div>';
			mockSaved.state = 'progress';
			init();
			await flush();
			await firstArt();
			expect(labels()).toEqual(['Continue', 'Restart']);
		});

		it('Home holds the stage, Continue lets it go on, nothing is fetched', async () => {
			await openStory();

			const before = fetched.length;
			const stage = Object.assign(document.createElement('sliders-stage'), {
				canStepBack: () => false,
				resume: jest.fn(),
				suspend: jest.fn()
			});

			document.body.append(stage);
			mockSaved.progress = true;
			void goHome();
			expect(preloading()).toBe(true);
			expect(stage.suspend).toHaveBeenCalledTimes(1);
			expect(labels()).toEqual(['Continue', 'Restart']);
			void goHome();
			expect(document.querySelectorAll('.sliders-boot')).toHaveLength(1);
			click('Continue');
			await flush();
			expect(preloading()).toBe(false);
			expect(stage.resume).toHaveBeenCalledTimes(1);
			expect(mockSaved.reset).toBe(0);
			expect(fetched).toHaveLength(before);
		});

		it('starts again what it stopped, not what ended behind it', async () => {
			await openStory();

			const loop = () => {
				const one = {pause: jest.fn(), play: jest.fn(), playState: 'running'};

				one.pause.mockImplementation(() => {
					one.playState = 'paused';
				});
				return one;
			};
			const going = loop();
			const ended = loop();
			const doc = document as unknown as {getAnimations?: () => unknown[]};

			doc.getAnimations = () => [going, ended];
			void goHome();
			delete doc.getAnimations;
			ended.playState = 'idle';
			click('Play');
			await flush();
			expect(going.play).toHaveBeenCalledTimes(1);
			expect(ended.play).not.toHaveBeenCalled();
		});

		it('Home from the very start offers Play', async () => {
			await openStory();
			void goHome();
			expect(labels()).toEqual(['Play']);
			click('Play');
			await flush();
			expect(preloading()).toBe(false);
		});
	});
});
