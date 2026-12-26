/**
 * "Too large for a slide": the thresholds, and the verdict every surface shows (Library
 * tile, upload notice, scene editor, lint). Advice only, nothing is refused over it.
 *
 * Decimal MB, like `bytesLabel`, which is what prints them.
 */

import type {Scene} from '@sliders/scene-types';
import {resolveSceneAssets} from './assets';
import type {AssetCatalog, AssetRow, ResolveOptions} from './assets';

export type SizeClass = 'still' | 'animated' | 'sound';

const MB = 1_000_000;

export const ASSET_SIZE_LIMITS: Record<SizeClass, number> = {
	/** Same number as the Slides exporter's `ANIMATED` (its `lib/problems.mjs`). */
	animated: 10 * MB,
	sound: 5 * MB,
	still: 2 * MB
};

/** Everything one scene downloads before it can be shown. */
export const SCENE_SIZE_LIMIT = 15 * MB;

export interface SizedAsset {
	animated?: boolean;
	bytes: number;
	kind: string;
	mime: string;
}

export interface OversizedAsset {
	bytes: number;
	limit: number;
	sizeClass: SizeClass;
}

/** Undefined for a video: it is linked by URL, the store holds no bytes to judge. */
function sizeClassOf(asset: SizedAsset): SizeClass | undefined {
	if (asset.kind === 'video' || asset.mime.startsWith('video/')) {
		return undefined;
	}

	if (asset.kind === 'sound' || asset.mime.startsWith('audio/')) {
		return 'sound';
	}

	return asset.animated ?? asset.mime === 'image/gif' ? 'animated' : 'still';
}

/** The verdict on one asset. Undefined = fine. */
export function oversizedAsset(asset: SizedAsset): OversizedAsset | undefined {
	const sizeClass = sizeClassOf(asset);

	if (!sizeClass || asset.bytes <= ASSET_SIZE_LIMITS[sizeClass]) {
		return undefined;
	}

	return {bytes: asset.bytes, limit: ASSET_SIZE_LIMITS[sizeClass], sizeClass};
}

/** An animated picture over the limit: the one asset fault the editor flags (yellow triangle). */
export function isHeavyAnimation(asset: SizedAsset): boolean {
	return oversizedAsset(asset)?.sizeClass === 'animated';
}

export interface SceneWeight {
	/** Oversized assets, heaviest first. */
	oversized: (OversizedAsset & {id: string; name: string})[];
	/** Every distinct asset the scene draws, `from:` included, videos not. */
	totalBytes: number;
	totalOver: boolean;
}

/** Weighs rows `resolveSceneAssets` already produced (one per distinct asset). */
export function weighAssets(
	rows: readonly AssetRow[],
	catalog: AssetCatalog
): SceneWeight {
	const oversized: SceneWeight['oversized'] = [];
	let totalBytes = 0;

	for (const row of rows) {
		const meta = catalog.byId.get(row.id);

		if (!meta || !sizeClassOf(meta)) {
			continue;
		}

		totalBytes += meta.bytes;

		const verdict = oversizedAsset(meta);

		if (verdict) {
			oversized.push({...verdict, id: meta.id, name: meta.name});
		}
	}

	return {
		oversized: oversized.sort((a, b) => b.bytes - a.bytes),
		totalBytes,
		totalOver: totalBytes > SCENE_SIZE_LIMIT
	};
}

export function sceneWeight(
	scene: Scene,
	catalog: AssetCatalog,
	options: ResolveOptions = {}
): SceneWeight {
	return weighAssets(resolveSceneAssets(scene, catalog, options), catalog);
}
