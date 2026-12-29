import {initVersion} from '../version';

describe('initVersion()', () => {
	const host = globalThis as unknown as {__SLIDERS_BUILD__?: string};

	afterEach(() => {
		delete host.__SLIDERS_BUILD__;
		document.body.innerHTML = '';
	});

	it('puts the build in the page, out of the way of a screen reader', () => {
		host.__SLIDERS_BUILD__ = 'sha: 8006809e\n2026-12-29 0512';
		initVersion();

		const el = document.querySelector('.sliders-version');

		expect(el?.textContent).toBe('sha: 8006809e\n2026-12-29 0512');
		expect(el?.getAttribute('aria-hidden')).toBe('true');
	});

	it('shows nothing in a build that does not say', () => {
		initVersion();
		expect(document.querySelector('.sliders-version')).toBeNull();
	});
});
