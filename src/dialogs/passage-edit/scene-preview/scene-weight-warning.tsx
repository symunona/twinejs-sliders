import {extractSceneBlock} from '@sliders/scene-index';
import type {IndexedPassage} from '@sliders/scene-index';
import {parseScene} from '@sliders/scene-schema';
import {matchPassageName} from '@sliders/scene-types';
import type {Scene} from '@sliders/scene-types';
import {bytesLabel, SCENE_SIZE_LIMIT, sceneWeight} from '@sliders/story-map';
import type {AssetCatalog} from '@sliders/story-map';
import {IconAlertTriangle} from '@tabler/icons';
import * as React from 'react';
import {useTranslation} from 'react-i18next';
import {
	useAssetStore,
	useLibraryVersion
} from '../../sliders-assets/asset-store-context';
import {storyCatalog} from '../../sliders-assets/story-catalog';
import './scene-weight-warning.css';

export interface SceneWeightWarningProps {
	/** The whole story, so art inherited through `from:` counts. */
	passages?: IndexedPassage[];
	scene?: Scene;
}

/**
 * Bottom-left of the stage: this slide's art is too heavy to load quickly. One line, a
 * click lists the assets. Draws nothing when nothing is over (`asset-size.ts`).
 */
export const SceneWeightWarning: React.FC<SceneWeightWarningProps> = ({
	passages,
	scene
}) => {
	const {t} = useTranslation();
	const store = useAssetStore();
	const version = useLibraryVersion();
	const [catalog, setCatalog] = React.useState<AssetCatalog>();

	React.useEffect(() => {
		let current = true;

		storyCatalog(store).then(
			next => current && setCatalog(next),
			error => console.error('Could not weigh the scene', error)
		);

		return () => {
			current = false;
		};
	}, [store, version]);

	const weight = React.useMemo(() => {
		if (!scene || !catalog) {
			return undefined;
		}

		const texts = new Map(passages?.map(({name, text}) => [name, text]));

		return sceneWeight(scene, catalog, {
			scenes: name => {
				const matched = matchPassageName(texts.keys(), name);
				const text = matched === undefined ? undefined : texts.get(matched);
				const block = text === undefined ? undefined : extractSceneBlock(text);

				return block ? parseScene(block.text).scene : undefined;
			}
		});
	}, [catalog, passages, scene]);

	if (!weight || (weight.oversized.length === 0 && !weight.totalOver)) {
		return null;
	}

	const key = 'dialogs.passageEdit.scenePreview.weight';
	const total = bytesLabel(weight.totalBytes);

	return (
		<details className="scene-weight-warning" data-testid="scene-weight-warning">
			<summary>
				<IconAlertTriangle />
				{weight.totalOver
					? t(`${key}.slide`, {limit: bytesLabel(SCENE_SIZE_LIMIT), total})
					: t(`${key}.assets`, {count: weight.oversized.length, total})}
			</summary>
			{weight.oversized.length > 0 && (
				<ul>
					{weight.oversized.map(asset => (
						<li key={asset.id}>
							<strong>
								{asset.name}: {bytesLabel(asset.bytes)}
							</strong>
							<span>
								{t(`dialogs.slidersAssets.tooLarge.hint.${asset.sizeClass}`, {
									limit: bytesLabel(asset.limit)
								})}
							</span>
						</li>
					))}
				</ul>
			)}
		</details>
	);
};
