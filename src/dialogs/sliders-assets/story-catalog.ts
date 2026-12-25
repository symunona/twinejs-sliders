import {catalogFromManifest} from '@sliders/story-map';
import type {AssetCatalog, Manifest} from '@sliders/story-map';
import type {LibraryAssetStore} from '../../store/asset-library/story-asset-store';

/** The story's library as a `story-map` manifest. Built on demand, never cached stale. */
function manifestOf(
	assets: (Manifest['assets'][number] & {own?: boolean})[],
	characters: unknown[]
): Manifest {
	return {
		assets: assets.map(asset => ({
			animated: asset.animated,
			...(asset.own === false ? {attached: true} : {}),
			bytes: asset.bytes,
			h: asset.h,
			hash: asset.hash,
			id: asset.id,
			kind: asset.kind,
			mime: asset.mime,
			name: asset.name,
			ownerCharacter: asset.ownerCharacter,
			tags: asset.tags,
			w: asset.w
		})),
		characters,
		// The editor's library has no "the bytes are gone" state — a blob it lists is a
		// blob it holds. Missing is a server-side idea, and the panel is not the server.
		missing: [],
		rev: 0,
		version: 1
	};
}

/** What the story's scenes can name, for `resolveSceneAssets` and the linter. */
export async function storyCatalog(
	store: LibraryAssetStore
): Promise<AssetCatalog> {
	const [assets, characters, names] = await Promise.all([
		store.list({includePoseImages: true}),
		store.listCharacters(),
		// Test doubles of the store predate the library.
		store.nameIndex?.()
	]);

	return catalogFromManifest({
		...manifestOf(assets, characters),
		...(names
			? {
					ambiguous: names.ambiguous,
					shadowed: manifestOf(names.shadowed, []).assets,
					qualified: {
						assets: names.qualifiedAssets,
						characters: names.qualifiedCharacters
					}
			  }
			: {})
	});
}
