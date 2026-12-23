import {render, screen, waitFor} from '@testing-library/react';
import * as React from 'react';
import {testStory, storyWithText} from '../../persistence/server/test-fixtures';
import type {Story} from '../../stories';
import {onLibraryEngineChange} from '../engine-registry';
import {storyAssetStore} from '../story-asset-store';
import {useStoryCover} from '../use-story-cover';

jest.mock('../story-asset-store');
jest.mock('../engine-registry');

const Probe: React.FC<{story: Story}> = ({story}) => (
	<p>{useStoryCover(story) ?? 'none'}</p>
);

describe('useStoryCover', () => {
	const store = {meta: jest.fn(), url: jest.fn()};
	let change: (event: {ids: string[]}) => void;

	beforeEach(() => {
		(storyAssetStore as jest.Mock).mockReturnValue(store);
		(onLibraryEngineChange as jest.Mock).mockImplementation(listener => {
			change = listener;
			return () => undefined;
		});
		(
			jest.requireMock('../engine-registry').onLibraryEngineSwap as jest.Mock
		).mockReturnValue(() => undefined);
	});

	it('asks the library nothing for a story without a cover', () => {
		render(<Probe story={testStory()} />);
		expect(screen.getByText('none')).toBeInTheDocument();
		expect(store.meta).not.toHaveBeenCalled();
	});

	it('reads one file: the cover', async () => {
		store.meta.mockResolvedValue({id: 'asset-1', mime: 'image/webp'});
		store.url.mockResolvedValue('blob:cover');
		render(
			<Probe story={storyWithText('s', "sliders.cover: 'robot'\n--\nhi")} />
		);
		expect(await screen.findByText('blob:cover')).toBeInTheDocument();
		expect(store.meta).toHaveBeenCalledWith('robot');
		expect(store.url.mock.calls).toEqual([['asset-1']]);
	});

	it('finds the cover when its record arrives later', async () => {
		store.meta.mockResolvedValue(undefined);
		render(
			<Probe story={storyWithText('s', "sliders.cover: 'robot'\n--\nhi")} />
		);
		await waitFor(() => expect(store.meta).toHaveBeenCalledTimes(1));
		store.meta.mockResolvedValue({id: 'asset-1', mime: 'image/webp'});
		store.url.mockResolvedValue('blob:cover');
		change({ids: ['asset-1']});
		expect(await screen.findByText('blob:cover')).toBeInTheDocument();
	});
});
