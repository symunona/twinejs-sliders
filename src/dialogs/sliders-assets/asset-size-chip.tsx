import {bytesLabel, oversizedAsset} from '@sliders/story-map';
import type {SizedAsset} from '@sliders/story-map';
import {IconAlertTriangle} from '@tabler/icons';
import * as React from 'react';
import {useTranslation} from 'react-i18next';

export interface AssetSizeChipProps {
	/** One asset for its own tile, every pose image for a character's. */
	assets: SizedAsset[];
}

/** On a tile whose art is too large for a slide: the size, and what to do about it. */
export const AssetSizeChip: React.FC<AssetSizeChipProps> = ({assets}) => {
	const {t} = useTranslation();
	const worst = assets
		.map(oversizedAsset)
		.filter((one): one is NonNullable<typeof one> => !!one)
		.sort((a, b) => b.bytes - a.bytes)[0];

	if (!worst) {
		return null;
	}

	return (
		<div className="sliders-tile-heavy" data-testid="asset-size-chip">
			<span className="sliders-tile-heavy-size">
				<IconAlertTriangle />
				{t('dialogs.slidersAssets.tooLarge.chip', {
					size: bytesLabel(worst.bytes)
				})}
			</span>
			<span>
				{t(`dialogs.slidersAssets.tooLarge.hint.${worst.sizeClass}`, {
					limit: bytesLabel(worst.limit)
				})}
			</span>
		</div>
	);
};
