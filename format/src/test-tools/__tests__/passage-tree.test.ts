import {passageRows, type PassageNode} from '../passage-tree';

function draw(nodes: Record<string, string | [string, string]>, start = 'a') {
	const list = Object.entries(nodes).map(([name, way]): PassageNode => {
		const [exits, on] = Array.isArray(way) ? way : [way, undefined];

		return {exits: exits.split(' ').filter(Boolean), name, on};
	});

	return passageRows(list, start).map(
		({depth, loose, name}) => '-'.repeat(depth) + name + (loose ? '?' : '')
	);
}

describe('passageRows', () => {
	it('hangs a help page under its passage, then goes on', () => {
		expect(
			draw({
				a: ['b', 'b'],
				b: ['c help', 'c'],
				c: ['d', 'd'],
				d: '',
				help: 'c'
			})
		).toEqual(['a', 'b', '-help', 'c', 'd']);
	});

	it('takes the longest way of a choice as the main one', () => {
		expect(draw({a: 'end b', b: 'c', c: '', end: ''})).toEqual([
			'a',
			'-end',
			'b',
			'c'
		]);
	});

	it('puts a page many link to under the first of them', () => {
		expect(
			draw({a: ['b help', 'b'], b: ['c help', 'c'], c: '', help: ''})
		).toEqual(['a', '-help', 'b', 'c']);
	});

	it('nests side ways, and ends in a loop', () => {
		expect(
			draw({a: ['b x', 'b'], b: 'a', x: ['y z', 'y'], y: 'x', z: 'a'})
		).toEqual(['a', '-x', '--z', '-y', 'b']);
	});

	it('lists what no link leads to last', () => {
		expect(draw({a: 'b', b: '', q: '', p: 'q'})).toEqual(['a', 'b', 'p?', 'q?']);
	});
});
