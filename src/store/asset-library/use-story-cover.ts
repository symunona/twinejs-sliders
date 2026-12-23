import {STORY_COVER_VAR, storyCover} from '@sliders/scene-schema';
import * as React from 'react';
import type {Story} from '../stories';
import {onLibraryEngineChange, onLibraryEngineSwap} from './engine-registry';
import {storyAssetStore} from './story-asset-store';

const SETTLE_MS = 300;

/**
 * An object URL for the story's own cover (`sliders.cover`), or undefined: no cover, no
 * such picture, or not fetched yet.
 *
 * Reads one file. A library page draws many stories, and none of them may start the
 * download of all its art.
 */
export function useStoryCover(
	story: Pick<Story, 'id' | 'passages'>
): string | undefined {
	const {id, passages} = story;
	// The string test first: parsing every vars section of every story is not free.
	const name = React.useMemo(
		() =>
			passages.some(passage => passage.text.includes(STORY_COVER_VAR))
				? storyCover(passages)
				: undefined,
		[passages]
	);
	const [url, setUrl] = React.useState<string>();

	React.useEffect(() => {
		if (!name) {
			setUrl(undefined);
			return;
		}

		const store = storyAssetStore(id);
		let live = true;
		let run = 0;
		let assetId: string | undefined;
		let found = false;
		let timer: ReturnType<typeof setTimeout> | undefined;

		async function read(cover: string) {
			const mine = ++run;
			const meta = await store.meta(cover);
			const next = meta?.mime.startsWith('image/')
				? await store.url(meta.id)
				: undefined;

			if (live && mine === run) {
				assetId = meta?.id;
				found = !!next;
				setUrl(next);
			}
		}

		const readSafely = () =>
			void read(name).catch(error =>
				console.warn('Could not read a story cover', error)
			);
		const readSoon = () => {
			if (timer) {
				clearTimeout(timer);
			}

			timer = setTimeout(readSafely, SETTLE_MS);
		};

		readSafely();

		// Until it is found any change may bring it: the records of a fresh browser arrive
		// page by page. After that, only its own record or the story's binding matter.
		const offChange = onLibraryEngineChange(event => {
			if (
				!found ||
				event.ids.includes(id) ||
				(assetId !== undefined && event.ids.includes(assetId))
			) {
				readSoon();
			}
		});
		const offSwap = onLibraryEngineSwap(readSoon);

		return () => {
			live = false;
			offChange();
			offSwap();

			if (timer) {
				clearTimeout(timer);
			}
		};
	}, [id, name]);

	return url;
}
