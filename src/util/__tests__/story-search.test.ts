import {storySearch} from '../story-search';

describe('storySearch()', () => {
	const story = {
		group: 'Építők 2',
		name: 'Tower Crane É01',
		tags: ['gslides', 'ver:abc']
	};

	it.each([
		['', true],
		['   ', true],
		['crane', true],
		['CRANE tower', true],
		['e01', true],
		['epitok', true],
		['Építő crane gsl', true],
		['crane bridge', false],
		['cranee', false],
		['e01 epitok ver:abc 2', true]
	])('%j -> %s', (query, expected) => {
		expect(storySearch(query)(story)).toBe(expected);
	});

	it('copes with a server that sends neither tags nor group', () => {
		expect(storySearch('a')({group: null, name: 'A', tags: null})).toBe(true);
		expect(storySearch('b')({name: 'A'})).toBe(false);
	});
});
