import {passageCover, storyCover} from '../story-cover';

describe('passageCover', () => {
	it('reads a quoted or bare name, with its line', () => {
		expect(passageCover("mood: 'x'\nsliders.cover: 'dock/night'\n--\nHi")).toEqual({
			line: 2,
			name: 'dock/night'
		});
		expect(passageCover('sliders.cover: dock\n--\n')?.name).toBe('dock');
	});

	it('is nothing without a vars section, or when emptied', () => {
		expect(passageCover('sliders.cover: dock')).toBeUndefined();
		expect(passageCover("sliders.cover: ''\n--\n")).toBeUndefined();
	});
});

it('storyCover takes the last passage that names one', () => {
	expect(storyCover([{text: 'a'}])).toBeUndefined();
	expect(
		storyCover([
			{text: 'sliders.cover: one\n--\n'},
			{text: 'sliders.cover: two\n--\n'},
			{text: 'Prose'}
		])
	).toBe('two');
});
