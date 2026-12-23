/**
 * `sizing: manual` and `tail:` — the two keys a hand-composed bubble is made of.
 *
 * jsdom lays nothing out, so `offsetWidth` is 0 everywhere and the AUTO path cannot be
 * measured here. That is fine: what these keys change is what the layer WRITES — an inline
 * width and height from the author's fractions, a tail aimed at a stage point rather than
 * at the speaker, and the anchor data the scene editor's cross is drawn from.
 */

import {DialogueLayer, tailPoint} from '../dialogue';
import type {MeasuringRenderer} from '../dialogue';

const BOX = {left: 0, top: 0, width: 1600, height: 900};

function setup(measure: MeasuringRenderer['measure'] = () => ({x: 400, y: 300})) {
	const mount = document.createElement('div');

	Object.defineProperty(mount, 'clientWidth', {value: 1600, configurable: true});
	Object.defineProperty(mount, 'clientHeight', {value: 900, configurable: true});
	document.body.appendChild(mount);

	const dialogue = new DialogueLayer();

	dialogue.mount(mount, {measure, stageBox: () => BOX});

	return {mount, dialogue};
}

afterEach(() => document.body.replaceChildren());

describe('tailPoint', () => {
	it('is nothing when the author named no tail', () => {
		expect(tailPoint(undefined, BOX)).toBeUndefined();
		expect(tailPoint({at: {x: 0.5, y: 0.5}}, BOX)).toBeUndefined();
	});

	it('reads the point as fractions of the stage box', () => {
		expect(tailPoint({tail: {x: 0.25, y: 0.5}}, BOX)).toEqual({x: 400, y: 450});
	});

	it('does NOT clamp, so a tail may reach past the frame', () => {
		expect(tailPoint({tail: {x: 1.5, y: -0.5}}, BOX)).toEqual({
			x: 2400,
			y: -450
		});
	});
});

describe('sizing: manual', () => {
	it('states the box in stage fractions, exactly like absolute', () => {
		const {mount, dialogue} = setup();

		dialogue.say('mira', 'Hello.', {
			style: {sizing: 'manual', w: 0.25, h: 0.2}
		});

		const bubble = mount.querySelector('.sliders-bubble') as HTMLElement;

		expect(bubble.style.width).toBe('400px');
		expect(bubble.style.height).toBe('180px');
		expect(bubble.dataset.sizing).toBe('manual');
	});

	it('leaves the type alone, where absolute fits it to the box', () => {
		const {mount, dialogue} = setup();

		dialogue.say('mira', 'Hello.', {style: {sizing: 'absolute', w: 0.25, h: 0.2}});

		const body = mount.querySelector('.sliders-bubble-body') as HTMLElement;

		expect(body.style.fontSize).not.toBe('');

		dialogue.say('mira', 'Hello.', {style: {sizing: 'manual', w: 0.25, h: 0.2}});

		expect(
			(mount.querySelector('.sliders-bubble-body') as HTMLElement).style.fontSize
		).toBe('');
	});

	it('falls back to the panel default when a side is missing', () => {
		const {mount, dialogue} = setup();

		dialogue.say('mira', 'Hello.', {style: {sizing: 'manual'}});

		const bubble = mount.querySelector('.sliders-bubble') as HTMLElement;

		expect(bubble.style.width).toBe('800px');
		expect(bubble.style.height).toBe('180px');
	});

	it('gives a narration box a height as well, which auto never does', () => {
		const {mount, dialogue} = setup();

		dialogue.setBox('Later.', {sizing: 'manual', w: 0.5, h: 0.3});

		const box = mount.querySelector('.sliders-box') as HTMLElement;

		expect(box.style.width).toBe('800px');
		expect(box.style.height).toBe('270px');

		dialogue.setBox('Later.', {w: 0.5});

		expect((mount.querySelector('.sliders-box') as HTMLElement).style.height).toBe(
			''
		);
	});
});

describe('align: / valign:', () => {
	it('lands on the bubble as data attributes the stylesheet paints', () => {
		const {mount, dialogue} = setup();

		dialogue.say('mira', 'Hello.', {
			style: {sizing: 'manual', align: 'right', valign: 'bottom'}
		});

		const bubble = mount.querySelector('.sliders-bubble') as HTMLElement;

		expect(bubble.dataset.align).toBe('right');
		expect(bubble.dataset.valign).toBe('bottom');

		dialogue.say('mira', 'Hello.', {style: {sizing: 'manual'}});

		expect(bubble.dataset.align).toBeUndefined();
		expect(bubble.dataset.valign).toBeUndefined();
	});

	it('reaches a narration box too', () => {
		const {mount, dialogue} = setup();

		dialogue.setBox('Later.', {
			sizing: 'manual',
			h: 0.3,
			align: 'centre',
			valign: 'middle'
		});

		const box = mount.querySelector('.sliders-box') as HTMLElement;

		expect(box.dataset.align).toBe('centre');
		expect(box.dataset.valign).toBe('middle');
	});
});

