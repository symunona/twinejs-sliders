/**
 * The four keys, against the DOM a passage actually renders.
 *
 * The stage is a test double — what a beat looks like on screen is `stage-element`'s
 * problem, and mounting a renderer here would test jsdom's layout rather than the key
 * table. What is pinned here is which of the two halves a key reaches: a beat, or a link.
 */

const store: Record<string, unknown> = {};

jest.mock('../../state', () => ({
	get: (name: string) => store[name],
	set: (name: string, value: unknown) => {
		store[name] = value;
	}
}));

// The real `restart()` reloads the window, which jsdom answers with a "not implemented"
// error rather than a navigation. What this suite can say is which key reaches it.
const mockRestart = jest.fn();

jest.mock('../../actions', () => ({restart: () => mockRestart()}));

const mockPassages: {id: number; name: string; source: string}[] = [];

jest.mock('../../story/story', () => ({ifid: () => 'IFID'}));
jest.mock('../../story', () => ({
	passages: () => mockPassages,
	passageWithId: (id: number) => mockPassages.find(p => p.id === id),
	startPassage: () => mockPassages[0]
}));

let mockPreloading = false;
let mockSound = false;

const mockHome = jest.fn();

jest.mock('../preload', () => ({
	goHome: () => mockHome(),
	preloading: () => mockPreloading,
	storyHasSound: () => mockSound
}));

const mockFlags = {on: false};

jest.mock('../language', () => ({
	LANGUAGE_EVENT: 'sliders-language',
	language: () => 'en',
	languageRow: () => {
		if (!mockFlags.on) {
			return undefined;
		}

		const nav = document.createElement('nav');

		nav.innerHTML = '<a href="#en">en</a><a href="#ko">ko</a>';
		return nav;
	}
}));

import {clearResume, resumeAtEnd} from '../history';
import {closeControls, initControlsButton} from '../controls';
import {initKeyboard} from '../keyboard';
import {muted} from '../config';

/**
 * A stage that only answers the three questions the keyboard asks.
 *
 * Not a subclass of the real one, and deliberately: importing `stage-element` here would
 * drag the renderer, the asset resolver and half of Chapbook into this suite to test a
 * key table. The keyboard finds a stage by those three methods, so a double that has them
 * IS a stage as far as this file is concerned — and if that contract is ever renamed on
 * one side, the suite that mounts a real scene is the one that says so.
 */
class TestStage extends HTMLElement {
	more = true;
	advanced = 0;
	steppedBack = 0;
	/** What `stepBack` answers: `false` means "I am at my first beat". */
	backs = false;
	/** What `goOn` answers: does the scene itself have exactly one way out? */
	sole = false;
	wentOn = 0;

	canAdvance() {
		return this.more;
	}

	advance() {
		this.advanced++;
	}

	goOn() {
		if (this.more || !this.sole) {
			return false;
		}

		this.wentOn++;
		return true;
	}

	canGoOn() {
		return !this.more && this.sole;
	}

	canStepBack() {
		return this.backs;
	}

	stepBack() {
		this.steppedBack++;
		return this.backs;
	}
}

customElements.define('sliders-stage', TestStage);
initKeyboard();

function passage(html: string): HTMLElement {
	document.body.innerHTML = `<article>${html}</article>`;
	return document.body.querySelector('article') as HTMLElement;
}

function stage(): TestStage {
	return document.querySelector('sliders-stage') as TestStage;
}

function press(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
	const event = new KeyboardEvent('keydown', {
		bubbles: true,
		cancelable: true,
		key,
		...init
	});

	(document.activeElement ?? document.body).dispatchEvent(event);
	return event;
}

function link(name: string) {
	return `<passage-link class="link" to="${name}" tabindex="0">${name}</passage-link>`;
}

beforeEach(() => {
	clearResume();
	closeControls();
	mockFlags.on = false;
	delete store['config.testing'];
	mockHome.mockClear();
	mockRestart.mockClear();
	store.trail = ['Start', 'Hall'];
	mockPassages.length = 0;
	document.body.innerHTML = '';
});

