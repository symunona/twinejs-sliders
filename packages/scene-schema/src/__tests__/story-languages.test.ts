import {passageLanguages, storyLanguages} from '..';

it('reads one or several names, last line wins', () => {
	expect(passageLanguages("sliders.languages: 'ko'\n--\nHi")).toEqual({
		line: 1,
		names: ['ko']
	});
	expect(
		storyLanguages([
			{text: "a: 1\nsliders.languages: 'ko, de'\n--\n"},
			{text: 'no vars'}
		])
	).toEqual(['ko', 'de']);
	expect(passageLanguages("sliders.languages: ''\n--\n")).toBeUndefined();
	expect(passageLanguages('sliders.languages: ko')).toBeUndefined();
});
