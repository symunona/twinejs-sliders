import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import * as React from 'react';
import {unbindStory} from '../../../store/asset-library/engine-registry';
import {FakeStateProvider, fakeStory} from '../../../test-util';
import {PurgeStoryDialog} from '../purge-story';

const mockUseServerSync = jest.fn();

jest.mock('../../../store/persistence/server', () => ({
	...jest.requireActual('../../../store/persistence/server'),
	useServerSyncContext: () => mockUseServerSync()
}));
jest.mock('../../../store/asset-library/engine-registry', () => ({
	...jest.requireActual('../../../store/asset-library/engine-registry'),
	unbindStory: jest.fn().mockResolvedValue(undefined)
}));

const k = 'dialogs.purgeStory.';

describe('<PurgeStoryDialog>', () => {
	const story = fakeStory(1);
	const purge = jest.fn();
	const onClose = jest.fn();

	beforeEach(() => {
		jest.clearAllMocks();
		purge.mockResolvedValue(undefined);
		(unbindStory as jest.Mock).mockResolvedValue(undefined);
	});

	function renderComponent(options: {
		client?: Record<string, unknown> | null;
		local?: boolean;
		others?: string[];
		server?: boolean | 'deleted';
	}) {
		const {local = true, others = [], server = true} = options;
		const client =
			options.client === null
				? undefined
				: {
						getStory: jest.fn().mockResolvedValue({rev: 1, story}),
						listStories: jest
							.fn()
							.mockResolvedValue(
								server ? [{deleted: server === 'deleted', id: story.id}] : []
							),
						...options.client
				  };

		mockUseServerSync.mockReturnValue({
			actions: {purge},
			client,
			clientsIn: () => others.map(name => ({id: name, name}))
		});

		render(
			<FakeStateProvider stories={local ? [story] : []}>
				<PurgeStoryDialog
					collapsed={false}
					name={story.name}
					onChangeCollapsed={jest.fn()}
					onChangeHighlighted={jest.fn()}
					onChangeMaximized={jest.fn()}
					onChangeProps={jest.fn()}
					onClose={onClose}
					storyId={story.id}
				/>
			</FakeStateProvider>
		);
	}

	const offered = () =>
		['fromClient', 'fromServer', 'fromBoth'].filter(key =>
			screen.queryByText(k + key)
		);

	it('offers nothing until it knows where the story is', async () => {
		renderComponent({});
		expect(offered()).toEqual([]);
		await screen.findByText(`${k}where.both`);
	});

	it('gives three choices when the story is in both places', async () => {
		renderComponent({});
		await screen.findByText(`${k}where.both`);
		expect(offered()).toEqual(['fromClient', 'fromServer', 'fromBoth']);
		expect(screen.queryByText(`${k}unsynced`)).not.toBeInTheDocument();
		expect(screen.queryByText(`${k}maybeUnsynced`)).not.toBeInTheDocument();
	});

	it.each([
		['fromClient', {client: true}, 0],
		['fromServer', {server: true}, 0],
		['fromBoth', {client: true, server: true}, 1]
	])('%s deletes just that', async (key, from, unbound) => {
		renderComponent({});
		fireEvent.click(await screen.findByText(k + key));
		await waitFor(() => expect(onClose).toHaveBeenCalled());
		expect(purge.mock.calls).toEqual([[story.id, from]]);
		expect(unbindStory).toHaveBeenCalledTimes(unbound as number);
	});

	it('only deletes from the server when there is no copy here', async () => {
		renderComponent({local: false});
		await screen.findByText(`${k}where.server`);
		expect(offered()).toEqual(['fromServer']);
	});

	it.each([
		['the server does not list it', {server: false}],
		['the server only has a tombstone', {server: 'deleted' as const}],
		['there is no server', {client: null}]
	])('only deletes from this browser when %s', async (_, options) => {
		renderComponent(options);
		await screen.findByText(`${k}where.client`);
		expect(offered()).toEqual(['fromClient']);
	});

	it('says it does not know, and only deletes here, when the server is away', async () => {
		renderComponent({
			client: {listStories: jest.fn().mockRejectedValue(new Error('offline'))}
		});
		await screen.findByText(`${k}where.unknown`);
		expect(offered()).toEqual(['fromClient']);
		fireEvent.click(screen.getByText(`${k}fromClient`));
		await waitFor(() => expect(onClose).toHaveBeenCalled());
		expect(unbindStory).not.toHaveBeenCalled();
	});

	it('warns when the copy here is different', async () => {
		renderComponent({
			client: {
				getStory: jest
					.fn()
					.mockResolvedValue({rev: 2, story: {...story, script: 'other'}})
			}
		});
		await screen.findByText(`${k}unsynced`);
	});

	it('warns when the copies could not be compared', async () => {
		renderComponent({
			client: {getStory: jest.fn().mockRejectedValue(new Error('no'))}
		});
		await screen.findByText(`${k}maybeUnsynced`);
	});

	it('says who has it open', async () => {
		renderComponent({others: ['mira']});
		await screen.findByText(`${k}openElsewhere`);
	});

	it('stays open and says so when it fails', async () => {
		purge.mockRejectedValue(new Error('nope'));
		renderComponent({});
		fireEvent.click(await screen.findByText(`${k}fromBoth`));
		expect(await screen.findByRole('alert')).toHaveTextContent(`${k}failed`);
		expect(onClose).not.toHaveBeenCalled();
		expect(unbindStory).not.toHaveBeenCalled();
	});
});
