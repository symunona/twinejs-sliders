import {isTransient, type FetchProgress} from '@sliders/asset-library';
import {collectAssetRefs, resolveBundleRefs} from '../../util/sliders-bundle';
import type {Story} from '../stories';
import {libraryEngine, libraryOnline} from './engine-registry';
import {storyAssetStore} from './story-asset-store';

/** The asset ids a story's scenes reach, through its own resolved view. */
export async function storyAssetRefs(story: Story): Promise<string[]> {
	const resolved = await resolveBundleRefs(
		storyAssetStore(story.id),
		collectAssetRefs(story)
	);

	return resolved.assets.map(meta => meta.id);
}

/**
 * Brings the art a story uses onto this device: its records first (a fresh browser may
 * not have them yet), then the files it is missing. Only what the scenes name, not the
 * whole of every collection the story can see.
 *
 * Rejects when the network fails, so the caller can offer a retry. Anything else (a server
 * with no library, a file it lost) is no reason to withhold the story: the stage draws a
 * placeholder and says so.
 */
export async function fetchStoryArt(
	story: Story,
	onProgress?: (progress: FetchProgress) => void
): Promise<void> {
	if (!libraryOnline()) {
		return;
	}

	try {
		const engine = await libraryEngine();

		await engine.pull();

		const failed = await engine.fetchAssets(
			await storyAssetRefs(story),
			onProgress
		);

		if (failed.length > 0) {
			console.warn(`asset library: no bytes for ${failed.join(', ')}`);
		}
	} catch (error) {
		if (isTransient(error)) {
			throw error;
		}

		console.warn('asset library: could not fetch the art of a story', error);
	}
}
