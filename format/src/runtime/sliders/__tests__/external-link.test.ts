import {openExternal} from '../external-link';

// The real one pulls in Chapbook's state, whose lodash-es jest can not read.
jest.mock('../language', () => ({language: () => 'ko'}));

describe('openExternal', () => {
	let clicked: HTMLAnchorElement[];

	beforeEach(() => {
		clicked = [];
		jest
			.spyOn(HTMLAnchorElement.prototype, 'click')
			.mockImplementation(function (this: HTMLAnchorElement) {
				clicked.push(this);
			});
	});

	afterEach(() => jest.restoreAllMocks());

	it('opens the exact url in a new tab, without an opener', () => {
		const url = 'https://example.com/a/b?x=1&y=%20z#part';

		expect(openExternal(url)).toBe(true);
		expect(clicked).toHaveLength(1);
		expect(clicked[0].getAttribute('href')).toBe(url);
		expect(clicked[0].target).toBe('_blank');
		expect(clicked[0].rel).toBe('noopener');
	});

	it('sets a lang= to the language being read', () => {
		openExternal('https://quiz.example/id/1?a=x&lang=en#q');
		expect(clicked[0].getAttribute('href')).toBe(
			'https://quiz.example/id/1?a=x&lang=ko#q'
		);
	});

	it.each([
		'https://quiz.example/id/1?q=%20a&lang=ko',
		'https://quiz.example/id/1?q=%20a&language=en',
		'https://quiz.example/lang=en'
	])('leaves %s as written', url => {
		openExternal(url);
		expect(clicked[0].getAttribute('href')).toBe(url);
	});

	it.each([
		'Cellar',
		'javascript:alert(1)',
		'data:text/html,x',
		'file:///etc/passwd',
		'//example.com',
		' javascript:https://x'
	])('leaves %s alone', to => {
		expect(openExternal(to)).toBe(false);
		expect(clicked).toHaveLength(0);
	});
});
