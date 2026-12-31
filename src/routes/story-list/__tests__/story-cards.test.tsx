import {fireEvent, render, screen} from '@testing-library/react';
import {createMemoryHistory, MemoryHistory} from 'history';
import {axe} from 'jest-axe';
import * as React from 'react';
import {Router} from 'react-router-dom';
import type {ServerClient} from '../../../store/persistence/server/client';
import type {StoryIndexEntry} from '../../../store/persistence/server/server.types';
import {testSyncContext} from '../../../store/persistence/server/test-fixtures';
import {ServerSyncContext} from '../../../store/persistence/server/use-server-sync';
import {useStoryLaunch} from '../../../store/use-story-launch';
import {
	fakePrefs,
	FakeStateProvider,
	FakeStateProviderProps,
	fakeStory,
	PrefInspector,
	StoryInspector
} from '../../../test-util';
import {StoryCards, StoryCardsProps} from '../story-cards';

jest.mock('../../../dialogs/server-conflict/server-conflict', () => {
	const react = jest.requireActual('react');

	return {
		ServerConflictDialog: (props: {storyId: string}) =>
			react.createElement('div', {
				'data-testid': `mock-server-conflict-dialog-${props.storyId}`
			})
	};
});
jest.mock('../../../components/story/ghost-story-card');
jest.mock('../../../components/story/story-card');
jest.mock('../../../store/use-story-launch');

function fakeGhost(props?: Partial<StoryIndexEntry>): StoryIndexEntry {
	return {
		assetBytes: 0,
		assetCount: 0,
		bytes: 1000,
		deleted: false,
		id: 'mock-ghost-id',
		ifid: 'mock-ghost-ifid',
		lastClient: 'mira',
		name: 'mock-ghost-name',
		passageCount: 3,
		rev: 1,
		updatedAt: '2026-08-21T10:12:00.000Z',
		...props
	};
}

