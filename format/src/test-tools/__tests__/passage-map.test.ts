import {emptyStage, type StageEntity} from '@sliders/scene-types';
import type {TestStory} from '../../runtime/sliders/test-hook';
import {PassageMap, readStory, stillPicture} from '../passage-map';

const scene = (next: string, more = '') =>
	`[scene]\nlinks: {next: ${next}}\nlinkList: {show: never}\n${more}`;
const DOOR = `props:\n  door: {ref: door, link: Help}\nbeats:\n  - wait: 1\n`;

function storyData(attributes: Record<string, string> = {startnode: '1'}) {
	const data = document.createElement('tw-storydata');
	const add = (name: string, text: string, tags = '') => {
		const passage = document.createElement('tw-passagedata');

		passage.setAttribute('pid', String(data.children.length + 1));
		passage.setAttribute('name', name);
		passage.setAttribute('tags', tags);
		passage.textContent = text;
		data.append(passage);
	};

	Object.entries(attributes).forEach(([key, value]) =>
		data.setAttribute(key, value)
	);
	add('One', scene('two', DOOR));
	add('Two', scene('"https://example.com"'));
	add('Help', scene('Two'));
	add('SlidersAssets', '{}', 'sliders-manifest');
	return data;
}

const names = (data: Element) =>
	readStory(data).rows.map(({depth, name}) => '-'.repeat(depth) + name);

describe('readStory', () => {
	it('reads the way on and the doors off it', () => {
		expect(names(storyData())).toEqual(['One', '-Help', 'Two']);
	});

	it('starts where the story does on a test from here', () => {
		expect(
			names(storyData({'data-sliders-story-start': '1', startnode: '2'}))
		).toEqual(['One', '-Help', 'Two']);
	});
});

it('stillPicture leaves nothing to press or hear', () => {
	const still = stillPicture({
		...emptyStage(),
		entities: {door: {id: 'door', link: {to: 'Help'}} as unknown as StageEntity},
		music: {main: {}} as never
	});

	expect(still.entities.door.link).toBeUndefined();
	expect(still.music).toBeUndefined();
});

describe('PassageMap', () => {
	it('lights the passage being played, and goes where it is clicked', () => {
		let current = 'One';
		const go = jest.fn();
		const story: TestStory = {
			artOf: () => Promise.resolve(),
			current: () => current,
			draw: () => () => undefined,
			go
		};
		const map = new PassageMap(story, storyData());
		const lit = () =>
			[...map.root.querySelectorAll('[aria-current]')].map(el => el.textContent);

		map.light();
		expect(lit()).toEqual(['One']);
		current = 'Two';
		window.dispatchEvent(
			new CustomEvent('state-change', {detail: {name: 'trail'}})
		);
		expect(lit()).toEqual(['Two']);
		map.root.querySelectorAll('button')[1].click();
		expect(go).toHaveBeenCalledWith('Help');
	});
});
