import {act, fireEvent, render, screen, within} from '@testing-library/react';
import {axe} from 'jest-axe';
import * as React from 'react';
import {fakeStory} from '../../../test-util';
import {Story} from '../../../store/stories';
import {useStoryCover} from '../../../store/asset-library/use-story-cover';
import {publicPageChanged} from '../../../store/persistence/server/public-cover';
import {StoryCard, StoryCardProps} from '../story-card';

jest.mock('../../../store/asset-library/use-story-cover');
jest.mock('../../tag/tag-button');
jest.mock('../../../util/is-electron');
jest.mock('../story-preview');

describe('<StoryCard>', () => {
	function renderComponent(props?: Partial<StoryCardProps>) {
		return render(
			<StoryCard
				onChangeTagColor={jest.fn()}
				onEdit={jest.fn()}
				onRemoveTag={jest.fn()}
				onSelect={jest.fn()}
				story={fakeStory()}
				storyTagColors={{}}
				{...props}
			/>
		);
	}

	it('renders the story name', () => {
		const story = fakeStory();

		renderComponent({story});
		expect(screen.getByText(story.name)).toBeInTheDocument();
	});

	it('renders a preview of the story', () => {
		const story = fakeStory();

		renderComponent({story});
		expect(
			screen.getByTestId(`mock-story-preview-${story.name}`)
		).toBeInTheDocument();
	});

	it('renders a count of passages in the story', () => {
		renderComponent();
		expect(
			screen.getByText('components.storyCard.passageCount', {exact: false})
		).toBeInTheDocument();
	});

	it("renders the story's last update", () => {
		renderComponent();
		expect(
			screen.getByText('components.storyCard.lastUpdated', {exact: false})
		).toBeInTheDocument();
	});

	it('renders who created and who last edited the story', () => {
		renderComponent({createdBy: 'mira', lastEditedBy: 'bob'});
		expect(screen.getByTestId('story-card-created-by')).toHaveTextContent(
			'components.storyCard.createdBy'
		);
		expect(
			screen.getByTestId('story-card-last-edited-by')
		).toHaveTextContent('components.storyCard.lastEditedBy');
	});

	it('renders no authors for a story the server does not have', () => {
		renderComponent();
		expect(
			screen.queryByTestId('story-card-created-by')
		).not.toBeInTheDocument();
		expect(
			screen.queryByTestId('story-card-last-edited-by')
		).not.toBeInTheDocument();
	});

	it('renders a tag button for every tag the story has', () => {
		const story = fakeStory();

		story.tags = ['mock-tag-1', 'mock-tag-2'];

		renderComponent({story});
		expect(
			screen.getByTestId('mock-tag-button-mock-tag-1')
		).toBeInTheDocument();
		expect(
			screen.getByTestId('mock-tag-button-mock-tag-2')
		).toBeInTheDocument();
	});

	it('folds many tags, versions last, and unfolds them without selecting', () => {
		const onSelect = jest.fn();
		const story = fakeStory();

		story.tags = ['ver:1', 'a', 'b', 'c', 'd', 'e'];
		renderComponent({onSelect, story});
		expect(screen.getByTestId('mock-tag-button-a')).toBeInTheDocument();
		expect(screen.queryByTestId('mock-tag-button-ver:1')).toBeNull();
		fireEvent.click(screen.getByText('components.storyCard.moreTags'));
		expect(screen.getByTestId('mock-tag-button-ver:1')).toBeInTheDocument();
		expect(onSelect).not.toHaveBeenCalled();
	});

	it('shows the cover instead of the preview when the story has one', () => {
		(useStoryCover as jest.Mock).mockReturnValue('blob:mock-cover');

		const story = fakeStory();

		renderComponent({story});
		expect(screen.getByTestId('story-card-cover')).toHaveAttribute(
			'src',
			'blob:mock-cover'
		);
		fireEvent.error(screen.getByTestId('story-card-cover'));
		expect(
			screen.getByTestId(`mock-story-preview-${story.name}`)
		).toBeInTheDocument();
	});

	it('calls the onSelect prop when the card is clicked', () => {
		const story = fakeStory();
		const onSelect = jest.fn();

		renderComponent({story, onSelect});
		expect(onSelect).not.toHaveBeenCalled();
		fireEvent.click(screen.getByText(story.name));
		expect(onSelect).toHaveBeenCalledTimes(1);
	});

	it('calls the onEdit prop when the card is double-clicked', () => {
		const story = fakeStory();
		const onEdit = jest.fn();

		renderComponent({story, onEdit});
		expect(onEdit).not.toHaveBeenCalled();
		fireEvent.dblClick(screen.getByText(story.name));
		expect(onEdit).toHaveBeenCalledTimes(1);
	});

	it('calls the onChangeTagColor prop when a tag color is edited', () => {
		const onChangeTagColor = jest.fn();
		const story = fakeStory();

		story.tags = ['mock-tag'];
		renderComponent({onChangeTagColor, story});
		expect(onChangeTagColor).not.toHaveBeenCalled();

		const tagButton = within(screen.getByTestId('mock-tag-button-mock-tag'));

		fireEvent.click(tagButton.getByText('onChangeColor'));
		expect(onChangeTagColor.mock.calls).toEqual([['mock-tag', 'mock-color']]);
	});

	it('calls the onRemoveTag prop when a tag is removed', () => {
		const onRemoveTag = jest.fn();
		const story = fakeStory();

		story.tags = ['mock-tag'];
		renderComponent({onRemoveTag, story});
		expect(onRemoveTag).not.toHaveBeenCalled();

		const tagButton = within(screen.getByTestId('mock-tag-button-mock-tag'));

		fireEvent.click(tagButton.getByText('onRemove'));
		expect(onRemoveTag.mock.calls).toEqual([['mock-tag']]);
	});

	it('renders no sync badge for a story with no server record', () => {
		renderComponent();
		expect(
			screen.queryByTestId('story-card-sync-badge')
		).not.toBeInTheDocument();
	});

	it('renders a sync badge for a story marked to sync', () => {
		renderComponent({story: {...fakeStory(), sync: true}});
		expect(screen.getByTestId('story-card-sync-badge').dataset.syncState).toBe(
			'idle'
		);
	});

	it("renders the sync record's state in the badge", () => {
		const story = fakeStory();

		renderComponent({
			story,
			syncRecord: {
				pushedHash: 'mock-hash',
				rev: 3,
				state: 'conflict',
				storyId: story.id
			}
		});
		expect(screen.getByTestId('story-card-sync-badge').dataset.syncState).toBe(
			'conflict'
		);
	});

	describe('when published or in conflict', () => {
		const conflicted = (story: Story) => ({
			story,
			syncRecord: {
				pushedHash: 'mock-hash',
				rev: 3,
				state: 'conflict' as const,
				storyId: story.id
			}
		});
		const card = () => document.querySelector('.story-card');

		it('says it is published without a time when the page has none', async () => {
			renderComponent({onLoadPublicPage: jest.fn().mockResolvedValue({})});
			expect(
				await screen.findByText('components.storyCard.published')
			).toBeInTheDocument();
			expect(card()).toHaveClass('published');
		});

		it('is plain when there is no public page and no conflict', async () => {
			renderComponent({
				onLoadPublicPage: jest.fn().mockResolvedValue(null),
				onResolveConflict: jest.fn()
			});
			await act(() => Promise.resolve());
			expect(card()).not.toHaveClass('published');
			expect(card()).not.toHaveClass('conflict');
			expect(screen.queryByTestId('story-card-published')).toBeNull();
			expect(screen.queryByTestId('story-card-resolve')).toBeNull();
		});

		it('turns published when published here, and stays so when a read fails', async () => {
			const onLoadPublicPage = jest.fn().mockResolvedValue(null);

			renderComponent({onLoadPublicPage});
			await act(() => Promise.resolve());
			expect(card()).not.toHaveClass('published');
			onLoadPublicPage.mockResolvedValue({});
			await act(async () => publicPageChanged('https://x', 'y'));
			expect(card()).toHaveClass('published');
			onLoadPublicPage.mockResolvedValue(undefined);
			await act(async () => publicPageChanged('https://x', 'y'));
			expect(card()).toHaveClass('published');
		});

		it('offers to resolve a conflict without selecting or opening the story', () => {
			const onEdit = jest.fn();
			const onResolveConflict = jest.fn();
			const onSelect = jest.fn();

			renderComponent({
				...conflicted(fakeStory()),
				onEdit,
				onResolveConflict,
				onSelect
			});
			expect(card()).toHaveClass('conflict');

			const button = screen.getByText('routes.storyList.server.resolve');

			fireEvent.click(button);
			fireEvent.doubleClick(button);
			fireEvent.keyDown(button, {key: 'Enter'});
			expect(onResolveConflict).toHaveBeenCalledTimes(1);
			expect(onSelect).not.toHaveBeenCalled();
			expect(onEdit).not.toHaveBeenCalled();
		});

		it('says both when published and in conflict', async () => {
			renderComponent({
				...conflicted(fakeStory()),
				onLoadPublicPage: jest.fn().mockResolvedValue({}),
				onResolveConflict: jest.fn()
			});
			expect(
				await screen.findByTestId('story-card-published')
			).toBeInTheDocument();
			expect(card()).toHaveClass('conflict', 'published');
			expect(screen.getByTestId('story-card-resolve')).toBeInTheDocument();
		});
	});

	it("renders other editors' initials in the badge", () => {
		const story = fakeStory();

		renderComponent({
			presence: [{id: 'mock-id', name: 'mira'}],
			story,
			syncRecord: {
				pushedHash: 'mock-hash',
				rev: 3,
				state: 'idle',
				storyId: story.id
			}
		});
		expect(screen.getByTestId('story-card-sync-presence').textContent).toBe(
			'M'
		);
	});

	describe('while the story is being checked out', () => {
		it('shows a loader', () => {
			renderComponent({loading: {done: 1, phase: 'story', total: 2}});
			expect(
				screen.getByText('components.storyCard.loadingAssets')
			).toBeInTheDocument();
			expect(screen.getByTestId('story-card-loading-progress')).toHaveValue(
				0.5
			);
		});

		it('cannot be selected or opened', () => {
			const onEdit = jest.fn();
			const onSelect = jest.fn();

			renderComponent({
				loading: {done: 0, phase: 'story', total: 3},
				onEdit,
				onSelect
			});

			const card = screen.getByRole('button', {name: /.+/});

			fireEvent.click(card);
			fireEvent.doubleClick(card);
			expect(onSelect).not.toHaveBeenCalled();
			expect(onEdit).not.toHaveBeenCalled();
		});
	});

	it('shows no loader when the story is complete', () => {
		renderComponent();
		expect(screen.queryByTestId('story-card-loading')).not.toBeInTheDocument();
	});

	it('is accessible', async () => {
		const {container} = renderComponent();

		expect(await axe(container)).toHaveNoViolations();
	});
});
