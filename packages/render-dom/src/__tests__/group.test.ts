/**
 * `group:` — several pictures inside one entity's art.
 * jsdom does no layout: the numbers written are the contract, how it looks is the browser's.
 */

import type {GroupMember, Stage, StageEntity} from '@sliders/scene-types';
import {DomRenderer} from '../dom-renderer';
import {createStubResolver} from '../stub-resolver';

const at = (x: number, y: number) => ({x, y});

function stage(patch: Partial<StageEntity>): Stage {
	return {
		camera: {at: at(0, 0), zoom: 1},
		entities: {
			quiz: {
				at: at(0, 0),
				flip: false,
				id: 'quiz',
				kind: 'prop',
				opacity: 1,
				ref: 'quiz',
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

	const el = mount.querySelector('[data-entity-id="quiz"]') as HTMLElement;

	return {
		el,
		members: () => [...el.querySelectorAll<HTMLElement>('.sliders-member')],
		mount,
		renderer
	};
}

const size = (el: HTMLElement) => [parseFloat(el.style.width), parseFloat(el.style.height)];

// The stub's picture is 256 x 256. 256 px right of the group = 256 / 960 stage units.
const TWO: GroupMember[] = [
	{at: at(0, 0), id: 'logo', ref: 'logo'},
	{at: at(256 / 960, 0), id: 'hand', ref: 'hand'}
];

describe('group:', () => {
	it('is one entity whose box goes round its pictures, in paint order', async () => {
		const {el, members, mount} = await mounted({group: TWO});

		expect(mount.querySelectorAll('[data-entity-id]')).toHaveLength(1);
		expect(size(el)[0]).toBeCloseTo(512);
		expect(size(el)[1]).toBeCloseTo(256);
		expect(members().map(m => m.dataset.memberId)).toEqual(['logo', 'hand']);
		expect(members().map(m => parseFloat(m.style.left))).toEqual([0, 50]);
		expect(members().map(m => parseFloat(m.style.width))).toEqual([50, 50]);
		expect(members().every(m => !!m.querySelector('img'))).toBe(true);
		// `sprite-fit.test.ts`: only a squeezed sprite fills its box. So does a squeezed group.
		expect(members().every(m => m.dataset.stretch !== undefined)).toBe(true);
	});

	it('grows as one: the pictures keep their share of the box', async () => {
		const {el, members, renderer} = await mounted({group: TWO});
		const [logo] = members();

		await renderer.apply(stage({group: TWO, scale: 2}), []);

		expect(size(el)[0]).toBeCloseTo(1024);
		expect(members()[0]).toBe(logo);
		expect(parseFloat(logo.style.width)).toBeCloseTo(50);
	});

	it('can start at scale 0', async () => {
		const {el, members} = await mounted({group: TWO, scale: 0});

		expect(size(el)).toEqual([0, 0]);
		expect(parseFloat(members()[1].style.left)).toBeCloseTo(50);
	});

	it('makes room for a turned picture', async () => {
		const {el} = await mounted({group: [{at: at(0, 0), id: 'a', ref: 'a', rot: 45}]});

		expect(size(el)[0]).toBeCloseTo(256 * Math.SQRT2);
	});

	it('turns, flips and fades a picture inside, the group outside', async () => {
		const {el, members} = await mounted({
			group: [{at: at(0, 0), flip: true, id: 'a', opacity: 0.5, ref: 'a', rot: 30}],
			opacity: 0.8
		});

		expect(members()[0].style.transform).toBe('rotate(30deg) scaleX(-1)');
		expect(members()[0].style.opacity).toBe('0.5');
		expect(el.style.opacity).toBe('0.8');
	});

	it('goes back and forth between a group and a picture', async () => {
		const {el, members, renderer} = await mounted({group: TWO});

		await renderer.apply(stage({group: [TWO[1]]}), []);
		expect(members().map(m => m.dataset.memberId)).toEqual(['hand']);

		await renderer.apply(stage({}), []);
		expect(members()).toEqual([]);
		expect(el.querySelectorAll('img')).toHaveLength(1);

		await renderer.apply(stage({group: TWO}), []);
		expect(members()).toHaveLength(2);
		expect(el.querySelectorAll('img')).toHaveLength(2);
	});
});