describe('<StoryCards>', () => {
	const useStoryLaunchMock = useStoryLaunch as jest.Mock;
	let playStory: jest.Mock;
	let testStory: jest.Mock;

	beforeEach(() => {
		playStory = jest.fn();
		testStory = jest.fn();
		useStoryLaunchMock.mockReturnValue({playStory, testStory});
	});

	async function renderComponent(
		props?: Partial<StoryCardsProps>,
		contexts?: FakeStateProviderProps,
		history?: MemoryHistory
	) {
		const result = render(
			<Router history={history ?? createMemoryHistory()}>
				<FakeStateProvider {...contexts}>
					<StoryCards
						onSelectStory={jest.fn()}
						stories={[fakeStory()]}
						{...props}
					/>
					<StoryInspector />
					<PrefInspector name="storyTagColors" />
				</FakeStateProvider>
			</Router>
		);

		return result;
	}

	it('renders a card for every story in props', async () => {
		const stories = [fakeStory(), fakeStory()];

		await renderComponent({stories});
		expect(
			screen.getByTestId(`mock-story-card-${stories[0].id}`)
		).toBeInTheDocument();
		expect(
			screen.getByTestId(`mock-story-card-${stories[1].id}`)
		).toBeInTheDocument();
	});

	it("changes a tag color it's changed in a card", async () => {
		renderComponent(
			{},
			{
				prefs: fakePrefs({storyTagColors: {'mock-existing-tag': 'red'}})
			}
		);
		expect(
			JSON.parse(
				screen.getByTestId('pref-inspector-storyTagColors').textContent!
			)
		).toEqual({
			'mock-existing-tag': 'red'
		});
		fireEvent.click(screen.getByText('onChangeTagColor'));
		expect(
			JSON.parse(
				screen.getByTestId('pref-inspector-storyTagColors').textContent!
			)
		).toEqual({
			'mock-existing-tag': 'red',
			'mock-tag': 'mock-tag-color'
		});
	});

	it('removes a story tag when it is removed in a card', async () => {
		const stories = [fakeStory()];

		stories[0].tags = ['mock-tag', 'mock-tag-2'];
		renderComponent({stories}, {stories});
		expect(screen.getByTestId('story-inspector-default').dataset.tags).toBe(
			'mock-tag mock-tag-2'
		);
		fireEvent.click(screen.getByText('onRemoveTag'));
		expect(screen.getByTestId('story-inspector-default').dataset.tags).toBe(
			'mock-tag-2'
		);
	});

	it('navigates to /stories/:id when a story is edited', async () => {
		const history = createMemoryHistory();
		const stories = [fakeStory()];

		await renderComponent({stories}, {}, history);
		fireEvent.click(screen.getByText('onEdit'));
		expect(history.location.pathname).toBe(`/stories/${stories[0].id}`);
	});

	it('does not label a single group', async () => {
		await renderComponent({stories: [fakeStory()]});
		expect(
			screen.queryByText('routes.storyList.server.groupLocal')
		).not.toBeInTheDocument();
	});

	it('pins synced stories into their own labelled group', async () => {
		const synced = fakeStory();
		const local = fakeStory();

		await renderComponent({stories: [local], syncedStories: [synced]});

		const groups = screen.getAllByText(/routes.storyList.server.group/);

		expect(groups.length).toBe(2);
		expect(screen.getByTestId('story-group-synced')).toBeInTheDocument();
		expect(
			screen
				.getByTestId('story-group-synced')
				.querySelector(`[data-testid="mock-story-card-${synced.id}"]`)
		).toBeInTheDocument();
		expect(
			screen
				.getByTestId('story-group-local')
				.querySelector(`[data-testid="mock-story-card-${local.id}"]`)
		).toBeInTheDocument();
	});

	it('renders ghost cards last, in their own group', async () => {
		const ghost = fakeGhost();

		await renderComponent({ghosts: [ghost], stories: [fakeStory()]});

		const ghostGroup = screen.getByTestId('story-group-ghosts');

		expect(
			ghostGroup.querySelector(
				`[data-testid="mock-ghost-story-card-${ghost.id}"]`
			)
		).toBeInTheDocument();
		expect(
			screen
				.getByTestId('story-group-local')
				.compareDocumentPosition(ghostGroup) & Node.DOCUMENT_POSITION_FOLLOWING
		).toBeTruthy();
	});

	it('checks a ghost out when its card asks to', async () => {
		const ghost = fakeGhost();
		const onCheckOutGhost = jest.fn();

		await renderComponent({ghosts: [ghost], onCheckOutGhost});
		fireEvent.click(screen.getByText('onCheckOut'));
		expect(onCheckOutGhost).toHaveBeenCalledWith(ghost);
	});

	it('turns a checked-out ghost into its story card in place', async () => {
		const first = fakeGhost({id: 'g1', updatedAt: '2026-08-23T00:00:00.000Z'});
		const second = fakeGhost({id: 'g2', updatedAt: '2026-08-22T00:00:00.000Z'});
		const third = fakeGhost({id: 'g3', updatedAt: '2026-08-21T00:00:00.000Z'});
		const cards = (props: Partial<StoryCardsProps>) => (
			<Router history={createMemoryHistory()}>
				<FakeStateProvider>
					<StoryCards onSelectStory={jest.fn()} stories={[]} {...props} />
				</FakeStateProvider>
			</Router>
		);
		const {rerender} = render(cards({ghosts: [first, second, third]}));

		fireEvent.click(screen.getAllByText('onCheckOut')[1]);
		rerender(
			cards({
				ghosts: [first, third],
				syncedStories: [{...fakeStory(), id: 'g2', sync: true}]
			})
		);
		expect(
			[
				...screen
					.getByTestId('story-group-ghosts')
					.querySelectorAll('[data-testid^="mock-"]')
			].map(card => card.getAttribute('data-testid'))
		).toEqual([
			'mock-ghost-story-card-g1',
			'mock-story-card-g2',
			'mock-ghost-story-card-g3'
		]);
		expect(screen.queryByTestId('story-group-synced')).toBeNull();
	});

	it('deletes a ghost when its card asks to', async () => {
		const ghost = fakeGhost();
		const onDeleteGhost = jest.fn();

		await renderComponent({ghosts: [ghost], onDeleteGhost});
		fireEvent.click(screen.getByText('onDelete'));
		expect(onDeleteGhost).toHaveBeenCalledWith(ghost);
	});

	it('offers no ghost delete without a handler', async () => {
		await renderComponent({ghosts: [fakeGhost()]});
		expect(screen.queryByText('onDelete')).not.toBeInTheDocument();
	});

	it("fetches a ghost's creation date from its revisions on peek", async () => {
		const ghost = fakeGhost({rev: 9});
		const listRevisions = jest.fn().mockResolvedValue({
			current: 9,
			revisions: [
				{at: '2026-08-02T00:00:00.000Z', rev: 4},
				{at: '2026-08-01T00:00:00.000Z', rev: 1}
			]
		});

		render(
			<Router history={createMemoryHistory()}>
				<FakeStateProvider>
					<ServerSyncContext.Provider
						value={testSyncContext({
							client: {listRevisions} as unknown as ServerClient
						})}
					>
						<StoryCards
							ghosts={[ghost]}
							index={[ghost]}
							onSelectStory={jest.fn()}
							stories={[]}
						/>
					</ServerSyncContext.Provider>
				</FakeStateProvider>
			</Router>
		);
		fireEvent.click(screen.getByText('onPeekCreated'));
		fireEvent.click(screen.getByText('onPeekCreated'));
		expect(
			await screen.findByText('created 2026-08-01T00:00:00.000Z')
		).toBeInTheDocument();
		expect(listRevisions).toHaveBeenCalledTimes(1);
		expect(listRevisions).toHaveBeenCalledWith(ghost.id);
	});

	it('opens the conflict dialog for the story of the card', async () => {
		const story = fakeStory();

		await renderComponent({stories: [story]});
		fireEvent.click(screen.getByText('onResolveConflict'));
		expect(
			await screen.findByTestId(`mock-server-conflict-dialog-${story.id}`)
		).toBeInTheDocument();
	});

	it('looks for a public page only of stories the server has', async () => {
		const [there, here] = [fakeStory(), fakeStory()];

		render(
			<Router history={createMemoryHistory()}>
				<FakeStateProvider>
					<ServerSyncContext.Provider
						value={testSyncContext({
							client: {url: 'https://x'} as unknown as ServerClient
						})}
					>
						<StoryCards
							index={[fakeGhost({id: there.id})]}
							onSelectStory={jest.fn()}
							stories={[there, here]}
						/>
					</ServerSyncContext.Provider>
				</FakeStateProvider>
			</Router>
		);
		expect(
			screen.getByTestId(`mock-story-card-${there.id}`)
		).toHaveTextContent('has onLoadPublicPage');
		expect(
			screen.getByTestId(`mock-story-card-${here.id}`)
		).not.toHaveTextContent('has onLoadPublicPage');
	});

	it('renders no ghost group when there are no ghosts', async () => {
		await renderComponent({ghosts: []});
		expect(screen.queryByTestId('story-group-ghosts')).not.toBeInTheDocument();
	});

	it('draws one named section per group, server stories in it too', async () => {
		const local = {...fakeStory(), group: 'B'};
		const synced = {...fakeStory(), group: 'A', sync: true};
		const none = fakeStory();

		const {container} = await renderComponent({
			ghosts: [fakeGhost({group: 'B'})],
			grouped: true,
			stories: [local, none],
			syncedStories: [synced]
		});

		const sections = screen.getAllByTestId('story-group');

		expect(
			sections.map(section => section.querySelector('h2')!.textContent)
		).toEqual(['A 1', 'B 2', 'routes.storyList.noGroup 1']);
		expect(
			sections[1].querySelector(
				'[data-testid="mock-ghost-story-card-mock-ghost-id"]'
			)
		).toBeInTheDocument();
		expect(screen.queryByTestId('story-group-local')).toBeNull();
		expect(await axe(container)).toHaveNoViolations();
	});

	it('is accessible', async () => {
		const {container} = await renderComponent();

		expect(await axe(container)).toHaveNoViolations();
	});

	it('is accessible with every group present', async () => {
		const {container} = await renderComponent({
			ghosts: [fakeGhost()],
			stories: [fakeStory()],
			syncedStories: [fakeStory()]
		});

		expect(await axe(container)).toHaveNoViolations();
	});
});
