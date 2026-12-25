/**
 * A story's art out of the shared asset library, as the per-story manifest the commands
 * know. The editor reads only the library; `assets.json` is what stores without one have.
 *
 * Same view as the editor's: the story's own collection, then the attached ones in order,
 * first name wins.
 */

import {Resolver} from '@sliders/asset-library';
import type {
	AssetRecord,
	BindingRecord,
	ChangesPage,
	CharacterRecord,
	CollectionRecord,
	LibRecord
} from '@sliders/asset-library';
import {poseAssets} from '@sliders/scene-types';
import type {AssetMetaRow, Manifest} from '../types';

function row(
	asset: AssetRecord,
	own: string,
	owner: string | undefined
): AssetMetaRow {
	return {
		...(asset.animated ? {animated: true} : {}),
		...(asset.collection === own ? {} : {attached: true}),
		bytes: asset.bytes ?? 0,
		h: asset.h ?? 0,
		hash: asset.blob,
		id: asset.id,
		kind: asset.kind ?? 'object',
		mime: asset.mime ?? '',
		name: asset.name,
		...(owner ? {ownerCharacter: owner} : {}),
		...(asset.recipe?.particles
			? {particles: asset.recipe.particles as AssetMetaRow['particles']}
			: {}),
		tags: asset.tags ?? [],
		w: asset.w ?? 0
	};
}

/** Every record, page by page. */
export async function libraryRecords(
	page: (since: number) => Promise<ChangesPage>
): Promise<LibRecord[]> {
	const records = new Map<string, LibRecord>();

	for (let since = 0, more = true; more; ) {
		const {items, seq, more: next} = await page(since);

		items.forEach(({record}) => records.set(`${record.type}/${record.id}`, record));
		more = next && seq > since;
		since = seq;
	}

	return [...records.values()];
}

/** Undefined: the library does not know the story. */
export function libraryManifest(
	records: Iterable<LibRecord>,
	storyId: string
): Manifest | undefined {
	const live = [...records].filter(record => !record.deleted);
	const binding = live.find(
		(record): record is BindingRecord =>
			record.type === 'binding' && record.id === storyId
	);

	if (!binding) {
		return undefined;
	}

	const assets = live.filter((r): r is AssetRecord => r.type === 'asset');
	const characters = live.filter(
		(r): r is CharacterRecord => r.type === 'character'
	);
	const collections = live.filter(
		(r): r is CollectionRecord => r.type === 'collection'
	);
	const owners = new Map<string, string>();

	for (const character of characters) {
		for (const pose of Object.values(character.poses ?? {})) {
			poseAssets(pose).forEach(id => owners.set(id, character.charId));
		}
	}

	const resolver = new Resolver({assets, binding, characters, collections});
	const manifest: Manifest = {
		assets: [],
		characters: [],
		library: true,
		missing: [],
		rev: 0,
		version: 1
	};
	const shadowed: AssetMetaRow[] = [];
	const qualified = {
		assets: {} as Record<string, string>,
		characters: {} as Record<string, string>
	};
	const holders = new Map<string, CollectionRecord[]>();

	for (const collection of resolver.order()) {
		const hold = (name: string) =>
			holders.set(name, [...(holders.get(name) ?? []), collection]);

		for (const asset of assets) {
			if (asset.collection !== collection.id) {
				continue;
			}

			const first = resolver.resolve(asset.name)?.hit.record.id === asset.id;

			(first ? manifest.assets : shadowed).push(
				row(asset, binding.own, owners.get(asset.id))
			);
			qualified.assets[`${collection.name}/${asset.name}`] = asset.id;
			hold(asset.name);
		}

		for (const {charId, ...rest} of characters) {
			if (rest.collection !== collection.id) {
				continue;
			}

			if (resolver.resolve(charId)?.hit.record.id === rest.id) {
				manifest.characters.push({...rest, id: charId, name: charId});
			}

			qualified.characters[`${collection.name}/${charId}`] = charId;
			hold(charId);
		}
	}

	const ambiguous = [...holders].filter(
		([, held]) => held.length > 1 && held[0].id !== binding.own
	);

	return {
		...manifest,
		...(ambiguous.length
			? {
					ambiguous: Object.fromEntries(
						ambiguous.map(([name, held]) => [name, held.map(c => c.name)])
					)
			  }
			: {}),
		qualified,
		...(shadowed.length ? {shadowed} : {})
	};
}
