import orderBy from 'lodash/orderBy';
import * as React from 'react';
import {useTranslation} from 'react-i18next';
import {MainContent} from '../../components/container/main-content';
import {SafariWarningCard} from '../../components/error';
import {
	AppDonationDialog,
	DialogsContextProvider,
	PurgeStoryDialog,
	useDialogsContext
} from '../../dialogs';
import {StoryCardPresence} from '../../components/story/story-card-sync-badge';
import {
	useServerSyncContext,
	type CheckoutProgress
} from '../../store/persistence/server';
import {usePrefsContext} from '../../store/prefs';
import {useDonationCheck} from '../../store/prefs/use-donation-check';
import {
	deselectAllStories,
	deselectStory,
	selectStory,
	useStoriesContext
} from '../../store/stories';
import {UndoableStoriesContextProvider} from '../../store/undoable-stories';
import {StoryListToolbar} from './toolbar/story-list-toolbar';
import {StoryCards} from './story-cards';
import {StorySearchBox} from './story-search-box';
import {StoryTagFilter} from './story-tag-filter';
import {groupName} from '../../util/story-group';
import {storySearch} from '../../util/story-search';
import {matchesTagFilter} from '../../util/tag-filter';
import {IconX} from '@tabler/icons';
import {IconButton} from '../../components/control/icon-button';
import {ClickAwayListener} from '../../components/click-away-listener';

const noCheckouts: Record<string, CheckoutProgress | undefined> = {};