describe('right arrow', () => {
	it('plays the next beat while the scene has one', () => {
		passage('<sliders-stage></sliders-stage>' + link('Cellar'));

		expect(press('ArrowRight').defaultPrevented).toBe(true);
		expect(stage().advanced).toBe(1);
	});

	// The scene's own ending comes first, even when the way out is unambiguous: Right past
	// the last line is what turns the page, and skipping to it would eat that line.
	it('turns the page once the beats are done and there is one way out', () => {
		passage('<sliders-stage></sliders-stage>' + link('Cellar'));
		stage().more = false;
		const click = jest.fn();

		document.querySelector('passage-link')!.addEventListener('click', click);
		expect(press('ArrowRight').defaultPrevented).toBe(true);
		expect(click).toHaveBeenCalled();
	});

	it('does nothing when the reader has a choice to make', () => {
		passage(
			'<sliders-stage></sliders-stage>' + link('Cellar') + link('Garden')
		);
		stage().more = false;

		expect(press('ArrowRight').defaultPrevented).toBe(false);
	});

	it('ignores links the stage is still holding back', () => {
		passage(
			'<sliders-stage></sliders-stage>' +
				`<div class="fork" data-pending>${link('Cellar')}</div>`
		);
		stage().more = false;
		const click = jest.fn();

		document.querySelector('passage-link')!.addEventListener('click', click);
		press('ArrowRight');
		expect(click).not.toHaveBeenCalled();
	});

	// A slide deck: `linkList: {show: never}`, so the way out is not in the DOM at all.
	it('takes the way out of a scene that draws no link', () => {
		passage('<sliders-stage></sliders-stage>');
		stage().more = false;
		stage().sole = true;

		expect(press('ArrowRight').defaultPrevented).toBe(true);
		expect(stage().wentOn).toBe(1);
	});

	it('works in a passage with no scene at all', () => {
		passage(`<p>Just prose. ${link('Cellar')}</p>`);
		const click = jest.fn();

		document.querySelector('passage-link')!.addEventListener('click', click);
		press('ArrowRight');
		expect(click).toHaveBeenCalled();
	});
});

describe('left arrow', () => {
	it('asks the scene for the previous line first', () => {
		passage('<sliders-stage></sliders-stage>');
		stage().backs = true;

		expect(press('ArrowLeft').defaultPrevented).toBe(true);
		expect(stage().steppedBack).toBe(1);
		expect(store.trail).toEqual(['Start', 'Hall']);
	});

	it('leaves the passage when the scene has no line behind it', () => {
		passage('<sliders-stage></sliders-stage>');
		stage().backs = false;

		expect(press('ArrowLeft').defaultPrevented).toBe(true);
		expect(store.trail).toEqual(['Start']);
	});

	it('leaves the passage from prose, where there is no scene to ask', () => {
		passage('<p>Just prose.</p>');

		expect(press('ArrowLeft').defaultPrevented).toBe(true);
		expect(store.trail).toEqual(['Start']);
	});

	it('leaves the browser its own gesture at the start of the story', () => {
		store.trail = ['Start'];
		passage('<p>Just prose.</p>');

		expect(press('ArrowLeft').defaultPrevented).toBe(false);
	});
});

describe('left arrow with nothing behind on the trail', () => {
	const deck = () => {
		mockPassages.push(
			{id: 1, name: 'One', source: '[scene]\nlinks: {next: Two}\n'},
			{id: 2, name: 'Two', source: '[scene]\nlinks: {next: Three}\n'},
			{id: 3, name: 'Three', source: '[[Again->One]]'}
		);
		passage('<p>Slide</p>');
	};

	it('goes to the only passage that links here, opened at its end', () => {
		deck();
		store.trail = ['Two'];

		expect(press('ArrowLeft').defaultPrevented).toBe(true);
		expect(store.trail).toEqual(['One']);
		expect(resumeAtEnd('One')).toBe(true);
	});

	it('stays put when two passages lead here', () => {
		deck();
		mockPassages.push({id: 4, name: 'Side', source: '[[Two]]'});
		store.trail = ['Two'];

		expect(press('ArrowLeft').defaultPrevented).toBe(false);
		expect(store.trail).toEqual(['Two']);
	});

	it('does not walk from the start passage round to the ending', () => {
		deck();
		store.trail = ['One'];

		expect(press('ArrowLeft').defaultPrevented).toBe(false);
	});
});