describe('enter:', () => {
	it('fades in by default, once', () => {
		const {mount, dialogue} = setup();

		dialogue.say('mira', 'Hello.');

		const bubble = mount.querySelector('.sliders-bubble') as HTMLElement;

		expect(bubble.dataset.enter).toBe('fade');
		expect(bubble.style.getPropertyValue('--sliders-enter-dur')).toBe('0.2s');

		// Same speaker, next line: the bubble stays, nothing replays.
		dialogue.say('mira', 'Again.', {style: {enter: 'pop'}});
		expect(bubble.dataset.enter).toBe('fade');
	});

	it('takes the named animation and length', () => {
		const {mount, dialogue} = setup();

		dialogue.say('mira', 'Boo!', {style: {enter: 'pop', enterDur: 0.5}});

		const bubble = mount.querySelector('.sliders-bubble') as HTMLElement;

		expect(bubble.dataset.enter).toBe('pop');
		expect(bubble.style.getPropertyValue('--sliders-enter-dur')).toBe('0.5s');
	});

	it('none and 0 are instant', () => {
		const {mount, dialogue} = setup();

		dialogue.say('mira', 'Hi.', {style: {enter: 'none'}});
		expect(
			(mount.querySelector('.sliders-bubble') as HTMLElement).dataset.enter
		).toBeUndefined();

		dialogue.setBox('Later.', {enterDur: 0});
		expect(
			(mount.querySelector('.sliders-box') as HTMLElement).dataset.enter
		).toBeUndefined();
	});

	it('appear never glides: new bubble, kept bubble, and back', () => {
		const {mount, dialogue} = setup();
		const now = () =>
			(mount.querySelector('.sliders-bubble') as HTMLElement).dataset;

		dialogue.say('mira', 'Hi.', {style: {enter: 'appear'}});
		expect(now().still).toBe('true');
		expect(now().enter).toBeUndefined();

		// The next line asks for the usual: glide back on, no enter replay.
		dialogue.say('mira', 'Again.');
		expect(now().still).toBeUndefined();
		expect(now().enter).toBeUndefined();

		dialogue.say('mira', 'And here.', {style: {enter: 'appear'}});
		expect(now().still).toBe('true');
	});

	it('appear cuts a fade still running on the kept bubble', () => {
		const {mount, dialogue} = setup();

		dialogue.say('mira', 'Hi.');
		dialogue.say('mira', 'Now.', {style: {enter: 'appear'}});
		expect(
			(mount.querySelector('.sliders-bubble') as HTMLElement).dataset.enter
		).toBeUndefined();
	});

	it('the others still glide, none too: old stories play as before', () => {
		const {mount, dialogue} = setup();

		for (const enter of [undefined, 'fade', 'none', 'pop'] as const) {
			dialogue.clear();
			dialogue.say('mira', 'Hi.', {style: enter && {enter}});
			expect(
				(mount.querySelector('.sliders-bubble') as HTMLElement).dataset.still
			).toBeUndefined();
		}
	});
});

