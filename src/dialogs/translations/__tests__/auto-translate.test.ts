import {
	BATCH_LINES,
	batchesOf,
	CONTEXT_LINES,
	translateBatch,
	usable
} from '../auto-translate';

const line = (index: number, text?: string) => ({
	key: `k${index}`,
	passage: 'Start',
	src: `Line ${index}`,
	text,
	who: 'mira'
});

describe('batchesOf', () => {
	it('groups the wanted lines and brings their neighbours', () => {
		const lines = Array.from({length: 60}, (_, i) =>
			line(i, i < 10 ? `T${i}` : undefined)
		);
		const wanted = new Set(lines.slice(10).map(({key}) => key));
		const batches = batchesOf(lines, wanted);

		expect(batches.map(batch => batch.wanted.length)).toEqual([
			BATCH_LINES,
			BATCH_LINES,
			10
		]);
		expect(batches[0].context[0].key).toBe(`k${10 - CONTEXT_LINES}`);
		expect(batches[0].examples).toHaveLength(10);
	});
});

describe('usable', () => {
	it.each([
		['Hi', '안녕', true],
		['Hi', '  ', false],
		['Hi', undefined, false],
		['Hi', '[[안녕]]', false],
		['Hi {name}', '안녕 {name}', true],
		['Hi {name}', '안녕 {이름}', false]
	])('%s → %s: %s', (source, text, expected) =>
		expect(usable(source, text)).toBe(expected)
	);
});

describe('translateBatch', () => {
	const originalFetch = global.fetch;
	const [batch] = batchesOf([line(0), line(1)], new Set(['k0', 'k1']));
	const answer = (body: unknown, ok = true, status = 200) => {
		const mock = jest.fn<Promise<any>, any[]>(async () => ({
			json: async () => body,
			ok,
			status,
			statusText: ''
		}));

		global.fetch = mock as any;
		return mock;
	};
	const says = (lines: unknown) => ({
		candidates: [{content: {parts: [{text: JSON.stringify(lines)}]}}]
	});

	afterEach(() => {
		global.fetch = originalFetch;
	});

	it('sends the key in a header and reads only usable, asked-for lines', async () => {
		const mock = answer(
			says([
				{id: 'k0', text: '영'},
				{id: 'k1', text: ''},
				{id: 'other', text: '엉뚱'}
			])
		);
		const found = await translateBatch({
			batch,
			key: 'secret',
			lang: 'ko',
			main: 'en'
		});
		const [url, init] = mock.mock.calls[0];

		expect([...found]).toEqual([['k0', '영']]);
		expect(url).not.toContain('secret');
		expect(init.headers['x-goog-api-key']).toBe('secret');
		expect(init.body).not.toContain('secret');
		expect(init.body).toContain('mira');
	});

	it("quotes Google's refusal", async () => {
		answer({error: {message: 'API key not valid.'}}, false, 400);
		await expect(
			translateBatch({batch, key: 'x', lang: 'ko', main: 'en'})
		).rejects.toThrow('API key not valid.');
	});

	it('sends nothing without a key', async () => {
		const mock = answer({});

		await expect(
			translateBatch({batch, key: ' ', lang: 'ko', main: 'en'})
		).rejects.toThrow();
		expect(mock).not.toHaveBeenCalled();
	});
});
