/**
 * A change of size is one `scale()` about the origin, in a box that stands still. jsdom runs
 * no transitions, so `getAnimations` is stubbed; that it LOOKS right is the browser's to show.
 */

import type {Stage, StageEntity, Transition} from '@sliders/scene-types';
import {DomRenderer} from '../dom-renderer';
import {createStubResolver} from '../stub-resolver';

const ZOOM: Transition = {kind: 'scale', entityId: 'pic', duration: 2, ease: 'linear'};

function stage(patch: Partial<StageEntity> = {}): Stage {
	return {
		camera: {at: {x: 0, y: 0}, zoom: 1},
		entities: {
			pic: {
				id: 'pic',
				kind: 'prop',
				ref: 'pic',
				at: {x: 0, y: 0},
				flip: false,
				opacity: 1,
				scale: 1,
				...patch
			}
		},
		fx: []
	};
}

async function mounted(first: Partial<StageEntity>) {
	const mount = document.createElement('div');

	Object.defineProperty(mount, 'clientWidth', {value: 1600});
	Object.defineProperty(mount, 'clientHeight', {value: 900});
	document.body.appendChild(mount);

	const renderer = new DomRenderer();

	await renderer.mount(mount, createStubResolver());
	await renderer.apply(stage(first), []);

	const el = mount.querySelector('[data-entity-id="pic"]') as HTMLElement;
	const state = {running: false};

	el.getAnimations = () =>
		state.running ? [{transitionProperty: 'transform'} as unknown as Animation] : [];

	const end = () => {
		const event = new Event('transitionend');

		Object.assign(event, {propertyName: 'transform'});
		state.running = false;
		el.dispatchEvent(event);
	};

	return {el, end, renderer, state};
}

const size = (el: HTMLElement) => [parseFloat(el.style.width), parseFloat(el.style.height)];
const scaleOf = (el: HTMLElement) => /scale\(([^,]+), ([^)]+)\)/.exec(el.style.transform)?.slice(1).map(Number);

describe('zoom', () => {
	it('grows from nothing in a box of its full size, then drops the scale', async () => {
		const {el, end, renderer, state} = await mounted({scale: 0});

		state.running = true;
		await renderer.apply(stage(), [ZOOM]);

		const full = size(el);

		expect(full[0]).toBeGreaterThan(0);
		expect(scaleOf(el)).toEqual([1, 1]);
		expect(el.style.transitionDuration).toBe('2s');

		end();
		expect(size(el)).toEqual(full);
		expect(scaleOf(el)).toBeUndefined();
		expect(el.style.transitionDuration).toBe('0s');
	});

	it('shrinks in the old box and takes the new size at the end', async () => {
		const {el, end, renderer, state} = await mounted({});
		const full = size(el);

		state.running = true;
		await renderer.apply(stage({scale: 0.5, flip: true, rot: 30}), [ZOOM]);
		expect(size(el)).toEqual(full);
		expect(scaleOf(el)).toEqual([-0.5, 0.5]);
		expect(el.style.transform).toContain('rotate(30deg)');

		end();
		expect(size(el)).toEqual([full[0] / 2, full[1] / 2]);
		expect(el.style.transform).toContain('rotate(30deg) scaleX(-1)');
	});

	it('is left alone by the same stage applied again', async () => {
		const {el, renderer, state} = await mounted({scale: 0});

		state.running = true;
		await renderer.apply(stage(), [ZOOM]);

		const before = el.style.transform;

		await renderer.apply(stage(), []);
		expect(el.style.transform).toBe(before);
		expect(scaleOf(el)).toEqual([1, 1]);
	});

	it('snaps with no duration, and ends at once where no transition runs', async () => {
		const {el, renderer} = await mounted({scale: 0});

		await renderer.apply(stage(), []);
		expect(scaleOf(el)).toBeUndefined();

		const full = size(el);

		await renderer.apply(stage({scale: 0.5}), [ZOOM]);
		expect(size(el)).toEqual([full[0] / 2, full[1] / 2]);
		expect(scaleOf(el)).toBeUndefined();
	});
});
