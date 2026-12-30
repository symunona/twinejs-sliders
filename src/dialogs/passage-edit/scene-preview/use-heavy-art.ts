import {groupRefs} from '@sliders/scene-types';
import type {EntityId, Stage, StageEntity} from '@sliders/scene-types';
import {drawnPoseImages} from '@sliders/story-map';
import type {AssetCatalog} from '@sliders/story-map';
import * as React from 'react';
import {
	useAssetStore,
	useLibraryVersion
} from '../../sliders-assets/asset-store-context';
import {heaviest} from '../../sliders-assets/heavy-mark';
import type {HeavyAsset} from '../../sliders-assets/heavy-mark';
import {storyCatalog} from '../../sliders-assets/story-catalog';

export interface HeavyArt {
	bg?: HeavyAsset;
	entities: ReadonlyMap<EntityId, HeavyAsset>;
}

const NONE: HeavyArt = {entities: new Map()};

function heavyEntity(
	entity: StageEntity,
	catalog: AssetCatalog
): HeavyAsset | undefined {
	// Linked, or words: no picture of ours.
	if (entity.video || entity.text) {
		return undefined;
	}

	if (entity.group) {
		return heaviest(
			groupRefs(entity).flatMap(
				ref => catalog.byId.get(ref) ?? catalog.byName.get(ref) ?? []
			)
		);
	}

	const character =
		entity.kind === 'prop' ? undefined : catalog.characters.get(entity.ref);

	if (character) {
		const poses = entity.steps?.length
			? entity.steps.map(step => step.name)
			: [entity.pose];

		return heaviest(
			poses
				.flatMap(pose => drawnPoseImages(character, pose))
				.flatMap(id => catalog.byId.get(id) ?? [])
		);
	}

	const asset = catalog.byId.get(entity.ref) ?? catalog.byName.get(entity.ref);

	return asset && heaviest([asset]);
}

/** Which things on this stage draw an animated picture over the limit. */
export function heavyArt(stage: Stage, catalog: AssetCatalog): HeavyArt {
	const bg = stage.bg
		? catalog.byId.get(stage.bg) ?? catalog.byName.get(stage.bg)
		: undefined;
	const entities = new Map<EntityId, HeavyAsset>();

	for (const [id, entity] of Object.entries(stage.entities ?? {})) {
		const heavy = heavyEntity(entity, catalog);

		if (heavy) {
			entities.set(id, heavy);
		}
	}

	return {bg: bg && heaviest([bg]), entities};
}

/**
 * Live: off the library's own records, so another asset in the scene, or other bytes behind
 * the same one, answers at once. Size and animated are on the record, no file is fetched.
 */
export function useHeavyArt(stage: Stage): HeavyArt {
	const store = useAssetStore();
	const version = useLibraryVersion();
	const [catalog, setCatalog] = React.useState<AssetCatalog>();

	React.useEffect(() => {
		let current = true;

		storyCatalog(store).then(
			next => current && setCatalog(next),
			error => console.error('Could not look for heavy pictures', error)
		);

		return () => {
			current = false;
		};
	}, [store, version]);

	return React.useMemo(
		() => (catalog ? heavyArt(stage, catalog) : NONE),
		[catalog, stage]
	);
}
