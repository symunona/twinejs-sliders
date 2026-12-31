import orderBy from 'lodash/orderBy';
import * as React from 'react';
import {useTranslation} from 'react-i18next';
import {useHistory} from 'react-router-dom';
import {CSSTransition, TransitionGroup} from 'react-transition-group';
import {CardGroup} from '../../components/container/card-group';
import {GhostStoryCard} from '../../components/story/ghost-story-card';
import {currentProblems} from '../../components/story/use-story-problems';
import {StoryCard} from '../../components/story/story-card';
import {StoryCardPresence} from '../../components/story/story-card-sync-badge';
import {ServerConflictDialog, useDialogsContext} from '../../dialogs';
import {useHeavyReason} from '../../dialogs/sliders-assets/heavy-mark';
import type {CheckoutProgress} from '../../store/persistence/server/checkout-story';
import {NOT_MODIFIED} from '../../store/persistence/server/client';
import {publicPage} from '../../store/persistence/server/public-cover';
import {useStoryCreated} from '../../store/persistence/server/story-created';
import {useServerSyncContext} from '../../store/persistence/server/use-server-sync';
import type {
	StoryIndexEntry,
	SyncRecord
} from '../../store/persistence/server/server.types';
import {setPref, usePrefsContext} from '../../store/prefs';
import {Story, updateStory} from '../../store/stories';
import {useUndoableStoriesContext} from '../../store/undoable-stories';
import {Color} from '../../util/color';
import {storySections} from './story-sections';
import './story-cards.css';

/**
 * How wide a story card should render onscreen as.
 */
const cardWidth = 'min(100%, 440px)';

// One array, so a memo on it holds.
const noStories: Story[] = [];

export interface StoryCardsProps {
	/**
	 * Checkouts in flight, by story ID. A ghost's card shows the progress; a story that is
	 * already here, being checked out again, cannot be selected until it ends.
	 */
	checkingOut?: Record<string, CheckoutProgress | undefined>;
	/** Art landing in a story that is already open for business. */
	downloadingAssets?: Record<string, {done: number; total: number} | undefined>;
	/** The server index, for who created and last edited each story. */
	index?: StoryIndexEntry[];
	/** Stories on the server with no local copy. Drawn last, dimmed. */
	ghosts?: StoryIndexEntry[];
	/**
	 * Some story in the library has a group: one section per group, in place of synced,
	 * local and on the server.
	 */
	grouped?: boolean;
	onCheckOutGhost?: (entry: StoryIndexEntry) => Promise<unknown> | unknown;
	/** Deletes a ghost from the server. Ghosts only: a local story has its own toolbar. */
	onDeleteGhost?: (entry: StoryIndexEntry) => Promise<unknown> | unknown;
	/** Asks to erase a story, wherever it is. */
	onPurge?: (story: {id: string; name: string}) => void;
	onSelectStory: (story: Story) => void;
	/** Other people in each story, keyed by story ID. */
	presence?: Record<string, StoryCardPresence[]>;
	/** Local stories that aren't checked out, in the user's sort order. */
	stories: Story[];
	/** Checked-out stories, pinned above everything else in the user's sort order. */
	syncedStories?: Story[];
	/** Sync bookkeeping, keyed by story ID. */
	syncRecords?: Record<string, SyncRecord>;
}

