import {
	cleanseHistory,
	HISTORY_CHARS,
	keepVersion,
	loadHistory,
	versionCount,
	VERSIONS_PER_LINE
} from '../history';

describe('translation history', () => {
	beforeEach(() => window.localStorage.clear());
	afterEach(() => jest.restoreAllMocks());

	it('keeps versions per story, language and line, newest first', () => {
		keepVersion('s1', 'ko', 'a1', 'one', 1);
		keepVersion('s1', 'ko', 'a1', 'two', 2);
		keepVersion('s1', 'de', 'a1', 'eins', 3);
		keepVersion('s2', 'ko', 'a1', 'other', 4);

		expect(loadHistory('s1')).toEqual({
			de: {a1: [{at: 3, text: 'eins'}]},
			ko: {
				a1: [
					{at: 2, text: 'two'},
					{at: 1, text: 'one'}
				]
			}
		});
	});

	it('skips nothing and repeats, and caps a line', () => {
		keepVersion('s', 'ko', 'a1', ' ', 1);
		keepVersion('s', 'ko', 'a1', 'same', 2);
		keepVersion('s', 'ko', 'a1', 'same', 3);
		expect(versionCount(loadHistory('s'))).toBe(1);

		for (let i = 0; i < VERSIONS_PER_LINE + 5; i++) {
			keepVersion('s', 'ko', 'a1', `v${i}`, 10 + i);
		}

		expect(loadHistory('s').ko.a1).toHaveLength(VERSIONS_PER_LINE);
	});

	it('stays under its size and drops the oldest', () => {
		for (let i = 0; i < 30; i++) {
			keepVersion('s', 'ko', `k${i}`, 'x'.repeat(10_000), i);
		}

		const json = JSON.stringify(loadHistory('s'));

		expect(json.length).toBeLessThanOrEqual(HISTORY_CHARS);
		expect(loadHistory('s').ko.k29).toBeDefined();
		expect(loadHistory('s').ko.k0).toBeUndefined();
	});

	it('does not throw when storage is full', () => {
		jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
			throw new Error('QuotaExceededError');
		});

		expect(() => keepVersion('s', 'ko', 'a1', 'one')).not.toThrow();
	});

	it('cleanses one story and nothing else', () => {
		window.localStorage.setItem('twine-prefs', 'mine');
		keepVersion('s1', 'ko', 'a1', 'one');
		keepVersion('s2', 'ko', 'a1', 'two');
		cleanseHistory('s1');

		expect(loadHistory('s1')).toEqual({});
		expect(versionCount(loadHistory('s2'))).toBe(1);
		expect(window.localStorage.getItem('twine-prefs')).toBe('mine');
	});
});
