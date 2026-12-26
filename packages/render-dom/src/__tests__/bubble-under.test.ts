/** `under:` — a bubble beneath an entity. jsdom draws nothing: z and DOM order are the proof. */

import type {Stage, StageEntity} from '@sliders/scene-types';
import {DialogueLayer} from '../dialogue';
import {DomRenderer} from '../dom-renderer';
import {createStubResolver} from '../stub-resolver';

const entity = (id: string, z: number): StageEntity => ({
	at: {x: 0, y: 0},
	flip: false,
	id,
	kind: 'prop',
	opacity: 1,
	ref: id,
	scale: 1,
	z
});
const stage = (...entities: StageEntity[]): Stage => ({
	camera: {at: {x: 0, y: 0}, zoom: 1},
	entities: Object.fromEntries(entities.map(e => [e.id, e])),
	fx: []
});

async function setup() {
	const mount = document.createElement('div');

	Object.defineProperty(mount, 'clientWidth', {value: 1600});
	Object.defineProperty(mount, 'clientHeight', {value: 1000});
	document.body.appendChild(mount);

	const renderer = new DomRenderer();
	const dialogue = new DialogueLayer();

	await renderer.mount(mount, createStubResolver());
	dialogue.mount(mount, renderer);
	await renderer.apply(stage(entity('back', 0), entity('art', 1), entity('black', 2)));

	const bubble = () => mount.querySelector('.sliders-bubble') as HTMLElement;
	const z = (id: string) => (mount.querySelector(`[data-entity-id='${id}']`) as HTMLElement).style.zIndex;

	return {bubble, dialogue, mount, renderer, z};
}

afterEach(() => document.body.replaceChildren());

describe('bubble under:', () => {
	it('sits over what is below the entity and beneath the entity', async () => {
		const {bubble, dialogue, mount, z} = await setup();

		dialogue.say('mira', 'Hi.', {style: {under: 'black'}});

		const host = bubble().parentElement!;

		expect(host.style.zIndex).toBe(z('black'));
		expect(Number(host.style.zIndex)).toBeGreaterThan(Number(z('art')));
		// Same z: the first in the DOM is the lower one.
		expect(
			host.compareDocumentPosition(mount.querySelector("[data-entity-id='black']")!) &
				Node.DOCUMENT_POSITION_FOLLOWING
		).toBeTruthy();
		// The letterbox is taken back: a bubble is placed in mount px.
		expect(host.style.top).toBe('-50px');
		expect(host.style.width).toBe('1600px');
	});

	it('keeps its place when the order changes', async () => {
		const {bubble, dialogue, renderer, z} = await setup();

		dialogue.say('mira', 'Hi.', {style: {under: 'black'}});
		await renderer.apply(stage(entity('back', 0), entity('black', 1), entity('art', 2)));
		expect(bubble().parentElement!.style.zIndex).toBe(z('black'));
		expect(Number(z('black'))).toBeLessThan(Number(z('art')));
	});

	it('is over everything without it, or when nobody has that name', async () => {
		const {bubble, dialogue, mount} = await setup();
		const root = mount.querySelector(':scope > .sliders-dialogue');

		dialogue.say('mira', 'Hi.');
		expect(bubble().parentElement).toBe(root);
		dialogue.say('mira', 'Hi.', {style: {under: 'nobody'}});
		expect(bubble().parentElement).toBe(root);
	});

	it('leaves nothing behind', async () => {
		const {dialogue, mount} = await setup();

		dialogue.say('mira', 'Hi.', {style: {under: 'black'}});
		dialogue.destroy();
		expect(mount.querySelector('.sliders-bubble')).toBeNull();
	});
});