export const StoryCards: React.FC<StoryCardsProps> = props => {
	const {
		checkingOut,
		downloadingAssets,
		ghosts,
		grouped,
		index,
		onCheckOutGhost,
		onDeleteGhost,
		onPurge,
		onSelectStory,
		presence,
		stories,
		syncedStories,
		syncRecords
	} = props;
	const {dispatch: prefsDispatch, prefs} = usePrefsContext();
	const {dispatch: storiesDispatch} = useUndoableStoriesContext();
	const {dispatch: dialogsDispatch} = useDialogsContext();
	const history = useHistory();
	const {t} = useTranslation();
	const heavyReason = useHeavyReason();
	const {client} = useServerSyncContext();
	const {created, peek: peekCreated} = useStoryCreated(client, index);

	function handleChangeTagColor(tagName: string, color: Color) {
		prefsDispatch(
			setPref('storyTagColors', {
				...prefs.storyTagColors,
				[tagName]: color
			})
		);
	}

	function handleRemoveTag(story: Story, tagName: string) {
		storiesDispatch(
			updateStory(stories, story, {
				tags: story.tags.filter(tag => tag !== tagName)
			})
		);
	}

	const indexById = React.useMemo(
		() => new Map((index ?? []).map(entry => [entry.id, entry])),
		[index]
	);
	const synced = syncedStories ?? noStories;

	// A ghost that was checked out here keeps its tile: it turns into the story's card on
	// the spot instead of jumping to another group under the pointer. Until the library is
	// opened again, that is--this state goes with it.

	const [landed, setLanded] = React.useState<Record<string, StoryIndexEntry>>(
		{}
	);
	const localById = new Map(
		[...synced, ...stories].map(story => [story.id, story])
	);
	const isLanded = (story?: Story) =>
		!!story && story.sync === true && !!landed[story.id];
	const elsewhere = (story: Story) => !isLanded(story);
	const syncedCards = synced.filter(elsewhere);
	const localCards = stories.filter(elsewhere);
	const ghostEntries = ghosts ?? [];
	const serverEntries = orderBy(
		[
			...ghostEntries.map(entry => landed[entry.id] ?? entry),
			...Object.values(landed).filter(
				entry =>
					isLanded(localById.get(entry.id)) &&
					!ghostEntries.some(ghost => ghost.id === entry.id)
			)
		],
		['updatedAt'],
		['desc']
	);

	const sections = React.useMemo(
		() =>
			grouped
				? storySections(
						[...synced, ...stories],
						ghosts ?? [],
						prefs.storyListSort,
						landed
					)
				: [],
		[ghosts, grouped, landed, prefs.storyListSort, stories, synced]
	);

	function handleCheckOut(entry: StoryIndexEntry) {
		setLanded(current => ({...current, [entry.id]: entry}));

		return onCheckOutGhost?.(entry);
	}

	// A heading on a single group is noise--they only earn their place when there's
	// something to tell apart.

	const showHeadings =
		[syncedCards.length, localCards.length, serverEntries.length].filter(
			length => length > 0
		).length > 1;

	function loadPublicPage(entry?: StoryIndexEntry) {
		return client && entry
			? () => publicPage(client.url, entry.id, entry.rev)
			: undefined;
	}

	function storyCard(story: Story) {
		return (
			<StoryCard
				created={created[story.id]}
				createdBy={indexById.get(story.id)?.createdBy}
				downloading={downloadingAssets?.[story.id]}
				key={story.id}
				lastEditedBy={indexById.get(story.id)?.lastClient}
				loading={checkingOut?.[story.id]}
				onChangeTagColor={handleChangeTagColor}
				onEdit={() => history.push(`/stories/${story.id}`)}
				onLoadPublicPage={loadPublicPage(indexById.get(story.id))}
				onPeekCreated={
					indexById.has(story.id) ? () => peekCreated(story.id) : undefined
				}
				onPurge={onPurge ? () => onPurge(story) : undefined}
				onRemoveTag={name => handleRemoveTag(story, name)}
				onResolveConflict={() =>
					dialogsDispatch({
						type: 'addDialog',
						component: ServerConflictDialog,
						props: {storyId: story.id}
					})
				}
				onSelect={() => onSelectStory(story)}
				presence={presence?.[story.id]}
				serverRev={indexById.get(story.id)?.rev}
				story={story}
				storyTagColors={prefs.storyTagColors}
				syncRecord={syncRecords?.[story.id]}
			/>
		);
	}

	function ghostCard(entry: StoryIndexEntry) {
		return (
			<GhostStoryCard
				created={created[entry.id]}
				entry={entry}
				key={entry.id}
				onCheckOut={() => handleCheckOut(entry)}
				onDelete={onDeleteGhost ? () => onDeleteGhost(entry) : undefined}
				onLoadProblems={
					client &&
					(async () => {
						const got = await client.getStory(entry.id);

						// Never without an `ifNoneMatch`.
						return got === NOT_MODIFIED
							? undefined
							: currentProblems(got.story, heavyReason);
					})
				}
				onLoadPublicPage={loadPublicPage(entry)}
				onPeekCreated={() => peekCreated(entry.id)}
				onPurge={onPurge ? () => onPurge(entry) : undefined}
				progress={checkingOut?.[entry.id]}
			/>
		);
	}

	function storyCards(list: Story[]) {
		return (
			<CardGroup columnWidth={cardWidth}>
				<TransitionGroup component={null}>
					{list.map(story => (
						<CSSTransition classNames="pop" key={story.id} timeout={200}>
							{storyCard(story)}
						</CSSTransition>
					))}
				</TransitionGroup>
			</CardGroup>
		);
	}

	if (grouped) {
		return (
			<>
				{sections.map(({group, items}) => (
					<section
						className="story-cards-group named"
						data-group={group}
						data-testid="story-group"
						key={group}
					>
						<h2
							className={
								group ? 'story-cards-group-name' : 'story-cards-group-heading'
							}
						>
							<span>{group || t('routes.storyList.noGroup')}</span>{' '}
							<span className="story-cards-group-count">{items.length}</span>
						</h2>
						<CardGroup columnWidth={cardWidth}>
							{items.map(item =>
								item.story ? storyCard(item.story) : ghostCard(item.entry)
							)}
						</CardGroup>
					</section>
				))}
			</>
		);
	}

	return (
		<>
			{syncedCards.length > 0 && (
				<section className="story-cards-group" data-testid="story-group-synced">
					{showHeadings && (
						<h2 className="story-cards-group-heading">
							{t('routes.storyList.server.groupSynced')}
						</h2>
					)}
					{storyCards(syncedCards)}
				</section>
			)}
			{localCards.length > 0 && (
				<section className="story-cards-group" data-testid="story-group-local">
					{showHeadings && (
						<h2 className="story-cards-group-heading">
							{t('routes.storyList.server.groupLocal')}
						</h2>
					)}
					{storyCards(localCards)}
				</section>
			)}
			{serverEntries.length > 0 && (
				<section className="story-cards-group" data-testid="story-group-ghosts">
					{showHeadings && (
						<h2 className="story-cards-group-heading">
							{t('routes.storyList.server.groupGhosts')}
						</h2>
					)}
					<CardGroup columnWidth={cardWidth}>
						{serverEntries.map(entry => {
							const story = localById.get(entry.id);

							return story ? storyCard(story) : ghostCard(entry);
						})}
					</CardGroup>
				</section>
			)}
		</>
	);
};
