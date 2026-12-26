import {render, screen} from '@testing-library/react';
import * as React from 'react';
import {AssetSizeChip} from '../asset-size-chip';

const still = (bytes: number) => ({bytes, kind: 'bg', mime: 'image/webp'});

describe('<AssetSizeChip>', () => {
	it('draws nothing for art of a fine size, or none', () => {
		render(<AssetSizeChip assets={[still(1_000_000)]} />);
		render(<AssetSizeChip assets={[]} />);
		expect(screen.queryByTestId('asset-size-chip')).not.toBeInTheDocument();
	});

	it('says so, with the hint for the heaviest one', () => {
		render(
			<AssetSizeChip
				assets={[still(3_000_000), {...still(12_000_000), animated: true}]}
			/>
		);
		expect(screen.getByTestId('asset-size-chip')).toHaveTextContent(
			'dialogs.slidersAssets.tooLarge.hint.animated'
		);
	});
});
