import {parseScene} from '@sliders/scene-schema';
import {catalogFromManifest} from '@sliders/story-map';
import {act, render, screen} from '@testing-library/react';
import * as React from 'react';
import {storyCatalog} from '../../../sliders-assets/story-catalog';
import {SceneWeightWarning} from '../scene-weight-warning';

jest.mock('../../../sliders-assets/story-catalog');
jest.mock('../../../sliders-assets/asset-store-context', () => {
	const store = {};

	return {useAssetStore: () => store, useLibraryVersion: () => 0};
});

const row = (name: string, bytes: number) => ({
	bytes,
	h: 1,
	hash: name,
	id: `a_${name}`,
	kind: 'bg',
	mime: 'image/webp',
	name,
	tags: [],
	w: 1
});

beforeEach(async () => {
	(storyCatalog as jest.Mock).mockResolvedValue(
		await catalogFromManifest({
			assets: [row('big', 4_000_000), row('huge', 16_000_000), row('ok', 9)],
			characters: [],
			missing: [],
			rev: 0,
			version: 1
		})
	);
});

async function renderScene(yaml: string) {
	const {scene} = parseScene(yaml);

	render(
		<SceneWeightWarning
			passages={[{name: 'Base', text: '[scene]\nbg: big\n'}]}
			scene={scene}
		/>
	);
	await act(async () => undefined);
}

const warning = () => screen.queryByTestId('scene-weight-warning');

describe('<SceneWeightWarning>', () => {
	it('is quiet when nothing is over', async () => {
		await renderScene('bg: ok');
		expect(warning()).not.toBeInTheDocument();
	});

	it('lists the oversized asset with its size', async () => {
		await renderScene('bg: big');
		expect(warning()).toHaveTextContent('weight.assets');
		expect(warning()).toHaveTextContent('big: 4.0 MB');
	});

	it('counts art inherited through from:, whatever the case', async () => {
		await renderScene('from: base');
		expect(warning()).toHaveTextContent('big: 4.0 MB');
	});

	it('says the slide is heavy when the total is over', async () => {
		await renderScene('bg: huge');
		expect(warning()).toHaveTextContent('weight.slide');
	});
});
