import {
	matchesTagFilter,
	sortTagsForDisplay,
	tagFilterOptions
} from '../tag-filter';

describe('tag filter', () => {
	it('matches any plain tag, and any value in each namespace', () => {
		const tags = ['gslides', 'ver:a'];

		expect(matchesTagFilter(tags, [])).toBe(true);
		expect(matchesTagFilter(tags, ['draft', 'gslides'])).toBe(true);
		expect(matchesTagFilter(tags, ['draft'])).toBe(false);
		expect(matchesTagFilter(tags, ['gslides', 'ver:a', 'ver:b'])).toBe(true);
		expect(matchesTagFilter(tags, ['gslides', 'ver:b'])).toBe(false);
	});

	it('puts namespaced tags last', () => {
		expect(sortTagsForDisplay(['ver:a', 'x', ':odd', 'y'])).toEqual([
			'x',
			':odd',
			'y',
			'ver:a'
		]);
	});

	it('counts stories, groups namespaces and keeps a picked tag nobody has', () => {
		expect(
			tagFilterOptions([['a', 'ver:1'], ['b', 'ver:2'], ['b']], ['gone'])
		).toEqual({
			namespaces: [
				{
					name: 'ver',
					tags: [
						{count: 1, tag: 'ver:1'},
						{count: 1, tag: 'ver:2'}
					]
				}
			],
			plain: [
				{count: 2, tag: 'b'},
				{count: 1, tag: 'a'},
				{count: 0, tag: 'gone'}
			]
		});
	});
});