describe('up and down', () => {
	it('walk the ways out, in reading order', () => {
		passage(link('Cellar') + link('Garden'));
		const [first, second] = [
			...document.querySelectorAll<HTMLElement>('passage-link')
		];

		press('ArrowDown');
		expect(document.activeElement).toBe(first);
		press('ArrowDown');
		expect(document.activeElement).toBe(second);
	});

	it('wrap, and start from the end going up', () => {
		passage(link('Cellar') + link('Garden'));
		const [first, second] = [
			...document.querySelectorAll<HTMLElement>('passage-link')
		];

		press('ArrowUp');
		expect(document.activeElement).toBe(second);
		press('ArrowUp');
		expect(document.activeElement).toBe(first);
		press('ArrowUp');
		expect(document.activeElement).toBe(second);
	});

	it('pick up a bubble link too', () => {
		passage(
			'<sliders-stage><a class="sliders-link" href="#" data-sliders-link="stay">stay</a></sliders-stage>' +
				link('Garden')
		);

		press('ArrowDown');
		expect(document.activeElement).toBe(
			document.querySelector('.sliders-link')
		);
	});
});

describe('enter', () => {
	// `<passage-link>` and the entity links listen for Enter themselves; pressing it for
	// them would navigate twice.
	it('is left to a link that is already focused', () => {
		passage(link('Cellar') + link('Garden'));
		document.querySelector<HTMLElement>('passage-link')!.focus();

		expect(press('Enter').defaultPrevented).toBe(false);
	});

	it('takes the only way out when nothing is focused', () => {
		passage(link('Cellar'));
		const click = jest.fn();

		document.querySelector('passage-link')!.addEventListener('click', click);
		expect(press('Enter').defaultPrevented).toBe(true);
		expect(click).toHaveBeenCalled();
	});
});

describe('shift+R', () => {
	it('goes to the start screen', () => {
		passage('<sliders-stage></sliders-stage>' + link('Cellar'));

		expect(press('R', {shiftKey: true}).defaultPrevented).toBe(true);
		expect(mockHome).toHaveBeenCalled();
	});

	// Shift+R reaches us as "R" on a normal layout and as "r" with caps lock on. Both are
	// the reader pressing the same two keys.
	it('does with caps lock on too', () => {
		passage('<p>Just prose.</p>');

		press('r', {shiftKey: true});
		expect(mockHome).toHaveBeenCalled();
	});

	it('leaves an unshifted R alone', () => {
		passage('<p>Just prose.</p>');

		expect(press('r').defaultPrevented).toBe(false);
		expect(mockHome).not.toHaveBeenCalled();
	});

	// Ctrl+Shift+R is the browser's hard reload, and a reader who wants that means it.
	it("leaves the browser's own reload alone", () => {
		passage('<p>Just prose.</p>');

		expect(
			press('R', {ctrlKey: true, shiftKey: true}).defaultPrevented
		).toBe(false);
		expect(mockHome).not.toHaveBeenCalled();
	});

	it('leaves a capital R being typed alone', () => {
		passage('<input type="text">');
		document.querySelector('input')!.focus();

		expect(press('R', {shiftKey: true}).defaultPrevented).toBe(false);
		expect(mockHome).not.toHaveBeenCalled();
	});

	it('goes there from a test play too', () => {
		passage('');
		store['config.testing'] = true;
		press('R', {shiftKey: true});
		expect(mockHome).toHaveBeenCalledTimes(1);
		expect(mockRestart).not.toHaveBeenCalled();
	});
});