export const InnerStoryListRoute: React.FC = () => {
	const {dispatch: dialogsDispatch} = useDialogsContext();
	const {dispatch: storiesDispatch, stories} = useStoriesContext();
	const {dispatch: prefsDispatch, prefs} = usePrefsContext();
	const [search, setSearch] = React.useState('');
	const matchesSearch = React.useMemo(() => storySearch(search), [search]);
	const searching = search.trim() !== '';
	const tagged = prefs.storyListTagFilter.length > 0;
	const {actions, connected, ghosts, index, presence, progress, records} =
		useServerSyncContext();
	const {shouldShowDonationPrompt} = useDonationCheck();
	const {t} = useTranslation();

	const checkingOut = progress ?? noCheckouts;

	const selectedStories = React.useMemo(
		() => stories.filter(story => story.selected),
		[stories]
	);

	// Story id -> everyone else in it. The card badge already had a slot for this; all
	// that was missing was somebody to fill it in.
	const storyPresence = React.useMemo(() => {
		const out: Record<string, StoryCardPresence[]> = {};

		for (const client of presence.clients) {
			if (!client.story || client.id === presence.selfId) {
				continue;
			}

			out[client.story] = [
				...(out[client.story] ?? []),
				{id: client.id, name: client.name}
			];
		}

		return out;
	}, [presence]);

	const visibleStories = React.useMemo(() => {
		const filteredStories =
			tagged || searching
				? stories.filter(
						story =>
							(!tagged ||
								matchesTagFilter(story.tags, prefs.storyListTagFilter)) &&
							matchesSearch(story)
					)
				: stories;

		switch (prefs.storyListSort) {
			case 'date':
				return orderBy(filteredStories, ['lastUpdate'], ['desc']);
			case 'name':
				return orderBy(filteredStories, 'name');
		}
	}, [
		matchesSearch,
		prefs.storyListSort,
		prefs.storyListTagFilter,
		searching,
		stories,
		tagged
	]);

	// Checked-out stories are pinned into their own group above everything else, in
	// whatever order the person chose for the rest of the library.

	const syncedStories = React.useMemo(
		() => visibleStories.filter(story => story.sync === true),
		[visibleStories]
	);

	const localStories = React.useMemo(
		() => visibleStories.filter(story => story.sync !== true),
		[visibleStories]
	);

	// Ghosts are what the server has and this browser doesn't. With no connection there is
	// no index to trust, so they simply aren't drawn.

	const serverGhosts = React.useMemo(
		() => (connected ? orderBy(ghosts ?? [], ['updatedAt'], ['desc']) : []),
		[connected, ghosts]
	);

	// An older server does not send tags. A filter that let those stories through would
	// look broken, so they go--and a line under the cards says how many.

	const visibleGhosts = React.useMemo(
		() =>
			tagged || searching
				? serverGhosts.filter(
						entry =>
							checkingOut[entry.id] ||
							((!tagged ||
								(entry.tags &&
									matchesTagFilter(entry.tags, prefs.storyListTagFilter))) &&
								matchesSearch(entry))
					)
				: serverGhosts,
		[
			checkingOut,
			matchesSearch,
			prefs.storyListTagFilter,
			searching,
			serverGhosts,
			tagged
		]
	);
	const untaggedGhosts = tagged
		? serverGhosts.filter(
				entry => !entry.tags && !checkingOut[entry.id] && matchesSearch(entry)
			).length
		: 0;

	// Asked of the whole library, not of what the filters leave: a search that only finds
	// stories without a group should not switch the page to another layout.

	const grouped = React.useMemo(
		() =>
			stories.some(story => groupName(story.group)) ||
			serverGhosts.some(entry => groupName(entry.group)),
		[serverGhosts, stories]
	);
	const shown = visibleStories.length + visibleGhosts.length;

	function clearFilters() {
		setSearch('');
		prefsDispatch({name: 'storyListTagFilter', type: 'update', value: []});
	}
	const tagLists = React.useMemo(
		() => [
			...stories.map(story => story.tags ?? []),
			...serverGhosts.map(entry => entry.tags ?? [])
		],
		[serverGhosts, stories]
	);

	// Any stories no longer visible should be deselected.

	React.useEffect(() => {
		for (const story of selectedStories) {
			if (story.selected && !visibleStories.includes(story)) {
				storiesDispatch(deselectStory(story));
			}
		}
	}, [selectedStories, stories, storiesDispatch, visibleStories]);

	// A story already selected when its checkout starts — a re-checkout of something in
	// the library — would otherwise leave the toolbar acting on it while it downloads.

	React.useEffect(() => {
		for (const story of selectedStories) {
			if (checkingOut[story.id]) {
				storiesDispatch(deselectStory(story));
			}
		}
	}, [checkingOut, selectedStories, storiesDispatch]);

	React.useEffect(() => {
		if (shouldShowDonationPrompt()) {
			dialogsDispatch({type: 'addDialog', component: AppDonationDialog});
		}
	}, [dialogsDispatch, shouldShowDonationPrompt]);

	return (
		// Scope covers the toolbar too--see the story edit route for why.
		<div className="story-list-route" data-hotkey-scope="story-list">
			<StoryListToolbar selectedStories={selectedStories} />
			<ClickAwayListener
				ignoreSelector=".story-card"
				onClickAway={() => storiesDispatch(deselectAllStories())}
			>
				<MainContent
					title={t(
						searching
							? 'routes.storyList.foundTitleCount'
							: tagged
								? 'routes.storyList.taggedTitleCount'
								: 'routes.storyList.titleCount',
						{count: searching ? shown : visibleStories.length}
					)}
				>
					<SafariWarningCard />
					{(stories.length > 0 || serverGhosts.length > 0) && (
						<div className="story-list-filters">
							<StorySearchBox onChange={setSearch} value={search} />
							<StoryTagFilter tagLists={tagLists} />
						</div>
					)}
					<div className="stories">
						{stories.length === 0 && serverGhosts.length === 0 ? (
							<p>{t('routes.storyList.noStories')}</p>
						) : shown === 0 ? (
							<div className="story-list-nothing" data-testid="nothing-matches">
								<p role="status">
									{t(
										!searching
											? 'routes.storyList.nothing'
											: tagged
												? 'routes.storyList.nothingForTagged'
												: 'routes.storyList.nothingFor',
										{search: search.trim()}
									)}
								</p>
								<IconButton
									icon={<IconX />}
									label={t('routes.storyList.showAll')}
									onClick={clearFilters}
								/>
							</div>
						) : (
							<StoryCards
								checkingOut={checkingOut}
								ghosts={visibleGhosts}
								grouped={grouped}
								index={index}
								onCheckOutGhost={entry =>
									actions.checkout(entry.id, {withArt: true})
								}
								onDeleteGhost={entry => actions.removeFromServer(entry.id)}
								onPurge={({id, name}) =>
									dialogsDispatch({
										type: 'addDialog',
										component: PurgeStoryDialog,
										props: {name, storyId: id}
									})
								}
								onSelectStory={story => {
									if (!checkingOut[story.id]) {
										storiesDispatch(selectStory(story, true));
									}
								}}
								presence={storyPresence}
								stories={localStories}
								syncedStories={syncedStories}
								syncRecords={records}
							/>
						)}
						{untaggedGhosts > 0 && (
							<p data-testid="untagged-ghosts">
								{t('routes.storyList.tagFilter.unknown', {
									count: untaggedGhosts
								})}
							</p>
						)}
					</div>
				</MainContent>
			</ClickAwayListener>
		</div>
	);
};

export const StoryListRoute: React.FC = () => (
	<UndoableStoriesContextProvider>
		<DialogsContextProvider>
			<InnerStoryListRoute />
		</DialogsContextProvider>
	</UndoableStoriesContextProvider>
);
