import {publicBlobUrl, publicStoryUrl} from './client';

/**
 * The cover of a story this browser does not hold.
 *
 * The story list does not name it and the story's text is the whole story. But the story's
 * public page asks for its cover in the first lines (`insertCover`, `util/story-cover.ts`),
 * by blob hash. So: the head of that page, one small ranged read, and the picture itself is
 * a plain `<img>` the browser caches forever. Nothing is checked out, nothing written.
 *
 * A story never published has no page, so no cover here. One changed since it was published
 * shows the published cover.
 */

/** The preload sits right under `<meta charset>`. The favicon after it is what is long. */
const HEAD_BYTES = 8192;

const covers = new Map<string, Promise<string | undefined>>();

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

async function readCover(
	serverUrl: string,
	storyId: string
): Promise<string | undefined> {
	// No token and no headers of ours: `/pub` is open, and a custom header would cost a
	// preflight per story.
	const response = await fetch(publicStoryUrl(serverUrl, storyId), {
		headers: {Range: `bytes=0-${HEAD_BYTES - 1}`}
	});

	if (response.status === 404) {
		return undefined;
	}

	if (!response.ok) {
		throw new Error(`Public page: HTTP ${response.status}`);
	}

	const sha = coverShaIn(await headOf(response));

	return sha && publicBlobUrl(serverUrl, sha);
}

/**
 * The cover's url, or undefined: none, not published, or not reachable. Never rejects.
 * Asked once per story revision; a failed read is asked again next time.
 */
export function publicCoverUrl(
	serverUrl: string,
	storyId: string,
	rev: number
): Promise<string | undefined> {
	const key = `${serverUrl} ${storyId} ${rev}`;
	let cover = covers.get(key);

	if (!cover) {
		cover = readCover(serverUrl, storyId).catch(error => {
			covers.delete(key);
			console.warn('Could not read a cover from the server', error);
			return undefined;
		});
		covers.set(key, cover);
	}

	return cover;
}