describe('leave: and the steady entrances', () => {
	const all = (mount: HTMLElement) => [
		...mount.querySelectorAll<HTMLElement>('.sliders-bubble')
	];
	const words = (mount: HTMLElement) => all(mount).map(el => el.textContent);
	const FADES = {enter: 'dissolve', enterDur: 1, leave: 'fade', leaveDur: 0.5} as const;

	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());

	it('without them nothing changes: one bubble per speaker, gone at once', () => {
		const {mount, dialogue} = setup();

		for (const enter of [undefined, 'fade', 'appear', 'none', 'pop', 'rise', 'drop', 'zoom'] as const) {
			dialogue.say('mira', 'One.', {style: enter && {enter}});

			const el = all(mount)[0];

			dialogue.say('mira', 'Two.', {style: enter && {enter}});
			expect(all(mount)).toEqual([el]);
			expect(el.style.transformOrigin).toBe('');
			dialogue.setBubbles([]);
			expect(all(mount)).toEqual([]);
		}
	});

	it('goes in its own time, and is not said any more meanwhile', () => {
		const {mount, dialogue} = setup();

		dialogue.say('mira', 'One.', {style: FADES});
		expect(all(mount)[0].dataset).toMatchObject({enter: 'dissolve', still: 'true'});
		expect(all(mount)[0].style.getPropertyValue('--sliders-enter-dur')).toBe('1s');

		dialogue.setBubbles([]);
		expect(all(mount)[0].dataset.leave).toBe('fade');
		expect(all(mount)[0].dataset.enter).toBeUndefined();
		expect(all(mount)[0].getAttribute('aria-hidden')).toBe('true');
		// A late start is not cut short: its own end counts, not the clock.
		jest.advanceTimersByTime(700);
		expect(all(mount)).toHaveLength(1);
		all(mount)[0].firstElementChild!.dispatchEvent(new Event('animationend', {bubbles: true}));
		expect(all(mount)).toHaveLength(1);
		all(mount)[0].dispatchEvent(new Event('animationend', {bubbles: true}));
		expect(all(mount)).toHaveLength(0);
		expect(jest.getTimerCount()).toBe(0);
	});

	it('goes even where no animation ever ends', () => {
		const {mount, dialogue} = setup();

		dialogue.say('mira', 'One.', {style: FADES});
		dialogue.setBubbles([]);
		jest.advanceTimersByTime(1500);
		expect(all(mount)).toHaveLength(0);
	});

	it('other words: the old one goes while the new one comes. Same words: nothing', () => {
		const {mount, dialogue} = setup();

		dialogue.say('mira', 'One.', {style: FADES});

		const el = all(mount)[0];

		dialogue.say('mira', 'One.', {style: FADES});
		expect(all(mount)).toEqual([el]);
		expect(el.dataset.leave).toBeUndefined();

		dialogue.say('mira', 'Two.', {style: FADES});
		expect(words(mount)).toEqual(['One.', 'Two.']);
		expect(all(mount).map(e => e.dataset.leave)).toEqual(['fade', undefined]);
		expect(all(mount)[1].dataset.enter).toBe('dissolve');
		jest.advanceTimersByTime(1500);
		expect(words(mount)).toEqual(['Two.']);
	});

	it('flies a whole stage, and grows about its own middle', () => {
		const {mount, dialogue} = setup();

		dialogue.say('mira', 'One.', {
			style: {enter: 'fly-left', sizing: 'manual', w: 0.25, h: 0.2, at: {x: 0.5, y: 0.5}}
		});

		const {style} = all(mount)[0];

		expect(style.getPropertyValue('--sliders-fly-x')).toBe('1600px');
		expect(style.transformOrigin).toBe('800px 450px');
	});

	it('a jump, clear and destroy leave nothing behind', () => {
		const {mount, dialogue} = setup();

		dialogue.say('mira', 'One.', {style: FADES});
		dialogue.say('mira', 'Two.', {style: FADES});
		dialogue.setBubbles([{who: 'mira', text: 'Three.', style: FADES}], {snap: true});
		expect(words(mount)).toEqual(['Three.']);
		expect(all(mount)[0].dataset.enter).toBeUndefined();

		dialogue.setBubbles([]);
		dialogue.clear();
		expect(all(mount)).toHaveLength(0);

		dialogue.say('mira', 'One.', {style: FADES});
		dialogue.setBubbles([]);
		dialogue.destroy();
		expect(jest.getTimerCount()).toBe(0);
	});
});

describe('tail:', () => {
	it('aims the tail at the stage point instead of at the speaker', () => {
		const {mount, dialogue} = setup(() => ({x: 1500, y: 800}));

		// Pinned top left, speaker bottom right: the tail would lean down-right.
		dialogue.say('mira', 'Over there.', {
			style: {at: {x: 0.2, y: 0.2}, tail: {x: 0.2, y: 0.02}}
		});

		const bubble = mount.querySelector('.sliders-bubble') as HTMLElement;

		// The named point is ABOVE the bubble, so the bubble is below it.
		expect(bubble.dataset.side).toBe('below');
	});

	it('is ignored by a detached bubble, which grows no tail at all', () => {
		const {mount, dialogue} = setup(() => ({x: 1500, y: 800}));

		dialogue.say('mira', 'Nowhere.', {
			style: {anchor: 'scene', tail: {x: 0.9, y: 0.9}}
		});

		const bubble = mount.querySelector('.sliders-bubble') as HTMLElement;

		expect(bubble.dataset.anchored).toBe('false');
		expect(bubble.dataset.anchorX).toBeUndefined();
	});

	it('publishes the anchor from the bubble own top left, for the editor cross', () => {
		const {mount, dialogue} = setup(() => ({x: 1500, y: 800}));

		dialogue.say('mira', 'Here.', {
			style: {at: {x: 0.5, y: 0.5}, sizing: 'manual', w: 0.25, h: 0.2}
		});

		const bubble = mount.querySelector('.sliders-bubble') as HTMLElement;

		// Centre of a 1600x900 box, box 400x180: top left is (600, 360).
		expect(bubble.dataset.anchorX).toBe('900');
		expect(bubble.dataset.anchorY).toBe('440');
	});

	it('moves the published anchor when tail: names a different point', () => {
		const {mount, dialogue} = setup(() => ({x: 1500, y: 800}));

		dialogue.say('mira', 'Here.', {
			style: {
				at: {x: 0.5, y: 0.5},
				h: 0.2,
				sizing: 'manual',
				tail: {x: 0, y: 0},
				w: 0.25
			}
		});

		const bubble = mount.querySelector('.sliders-bubble') as HTMLElement;

		expect(bubble.dataset.anchorX).toBe('-600');
		expect(bubble.dataset.anchorY).toBe('-360');
	});

	it('clears the anchor when the speaker is not on stage', () => {
		const {mount, dialogue} = setup(() => null);

		dialogue.say('mira', 'Nobody here.');

		const bubble = mount.querySelector('.sliders-bubble') as HTMLElement;

		expect(bubble.dataset.anchorX).toBeUndefined();
	});
});
