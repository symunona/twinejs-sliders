import {parseScene} from '@sliders/scene-schema';
import {emptyStage, type Stage, type StageEntity} from '@sliders/scene-types';
import {soleWayOut, undrawnLinks} from '../sole-way-out';

function stageWith(links: Record<string, StageEntity['link']>): Stage {
	const stage = emptyStage();

	for (const [id, link] of Object.entries(links)) {
		stage.entities[id] = {
			at: {x: 0, y: 0},
			flip: false,
			id,
			kind: 'prop',
			opacity: 1,
			ref: id,
			scale: 1,
			z: 0,
			link
		} as StageEntity;
	}

	return stage;
}

describe('soleWayOut', () => {
	it('one links: entry = that entry', () => {
		expect(soleWayOut({next: 'Slide 02'}, emptyStage())).toEqual({
			name: 'next'
		});
	});

	it('none = nothing', () => {
		expect(soleWayOut({}, emptyStage())).toBeUndefined();
	});

	it('two targets = a choice, nothing', () => {
		expect(soleWayOut({a: 'A', b: 'B'}, emptyStage())).toBeUndefined();
	});

	it('a door and an entry to the same passage are one way out', () => {
		expect(
			soleWayOut({next: 'Street'}, stageWith({door: {to: 'street'}}), name =>
				name.toLowerCase() === 'street' ? 'Street' : name
			)
		).toEqual({name: 'next'});
	});

	it('an entity link alone counts, by passage', () => {
		expect(soleWayOut({}, stageWith({door: {to: 'Cellar'}}))).toEqual({
			name: 'Cellar',
			to: 'Cellar'
		});
	});

	it('a named entity link whose entry was gated out is no way out', () => {
		expect(
			soleWayOut({}, stageWith({gate: {name: 'escape', to: 'Alley'}}))
		).toBeUndefined();
	});

	it('an entity link to another passage makes it a choice', () => {
		expect(
			soleWayOut({next: 'A'}, stageWith({door: {to: 'B'}}))
		).toBeUndefined();
	});

	it('a way on that is drawn nowhere wins over a door', () => {
		expect(
			soleWayOut({next: 'A'}, stageWith({help: {to: 'B'}}), undefined, ['next'])
		).toEqual({name: 'next'});
	});

	it('two undrawn targets are still a choice', () => {
		expect(
			soleWayOut({a: 'A', b: 'B'}, emptyStage(), undefined, ['a', 'b'])
		).toBeUndefined();
	});
});

describe('a web page is no way out', () => {
	const url = 'https://example.com/quiz';

	it('beside the way on, the click still turns the page', () => {
		expect(
			soleWayOut({next: 'Slide 02'}, stageWith({quiz: {to: url}}))
		).toEqual({name: 'next'});
	});

	it('alone, a click elsewhere goes nowhere', () => {
		expect(soleWayOut({}, stageWith({quiz: {to: url}}))).toBeUndefined();
		expect(soleWayOut({quiz: url}, emptyStage(), x => x, ['quiz'])).toBeUndefined();
	});
});

describe('undrawnLinks', () => {
	const never = {beats: [], linkList: {show: 'never' as const}};

	it('only under `show: never`', () => {
		expect(undrawnLinks({next: 'A'}, {beats: []}, [emptyStage()])).toEqual([]);
		expect(undrawnLinks({next: 'A'}, never, [emptyStage()])).toEqual(['next']);
	});

	it('not an entry an entity uses, in any state', () => {
		expect(
			undrawnLinks({next: 'A', help: 'B'}, never, [
				stageWith({door: {name: 'help', to: 'B'}}),
				emptyStage()
			])
		).toEqual(['next']);
	});

	it('not an entry a bubble uses', () => {
		expect(
			undrawnLinks(
				{next: 'A', help: 'B'},
				{...never, beats: parseScene('beats:\n  - box: "Take [[help]]"').scene.beats},
				[emptyStage()]
			)
		).toEqual(['next']);
	});
});
