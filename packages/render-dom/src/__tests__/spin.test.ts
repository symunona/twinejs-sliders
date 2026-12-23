/**
 * `spin:` on screen: the art's `rotate`, never the box's `transform`, whose transition
 * (move, zoom) an animation would stop. jsdom has no `Element.animate`, so the call is pinned.
 */

import type {Stage, StageEntity} from '@sliders/scene-types';
import {DomRenderer} from '../dom-renderer';
import {createStubResolver} from '../stub-resolver';

function makeMount(width = 1600, height = 900): HTMLElement {
	const el = document.createElement('div');

	Object.defineProperty(el, 'clientWidth', {value: width, configurable: true});
	Object.defineProperty(el, 'clientHeight', {value: height, configurable: true});
	document.body.appendChild(el);

	return el;
}

function entity(patch: Partial<StageEntity> & {id: string}): StageEntity {
	return {
		kind: 'cast',
		ref: patch.id,
		at: {x: 0, y: 0},
		flip: false,
		opacity: 1,
		scale: 1,
		...patch
	};
}

function stage(entities: StageEntity[]): Stage {
	return {
		camera: {at: {x: 0, y: 0}, zoom: 1},
		entities: Object.fromEntries(entities.map(e => [e.id, e])),
		fx: []
	};
}

async function mounted() {
	const mount = makeMount();
	const renderer = new DomRenderer();

	await renderer.mount(mount, createStubResolver());

	return {mount, renderer};
}

describe('spin:', () => {
	const animate = jest.fn();
	const running = {cancel: jest.fn(), finish: jest.fn()};
	const spin = (to: number, duration = 1) => [
		{duration, ease: 'linear', entityId: 'portal', kind: 'spin' as const, to}
	];

	beforeEach(() => {
		animate.mockReturnValue(running);
		(HTMLElement.prototype as any).animate = animate;
	});

	afterEach(() => {
		delete (HTMLElement.prototype as any).animate;
	});

	async function spun(patch: Partial<StageEntity>, to: number, duration?: number) {
		const {mount, renderer} = await mounted();
		const drawn = stage([entity({id: 'portal', kind: 'prop', ...patch})]);

		await renderer.apply(drawn);
		await renderer.apply(drawn, spin(to, duration));

		return {mount, renderer};
	}

	it('turns the art about the box origin, box transform alone', async () => {
		const {mount} = await spun({}, -1);

		expect(animate).toHaveBeenCalledTimes(1);
		expect(animate).toHaveBeenCalledWith(
			[
				{rotate: '0deg', transformOrigin: expect.stringMatching(/%/)},
				{rotate: '-360deg', transformOrigin: expect.stringMatching(/%/)}
			],
			{duration: 1000, easing: 'linear'}
		);
		expect(animate.mock.instances[0]).toBe(mount.querySelector('.sliders-entity-art'));
		expect(
			mount.querySelector<HTMLElement>('[data-entity-id=portal]')!.style.transform
		).not.toContain('rotate');
	});

	it('turns the same way on a mirrored sprite', async () => {
		await spun({flip: true}, 1);
		expect(animate.mock.calls[0][0][1]).toMatchObject({rotate: '-360deg'});
	});

	it('does nothing when snapped', async () => {
		await spun({}, 1, 0);
		expect(animate).not.toHaveBeenCalled();
	});

	it('ends with the other transitions', async () => {
		const {mount, renderer} = await spun({}, 1);

		(mount as any).getAnimations = () => [];
		renderer.finishTransitions();
		expect(running.finish).toHaveBeenCalled();
	});
});
