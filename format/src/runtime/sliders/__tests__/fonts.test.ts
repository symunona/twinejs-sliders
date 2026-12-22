import {fontFamilies} from '../fonts';

describe('fontFamilies', () => {
	it('reads faces named by token and brought by a look', () => {
		expect(fontFamilies('- mira: {say: "Hi", as: shard, bubble: {font: bangers}}')).toEqual([
			'Bangers',
			'Titan One'
		]);
	});

	it('adds the Korean fallback only when there is Korean', () => {
		expect(fontFamilies('- mira: {say: "안녕", as: comms}')).toEqual(['Russo One', 'Do Hyeon']);
	});

	it('is empty for a story in the system face', () => {
		expect(fontFamilies('- mira: Hello')).toEqual([]);
	});
});
