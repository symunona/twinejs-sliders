/**
 * The story's cover, from the editor's side: written into the start passage, resolved to a
 * url, and put into the published page.
 *
 * Into the PAGE, not into a manifest the player reads: the player is a module script, so it
 * runs only once the whole file is down. In a published file that carries its art as base64
 * that is every byte of the story. An `<img>` at the top of `<body>` paints as soon as its
 * own bytes are in. The player adopts it (`format/src/runtime/sliders/cover.ts`).
 */

import escape from 'lodash/escape';
import type {AssetStore} from '@sliders/asset-store';
import {
	STORY_COVER_VAR,
	passageCover,
	storyCover
} from '@sliders/scene-schema';
import type {Story} from '../store/stories';
import {resolveBundleRefs} from './sliders-bundle/resolve-refs';
import {SlidersUrlFlavor, slidersAssetUrl} from './sliders-asset-url';
import {replaceVarsLines} from './story-bubble';

/** The passage with its cover line set to `name`, or gone. */
export function writeStoryCover(text: string, name: string | undefined): string {
	return replaceVarsLines(
		text,
		new Set([STORY_COVER_VAR]),
		name ? [`${STORY_COVER_VAR}: ${JSON.stringify(name)}`] : []
	);
}

/** Follow an asset rename into the cover line. */
export function renameStoryCover(
	text: string,
	oldName: string,
	newName: string
): string {
	return passageCover(text)?.name === oldName
		? writeStoryCover(text, newName)
		: text;
}

/** The cover's url, or nothing: no cover, no such asset, no readable library. */
export async function storyCoverUrl(
	story: Story,
	store: AssetStore,
	flavor: SlidersUrlFlavor
): Promise<string | undefined> {
	const name = storyCover(story.passages);

	if (!name) {
		return undefined;
	}

	try {
		// The resolver every other piece of art goes through, so names mean the same here.
		const {assets} = await resolveBundleRefs(store, {
			assetRefs: [name],
			characterRefs: [],
			fxRefs: [],
			poseRefs: {}
		});
		const direct = await store.meta(name);
		const meta =
			assets.find(asset => asset.id === direct?.id) ??
			assets.find(asset => asset.name === name);

		return meta?.mime.startsWith('image/')
			? await slidersAssetUrl(store, meta, flavor)
			: undefined;
	} catch (error) {
		console.warn('Could not read the story cover to publish', error);
		return undefined;
	}
}

/**
 * The page with the cover painted first.
 *
 * Left alone when the format does not know covers: nothing would ever take it down.
 */
export function insertCover(page: string, url: string | undefined): string {
	if (!url || !page.includes('sliders-cover')) {
		return page;
	}

	const src = escape(url);
	// The player's script sits in <head>, above the image. Ask for the art before it.
	const preload = url.startsWith('data:')
		? ''
		: `<link rel="preload" as="image" fetchpriority="high" href="${src}">`;
	// `data-at` is when it was painted: the player keeps it up long enough to be seen.
	const cover =
		`<div class="sliders-cover" aria-hidden="true">` +
		`<img alt="" fetchpriority="high" src="${src}" ` +
		`onload="this.parentNode.dataset.at=performance.now()" ` +
		`onerror="this.parentNode.remove()"></div>` +
		`<noscript><style>.sliders-cover{display:none}</style></noscript>`;

	return page
		.replace(/<meta charset="utf-8"\s*\/?>/i, tag => tag + preload)
		.replace(/<\/head>\s*<body[^>]*>/i, tag => tag + cover);
}
