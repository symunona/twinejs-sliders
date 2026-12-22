import {openExternal} from '../external-link';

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
