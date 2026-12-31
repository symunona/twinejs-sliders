import {TextDecoder} from 'util';
import {insertCover} from '../../../../util/story-cover';
import {coverShaIn, publicCoverUrl} from '../public-cover';

const sha = 'ab'.repeat(32);
const server = 'https://store.example/api/v1';
const page = (url?: string) =>
	insertCover(
		'<!doctype html><html><head><title>T</title><meta charset="utf-8"/>' +
			'<style>.sliders-cover{}</style></head><body>x</body></html>',
		url
	);

describe('public cover', () => {
	const realFetch = globalThis.fetch;
	const realDecoder = globalThis.TextDecoder;
	let fetchMock: jest.Mock;

	function answer(status: number, text = '') {
		return {ok: status < 400, status, text: async () => text};
	}

	beforeEach(() => {
		fetchMock = jest.fn();
		globalThis.fetch = fetchMock;
		// jsdom has none.
		(globalThis as any).TextDecoder = TextDecoder;
		jest.spyOn(console, 'warn').mockReturnValue();
	});

	afterEach(() => {
		globalThis.fetch = realFetch;
		globalThis.TextDecoder = realDecoder;
		jest.restoreAllMocks();
	});

	it('finds the cover the publisher wrote', () => {
		expect(coverShaIn(page(`https://store.example/pub/blobs/${sha}`))).toBe(
			sha
		);
		expect(coverShaIn(page())).toBeUndefined();
		expect(coverShaIn(page('data:image/webp;base64,AA'))).toBeUndefined();
	});

	it('reads the head of the public page, without a token, once per revision', async () => {
		fetchMock.mockResolvedValue(
			answer(206, page(`https://elsewhere.example/pub/blobs/${sha}`))
		);

		const url = await publicCoverUrl(server, 'once', 1);

		// The hash is taken from the page, the host is not.
		expect(url).toBe(`https://store.example/pub/blobs/${sha}`);
		await publicCoverUrl(server, 'once', 1);
		expect(fetchMock.mock.calls).toEqual([
			['https://store.example/pub/once', {headers: {Range: 'bytes=0-8191'}}]
		]);
		await publicCoverUrl(server, 'once', 2);
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	it('stops reading when the whole page is sent', async () => {
		const cancel = jest.fn().mockResolvedValue(undefined);
		const chunk = new Uint8Array(5000).fill(32);
		const read = jest.fn().mockResolvedValue({done: false, value: chunk});

		fetchMock.mockResolvedValue({
			body: {getReader: () => ({cancel, read})},
			ok: true,
			status: 200
		});
		expect(await publicCoverUrl(server, 'whole', 1)).toBeUndefined();
		expect(read).toHaveBeenCalledTimes(2);
		expect(cancel).toHaveBeenCalled();
	});

	it('has none for a story never published, and does not ask again', async () => {
		fetchMock.mockResolvedValue(answer(404));
		expect(await publicCoverUrl(server, 'unpublished', 1)).toBeUndefined();
		await publicCoverUrl(server, 'unpublished', 1);
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it('has none offline or on a server error, and asks again later', async () => {
		fetchMock
			.mockRejectedValueOnce(new Error('offline'))
			.mockResolvedValueOnce(answer(500))
			.mockResolvedValueOnce(answer(206, page(`https://x/pub/blobs/${sha}`)));
		expect(await publicCoverUrl(server, 'flaky', 1)).toBeUndefined();
		expect(await publicCoverUrl(server, 'flaky', 1)).toBeUndefined();
		expect(await publicCoverUrl(server, 'flaky', 1)).toContain(sha);
	});
});
