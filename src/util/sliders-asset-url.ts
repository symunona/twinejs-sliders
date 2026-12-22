/** An asset's address in a published story. Shared by the manifests and the cover. */

import {AssetStore, blobBytes} from '@sliders/asset-store';
import type {AssetMeta} from '@sliders/scene-types';

/**
 * How the manifest addresses an asset's bytes.
 *
 * - `blob` — `store.url()`, i.e. an object URL owned by this origin. Cheap, and valid for
 *   a story that plays in the tab that published it: `replaceDom` uses
 *   `document.open/write/close`, which replaces the Document but not the Window, and the
 *   blob URL store hangs off the environment settings object rather than the document.
 * - `data` — base64 in the HTML. The only thing that survives leaving the origin: a
 *   downloaded file or an Electron scratch file loaded over `file:`. Spec 03 warns
 *   against base64 by default (33% overhead, nothing plays until it all downloads), which
 *   is exactly why this is a caller's choice and not a guess.
 * - `{remote}` — a URL built from the blob's sha256 (`meta.hash`). The public player
 *   (`GET /pub/{id}`) points at the server's open blob route this way: small HTML, art
 *   fetched lazily and cached forever.
 */
export type SlidersUrlFlavor =
	| 'blob'
	| 'data'
	| {remote: (hash: string) => string};

/** `btoa` on a 20 MB string is fine. `String.fromCharCode(...20M args)` blows the stack. */
const BASE64_CHUNK = 0x8000;

async function dataUrl(blob: Blob, mime: string): Promise<string> {
	// blobBytes, not blob.arrayBuffer: some WebViews lack the latter.
	const bytes = new Uint8Array(await blobBytes(blob));
	let binary = '';

	for (let offset = 0; offset < bytes.length; offset += BASE64_CHUNK) {
		binary += String.fromCharCode(
			...bytes.subarray(offset, offset + BASE64_CHUNK)
		);
	}

	return `data:${mime || 'application/octet-stream'};base64,${btoa(binary)}`;
}

/** Undefined when the library has lost the bytes. */
export async function slidersAssetUrl(
	store: AssetStore,
	meta: AssetMeta,
	flavor: SlidersUrlFlavor
): Promise<string | undefined> {
	if (flavor === 'blob') {
		return store.url(meta.id);
	}

	if (typeof flavor === 'object') {
		return meta.hash ? flavor.remote(meta.hash) : undefined;
	}

	const blob = await store.get(meta.id);

	return blob ? dataUrl(blob, meta.mime) : undefined;
}