describe('escape', () => {
	afterEach(() => {
		mockPreloading = false;
		document.querySelector('.sliders-boot')?.remove();
	});

	it('goes to the start screen, once while held down', () => {
		passage('<sliders-stage></sliders-stage>');
		expect(press('Escape').defaultPrevented).toBe(true);
		press('Escape', {repeat: true});
		expect(mockHome).toHaveBeenCalledTimes(1);
	});

	it('is the big button there, never Restart', () => {
		const go = jest.fn();
		const restart = jest.fn();
		const boot = document.createElement('div');

		passage('');
		boot.className = 'sliders-boot';
		boot.innerHTML =
			'<button class="sliders-boot__play sliders-boot__restart"></button><button class="sliders-boot__play"></button>';
		document.body.append(boot);
		boot.children[0].addEventListener('click', restart);
		boot.children[1].addEventListener('click', go);
		mockPreloading = true;
		press('Escape');
		expect(go).toHaveBeenCalledTimes(1);
		expect(restart).not.toHaveBeenCalled();
		// Still loading: nothing to press.
		(boot.children[1] as HTMLButtonElement).disabled = true;
		press('Escape');
		expect(go).toHaveBeenCalledTimes(1);
		expect(mockHome).not.toHaveBeenCalled();
	});

	it('is left alone in a text field and with a modifier', () => {
		passage('<input>');
		press('Escape', {ctrlKey: true});
		document.querySelector('input')!.focus();
		press('Escape');
		expect(mockHome).not.toHaveBeenCalled();
	});
});

describe('tab', () => {
	const row = () => document.querySelector<HTMLElement>('.sliders-controls');
	const button = (name: string) =>
		row()!.querySelector<HTMLElement>(`[aria-label="${name}"]`)!;
	const off = (name: string) => button(name).getAttribute('aria-disabled');

	it('shows the buttons and hides them again', () => {
		passage('<sliders-stage></sliders-stage>');
		expect(press('Tab').defaultPrevented).toBe(true);
		expect(row()).not.toBeNull();
		expect(press('Tab').defaultPrevented).toBe(true);
		expect(row()).toBeNull();
	});

	it('does what the arrows do, once, and greys out what leads nowhere', () => {
		store.trail = ['Start'];
		passage('<sliders-stage></sliders-stage>');
		press('Tab');
		expect(off('Back')).toBe('true');
		expect(off('Forward')).toBe('false');
		expect(document.activeElement).toBe(button('Forward'));
		button('Back').click();
		expect(stage().steppedBack).toBe(0);
		button('Forward').click();
		expect(stage().advanced).toBe(1);
	});

	it('greys Forward out while there is a choice to make', () => {
		passage('<sliders-stage></sliders-stage>' + link('Cellar') + link('Garden'));
		stage().more = false;
		press('Tab');
		expect(off('Forward')).toBe('true');
		expect(off('Back')).toBe('false');
		button('Back').click();
		expect(store.trail).toEqual(['Start']);
	});

	it('walks the row with the arrows, and turns no page meanwhile', () => {
		mockFlags.on = true;
		passage('<sliders-stage></sliders-stage>');
		press('Tab');
		press('ArrowRight');
		expect(document.activeElement).toBe(button('Forward'));
		press('ArrowRight');
		expect(document.activeElement).toBe(button('Start screen'));
		press('Enter');
		press(' ');
		expect(stage().advanced).toBe(0);
		press('ArrowRight');
		expect(document.activeElement?.textContent).toBe('en');

		const pressed = jest.fn((event: Event) => event.preventDefault());

		document.activeElement!.addEventListener('click', pressed);
		press(' ');
		expect(pressed).toHaveBeenCalledTimes(1);
	});

	it('goes home, except from a test play', () => {
		passage('');
		press('Tab');
		button('Start screen').click();
		expect(mockHome).toHaveBeenCalledTimes(1);
		closeControls();
		store['config.testing'] = true;
		press('Tab');
		button('Start screen').click();
		expect(mockHome).toHaveBeenCalledTimes(2);
	});

	it('has a speaker when the story has sound, and it mutes', () => {
		passage('<sliders-stage></sliders-stage>');
		press('Tab');
		expect(button('Turn sound off')).toBeNull();
		press('Tab');
		mockSound = true;
		press('Tab');
		button('Turn sound off').click();
		expect(muted()).toBe(true);
		expect(stage().advanced).toBe(0);
		button('Turn sound on').click();
		expect(muted()).toBe(false);
		mockSound = false;
	});

	it('gives the focus back to the link that had it', () => {
		passage(link('Cellar') + link('Garden'));
		press('ArrowDown');

		const picked = document.activeElement;

		press('Tab');
		press('Tab');
		expect(document.activeElement).toBe(picked);
	});

	it('is left alone with shift and in a text field, not in the test tools', () => {
		passage('<input>');
		expect(press('Tab', {shiftKey: true}).defaultPrevented).toBe(false);
		document.querySelector('input')!.focus();
		expect(press('Tab').defaultPrevented).toBe(false);
		document.body.insertAdjacentHTML('beforeend', '<button id="tool"></button>');
		document.querySelector<HTMLElement>('#tool')!.focus();
		expect(row()).toBeNull();
		expect(press('Tab').defaultPrevented).toBe(true);
		expect(row()).not.toBeNull();
	});
});

