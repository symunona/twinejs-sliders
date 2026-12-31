import {publicBlobUrl, publicStoryUrl} from './client';

/**
 * What a story's public page says: that there is one, since when, and its cover.
 *
 * The cover is for a story this browser does not hold.
 *
 * The story list does not name it and the story's text is the whole story. But the story's
 * public page asks for its cover in the first lines (`insertCover`, `util/story-cover.ts`),
 * by blob hash. So: the head of that page, one small ranged read, and the picture itself is
 * a plain `<img>` the browser caches forever. Nothing is checked out, nothing written.
 *
 * A story never published has no page, so no cover here. One changed since it was published
 * shows the published cover.
 *
 * The store does not say WHEN a page was published, so the page does (`stampPublished`).
 * Pages from before the stamp, or from another tool, have no time. The story's `updatedAt`
 * is another thing: do not fall back to it.
 */

export interface PublicPage {
	cover?: string;
	/** ISO. Missing when the page does not say. */
	publishedAt?: string;
}

/** The preload sits right under `<meta charset>`. The favicon after it is what is long. */
const HEAD_BYTES = 8192;

type CachedPage = Promise<PublicPage | null | undefined>;

/** By page url, then story revision. */
const pages = new Map<string, Map<number, CachedPage>>();
const listeners = new Set<() => void>();

const PUBLISHED_META = 'sliders-published';

/** Writes the publish time into a page, right under its charset so the first read has it. */
export function stampPublished(page: string, at = new Date()): string {
	return page.replace(
		/<meta charset="?utf-8"?\s*\/?>/i,
		tag => `${tag}<meta name="${PUBLISHED_META}" content="${at.toISOString()}">`
	);
}

/** The time `stampPublished` wrote. */
export function publishedAtIn(head: string): string | undefined {
	const at = new RegExp(
		`<meta name="${PUBLISHED_META}" content="([^"]*)">`
	).exec(head)?.[1];

	return at && !Number.isNaN(Date.parse(at)) ? at : undefined;
}

/** The blob hash the page's head preloads as its cover. */
export function coverShaIn(head: string): string | undefined {
	const tag = /<link rel="preload" as="image"[^>]*>/i.exec(head)?.[0];

	return tag && /\/pub\/blobs\/([0-9a-f]{64})"/.exec(tag)?.[1];
}

/** The first bytes, also from something that ignores `Range` and sends all of it. */
async function headOf(response: Response): Promise<string> {
	const reader = response.body?.getReader();

	if (!reader) {
		return (await response.text()).slice(0, HEAD_BYTES);
	}

	const decoder = new TextDecoder();
	let head = '';

	while (head.length < HEAD_BYTES) {
		const {done, value} = await reader.read();

		if (done) {
			return head;
		}

		head += decoder.decode(value, {stream: true});
	}

	void reader.cancel().catch(() => undefined);
	return head;
}

async function readPage(
	serverUrl: string,
	storyId: string
): Promise<PublicPage | null> {
	// No token and no headers of ours: `/pub` is open, and a custom header would cost a
	// preflight per story.
	const response = await fetch(publicStoryUrl(serverUrl, storyId), {
		headers: {Range: `bytes=0-${HEAD_BYTES - 1}`}
	});

	if (response.status === 404) {
		return null;
	}

	if (!response.ok) {
		throw new Error(`Public page: HTTP ${response.status}`);
	}

	const head = await headOf(response);
	const sha = coverShaIn(head);

	return {
		cover: sha && publicBlobUrl(serverUrl, sha),
		publishedAt: publishedAtIn(head)
	};
}

/**
 * The story's public page: null when it has none, undefined when that could not be read.
 * Never rejects. Asked once per story revision; a failed read is asked again next time.
 */
export function publicPage(
	serverUrl: string,
	storyId: string,
	rev: number
): Promise<PublicPage | null | undefined> {
	const url = publicStoryUrl(serverUrl, storyId);
	const revs = pages.get(url) ?? new Map<number, CachedPage>();
	let page = revs.get(rev);

	pages.set(url, revs);

	if (!page) {
		page = readPage(serverUrl, storyId).catch(error => {
			revs.delete(rev);
			console.warn('Could not read a public page from the server', error);
			return undefined;
		});
		revs.set(rev, page);
	}

	return page;
}

/** Published just now: no new revision says so, so whoever published does. */
export function publicPageChanged(serverUrl: string, storyId: string) {
	pages.delete(publicStoryUrl(serverUrl, storyId));
	listeners.forEach(listener => listener());
}

/** Told when some public page has to be asked for again. Returns the way out. */
export function onPublicPageChange(listener: () => void): () => void {
	listeners.add(listener);

	return () => {
		listeners.delete(listener);
	};
}
