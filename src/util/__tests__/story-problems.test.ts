import {storyProblems} from '../story-problems';

describe('storyProblems()', () => {
	it('puts red first and drops what is no problem', () => {
		expect(
			storyProblems([
				{level: 'warn', text: 'a'},
				null,
				{level: 'red', text: ' '},
				{level: 'red', text: 'b'},
				{level: 'odd', text: 'c'}
			])
		).toEqual([
			{level: 'red', text: 'b'},
			{level: 'warn', text: 'a'},
			{level: 'warn', text: 'c'}
		]);
		for (const none of [undefined, null, 'x', {}, []]) {
			expect(storyProblems(none)).toEqual([]);
		}
	});
});