describe('the button on a phone', () => {
	const toggle = () =>
		document.querySelector<HTMLElement>('.sliders-controls-toggle');
	const device = (touch: boolean) => {
		window.matchMedia = (() => ({
			matches: touch
		})) as unknown as typeof window.matchMedia;
	};

	afterAll(() => {
		delete (window as Partial<Window>).matchMedia;
	});

	it('is not there with a mouse, nor in a test play', () => {
		device(false);
		initControlsButton();
		expect(toggle()).toBeNull();
	});

	it('opens and closes the same row, and says so', () => {
		passage('<sliders-stage></sliders-stage>');
		device(true);
		// A test play is no different.
		store['config.testing'] = true;
		initControlsButton();
		expect(toggle()!.getAttribute('aria-label')).toBe('Controls');
		expect(toggle()!.getAttribute('aria-expanded')).toBe('false');
		toggle()!.click();
		expect(document.querySelectorAll('.sliders-controls button')).toHaveLength(3);
		expect(toggle()!.getAttribute('aria-expanded')).toBe('true');
		expect(stage().advanced).toBe(0);
		toggle()!.click();
		expect(document.querySelector('.sliders-controls')).toBeNull();
		expect(toggle()!.getAttribute('aria-expanded')).toBe('false');
	});
});

describe('keys that are not ours', () => {
	it("leaves a modified arrow alone — that is the browser's history", () => {
		passage('<sliders-stage></sliders-stage>');

		expect(press('ArrowLeft', {altKey: true}).defaultPrevented).toBe(false);
		expect(store.trail).toEqual(['Start', 'Hall']);
	});

	it('leaves typing alone', () => {
		passage('<input type="text">');
		document.querySelector('input')!.focus();

		expect(press('ArrowLeft').defaultPrevented).toBe(false);
		expect(store.trail).toEqual(['Start', 'Hall']);
	});
});

describe('while the loading screen is up', () => {
	afterEach(() => {
		mockPreloading = false;
	});

	it('does nothing: the story behind it is not being read yet', () => {
		passage('<sliders-stage></sliders-stage>');
		mockPreloading = true;

		const event = press('ArrowRight');

		expect(stage().advanced).toBe(0);
		expect(event.defaultPrevented).toBe(false);

		mockPreloading = false;
		press('ArrowRight');
		expect(stage().advanced).toBe(1);
	});
});
