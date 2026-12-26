import {renderIndented} from '../rich-text';

const draw = (text: string, indents: Parameters<typeof renderIndented>[2]) => {
	const el = document.createElement('div');

	renderIndented(el, text, indents);
	return el;
};

describe('text indent:', () => {
	it('hangs the words of a list item behind its number', () => {
		const el = draw('==1. Build it==\na. You *need* two', [[1, 2.5], [2, 4]]);
		const [one, two] = Array.from(el.children) as HTMLElement[];

		expect(one.style.paddingLeft).toBe('2.5em');
		expect(one.style.textIndent).toBe('-1.5em');
		expect(one.querySelector('mark > span')!.textContent).toBe('1. ');
		expect((one.querySelector('span') as HTMLElement).style.minWidth).toBe('1.5em');
		expect(two.querySelector('span')!.textContent).toBe('a. ');
		expect(two.querySelector('strong')!.textContent).toBe('need');
		// Not a letter more or less than was written.
		expect(el.textContent).toBe('1. Build ita. You need two');
	});

	it('moves a whole line, keeps an empty one, leaves the rest', () => {
		const el = draw('one\n\ntwo\nthree', [2, null, null]);
		const lines = Array.from(el.children) as HTMLElement[];

		expect(lines).toHaveLength(4);
		expect(lines[0].style.paddingLeft).toBe('2em');
		expect(lines[1].textContent).toBe('\u200b');
		expect(lines[2].style.paddingLeft).toBe('');
		expect(lines[3].style.paddingLeft).toBe('');
	});
});
