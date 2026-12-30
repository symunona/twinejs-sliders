/**
 * `crop:` — the entity's box is the visible part, the picture inside it is bigger and moved.
 * jsdom does no layout: the numbers written are the contract, how it looks is the browser's.
 */

import type {Stage, StageEntity, Transition} from '@sliders/scene-types';
import {DomRenderer} from '../dom-renderer';
import {createStubResolver} from '../stub-resolver';
import {RENDER_DOM_CSS} from '../styles';

const CROP = {h: 0.5, w: 0.25, x: 0.5, y: -0.25};

function stage(patch: Partial<StageEntity> = {}): Stage {
	return {
		camera: {at: {x: 0, y: 0}, zoom: 1},
		entities: {
			pic: {
				at: {x: 0, y: 0},
				flip: false,
				id: 'pic',
				kind: 'prop',
				opacity: 1,
				ref: 'pic',
				scale: 1,
				...patch
			}
		},
		fx: []
	};
}

async function mounted(first: Partial<StageEntity>) {
	const mount = document.createElement('div');

	Object.defineProperty(mount, 'clientWidth', {value: 1920});
	Object.defineProperty(mount, 'clientHeight', {value: 1080});
	document.body.appendChild(mount);

	const renderer = new DomRenderer();

	await renderer.mount(mount, createStubResolver());
	await renderer.apply(stage(first), []);

	return {
		el: mount.querySelector('[data-entity-id="pic"]') as HTMLElement,
		renderer
	};
}

const size = (el: HTMLElement) => [parseFloat(el.style.width), parseFloat(el.style.height)];
const inner = (el: HTMLElement) =>
	['x', 'y', 'w', 'h'].map(name => el.style.getPropertyValue(`--sliders-crop-${name}`));

describe('crop:', () => {
	it('makes the box the visible part and moves the picture in it', async () => {
		const {el} = await mounted({crop: CROP});

		// The stub's picture is 256 x 256.
		expect(size(el)).toEqual([64, 128]);
		expect(inner(el)).toEqual(['-200%', '50%', '400%', '200%']);
		// `at` is the box's own origin, not the file's.
		expect(el.style.transform).toContain(`translate3d(${960 - 32}px, ${540 - 128}px, 0)`);
	});

	it('is sized by scale and stretch after the crop', async () => {
		const {el} = await mounted({crop: CROP, scale: 2, stretch: {x: 1, y: 0.5}});

		expect(size(el)).toEqual([128, 128]);
		expect(inner(el)).toEqual(['-200%', '50%', '400%', '200%']);
	});

	it('leaves no mark on a picture that is whole', async () => {
		const {el, renderer} = await mounted({});

		expect(el.dataset.crop).toBeUndefined();
		await renderer.apply(stage({crop: {h: 1, w: 1, x: 0, y: 0}}), []);
		expect(el.dataset.crop).toBeUndefined();
	});

	it('goes with the beat that clears it, after its glide', async () => {
		jest.useFakeTimers();

		try {
			const {el, renderer} = await mounted({crop: CROP});
			const slow: Transition = {duration: 1, ease: 'linear', entityId: 'pic', kind: 'scale'};

			await renderer.apply(stage(), [slow]);
			expect(size(el)).toEqual([256, 256]);
			expect(inner(el)).toEqual(['0%', '0%', '100%', '100%']);
			jest.advanceTimersByTime(1000);
			expect(el.dataset.crop).toBeUndefined();
			expect(inner(el)).toEqual(['', '', '', '']);
		} finally {
			jest.useRealTimers();
		}
	});

	it('is not drawn on a fit: plane', async () => {
		const {el} = await mounted({crop: CROP, fit: 'cover'});

		expect(el.dataset.crop).toBeUndefined();
	});

	it('keeps an anchor on the same spot of the picture', async () => {
		const {renderer} = await mounted({kind: 'cast', ref: 'mira'});
		const at = renderer.measure('pic', 'mouth')!;
		const corner = renderer.outline('pic')!.corners[0];
		const [, , far] = renderer.outline('pic')!.corners;
		const cropped = await mounted({
			crop: {h: 0.5, w: 0.5, x: 0.25, y: 0},
			kind: 'cast',
			ref: 'mira'
		});
		const now = cropped.renderer.measure('pic', 'mouth')!;
		const nowCorner = cropped.renderer.outline('pic')!.corners[0];

		// Measured from the picture's own top left, which the crop has moved off the box.
		expect(now.x - nowCorner.x).toBeCloseTo(at.x - corner.x - 0.25 * (far.x - corner.x));
		expect(now.y - nowCorner.y).toBeCloseTo(at.y - corner.y);
	});

	it('clips on the art wrapper, where the glow and the pointer see it', () => {
		expect(RENDER_DOM_CSS).toMatch(
			/\.sliders-entity\[data-crop\] > \.sliders-entity-art \{\s*overflow: hidden;/
		);
	});
});
