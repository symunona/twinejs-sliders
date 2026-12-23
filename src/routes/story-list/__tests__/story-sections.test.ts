import type {StoryIndexEntry} from '../../../store/persistence/server/server.types';
import type {Story} from '../../../store/stories';
import {fakeStory} from '../../../test-util';
import {storySections} from '../story-sections';

const story = (name: string, group: string | undefined, day: number): Story => ({
	...fakeStory(),
	group,
	id: name,
	lastUpdate: new Date(Date.UTC(2026, 0, day)),
	name
});
const ghost = (name: string, group: string | null | undefined, day: number) =>
	({
		group,
		id: name,
		name,
		updatedAt: new Date(Date.UTC(2026, 0, day)).toISOString()
	}) as StoryIndexEntry;
const shape = (sections: ReturnType<typeof storySections>) =>
	sections.map(({group, items}) => [group, items.map(({id}) => id).join(' ')]);

describe('storySections()', () => {
	const stories = [
		story('b', 'Part 10', 1),
		story('d', undefined, 9),
		story('a', 'Part 2', 2),
		story('c', ' Part 2 ', 4)
	];
	const ghosts = [ghost('b2', 'Part 2', 3), ghost('e', null, 8), ghost('f', 'New', 1)];

	it('sorts groups by name in natural order, ungrouped last, newest first inside', () => {
		expect(shape(storySections(stories, ghosts, 'date'))).toEqual([
			['New', 'f'],
			['Part 2', 'c b2 a'],
			['Part 10', 'b'],
			['', 'd e']
		]);
	});

	it('sorts by name inside when that is picked', () => {
		expect(shape(storySections(stories, ghosts, 'name'))[1]).toEqual([
			'Part 2',
			'a b2 c'
		]);
	});

	it('keeps a checked-out story where its server tile was', () => {
		const entry = ghost('b2', 'Part 2', 3);

		expect(
			shape(
				storySections([...stories, story('b2', 'Part 2', 20)], [], 'date', {
					b2: entry
				})
			)[0]
		).toEqual(['Part 2', 'c b2 a']);
	});

	it('draws a story once while the server list still has it', () => {
		expect(
			shape(storySections([story('x', 'A', 1)], [ghost('x', 'A', 1)], 'name'))
		).toEqual([['A', 'x']]);
	});
});
