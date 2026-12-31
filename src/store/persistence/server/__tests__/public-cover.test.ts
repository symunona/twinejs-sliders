import {TextDecoder} from 'util';
import {insertCover} from '../../../../util/story-cover';
import {
	coverShaIn,
	onPublicPageChange,
	publicPage,
	publicPageChanged,
	publishedAtIn,
	stampPublished
} from '../public-cover';

const sha = 'ab'.repeat(32);
const server = 'https://store.example/api/v1';
const page = (url?: string) =>
	insertCover(
		'<!doctype html><html><head><title>T</title><meta charset="utf-8"/>' +
			'<style>.sliders-cover{}</style></head><body>x</body></html>',
		url
	);

describe('public page', () => {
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

		const url = (await publicPage(server, 'once', 1))?.cover;

		// The hash is taken from the page, the host is not.
		expect(url).toBe(`https://store.example/pub/blobs/${sha}`);
		await publicPage(server, 'once', 1);
		expect(fetchMock.mock.calls).toEqual([
			['https://store.example/pub/once', {headers: {Range: 'bytes=0-8191'}}]
		]);
		await publicPage(server, 'once', 2);
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	it('reads back the time the page was stamped with, next to the cover', async () => {
		const at = new Date('2026-12-28T10:00:00.000Z');
		const stamped = stampPublished(
			page(`https://store.example/pub/blobs/${sha}`),
			at
		);

		fetchMock.mockResolvedValue(answer(206, stamped));
		expect(await publicPage(server, 'stamped', 1)).toEqual({
			cover: `https://store.example/pub/blobs/${sha}`,
			publishedAt: at.toISOString()
		});
	});

	it('has no time for a page without a stamp, or with a bad one', () => {
		expect(publishedAtIn(page())).toBeUndefined();
		expect(
			publishedAtIn('<meta name="sliders-published" content="soon">')
		).toBeUndefined();
	});

	it('asks again for the same revision after a publish, and says so', async () => {
		const listener = jest.fn();
		const stop = onPublicPageChange(listener);

		fetchMock
			.mockResolvedValueOnce(answer(404))
			.mockResolvedValueOnce(answer(206, page()));
		expect(await publicPage(server, 'fresh', 1)).toBeNull();
		publicPageChanged('https://store.example/', 'fresh');
		expect(listener).toHaveBeenCalledTimes(1);
		expect(await publicPage(server, 'fresh', 1)).toEqual({});
		stop();
		publicPageChanged(server, 'fresh');
		expect(listener).toHaveBeenCalledTimes(1);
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
		expect(await publicPage(server, 'whole', 1)).toEqual({});
		expect(read).toHaveBeenCalledTimes(2);
		expect(cancel).toHaveBeenCalled();
	});

	it('has none for a story never published, and does not ask again', async () => {
		fetchMock.mockResolvedValue(answer(404));
		expect(await publicPage(server, 'unpublished', 1)).toBeNull();
		await publicPage(server, 'unpublished', 1);
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it('has none offline or on a server error, and asks again later', async () => {
		fetchMock
			.mockRejectedValueOnce(new Error('offline'))
			.mockResolvedValueOnce(answer(500))
			.mockResolvedValueOnce(answer(206, page(`https://x/pub/blobs/${sha}`)));
		expect(await publicPage(server, 'flaky', 1)).toBeUndefined();
		expect(await publicPage(server, 'flaky', 1)).toBeUndefined();
		expect((await publicPage(server, 'flaky', 1))?.cover).toContain(sha);
	});
});
