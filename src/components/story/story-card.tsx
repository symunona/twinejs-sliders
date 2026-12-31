import {IconAlertTriangle} from '@tabler/icons';
import classNames from 'classnames';
import * as React from 'react';
import {useTranslation} from 'react-i18next';
import type {CheckoutProgress} from '../../store/persistence/server/checkout-story';
import type {SyncRecord} from '../../store/persistence/server/server.types';
import type {StoryCreated} from '../../store/persistence/server/story-created';
import {Story} from '../../store/stories';
import {Color} from '../../util/color';
import {PROBLEMS_TAG, storyProblems} from '../../util/story-problems';
import {useStoryProblems} from './use-story-problems';
import {CardContent, CardProps} from '../container/card';
import {SelectableCard} from '../container/card/selectable-card';
import {IconButton} from '../control/icon-button';
import './story-card.css';
import {StoryCardAuthors} from './story-card-authors';
import {StoryCardMenu} from './story-card-menu';
import {StoryCardTitle} from './story-card-title';
import {StoryCardPicture} from './story-card-picture';
import {StoryCardPublished} from './story-card-published';
import {StoryCardPresence, StoryCardSyncBadge} from './story-card-sync-badge';
import {StoryCardTags} from './story-card-tags';
import {StoryProblems} from './story-problems';
import {LoadPublicPage, usePublicPage} from './use-public-page';

const dateFormatter = new Intl.DateTimeFormat([]);

export interface StoryCardProps extends CardProps {
	/** For the title's tooltip. See `StoryCardTitle`. */
	created?: StoryCreated;
	/** Who first wrote the story to the server, if it is there. */
	createdBy?: string;
	/**
	 * Set while the story is here but its art is still coming down. The card says so and
	 * refuses to be selected: opening it now shows placeholders where the backgrounds
	 * belong, which reads as a broken story rather than an unfinished download.
	 */
	loading?: CheckoutProgress;
	/**
	 * Set while art is being pulled into a story that is already usable. Says so, but
	 * never blocks the card: the text is current and the pictures are filling in behind
	 * it, which is nothing like a checkout that has not finished.
	 */
	downloading?: {done: number; total: number};
	/** Who last wrote the story to the server, if it is there. */
	lastEditedBy?: string;
	onChangeTagColor: (name: string, color: Color) => void;
	onRemoveTag: (name: string) => void;
	onEdit: () => void;
	/** The story's public page. Omitted for stories the server does not have. */
	onLoadPublicPage?: LoadPublicPage;
	/** Asks for `created`. Omitted for stories the server does not have. */
	onPeekCreated?: () => void;
	/** Asks to erase the story. Omitted, no menu. */
	onPurge?: () => void;
	/** Opens the dialog that settles a sync conflict. Picks no side by itself. */
	onResolveConflict?: () => void;
	onSelect: () => void;
	/** Other people currently in this story, if presence is available. */
	presence?: StoryCardPresence[];
	/** The story's revision on the server: another one, the public page is asked again. */
	serverRev?: number;
	story: Story;
	storyTagColors: Record<string, Color>;
	/** The story's server sync bookkeeping, if it has any. */
	syncRecord?: SyncRecord;
}

export const StoryCard: React.FC<StoryCardProps> = props => {
	const {
		created,
		createdBy,
		downloading,
		lastEditedBy,
		loading,
		onChangeTagColor,
		onEdit,
		onLoadPublicPage,
		onPeekCreated,
		onPurge,
		onRemoveTag,
		onResolveConflict,
		onSelect,
		presence,
		serverRev,
		story,
		storyTagColors,
		syncRecord,
		...otherProps
	} = props;
	const {t} = useTranslation();
	const ref = React.useRef<HTMLDivElement>(null);
	const publicPage = usePublicPage(ref, onLoadPublicPage, serverRev);
	const conflict = syncRecord?.state === 'conflict';
	const problems = useStoryProblems(story);
	// The tag is the exporter's, the list is what is still true of it.
	const listed = storyProblems(story.problems).length > 0;

	return (
		<div
			className={classNames('story-card', {
				conflict,
				loading: !!loading,
				published: !!publicPage,
				'with-menu': !!onPurge
			})}
			ref={ref}
		>
			<SelectableCard
				{...otherProps}
				disabled={!!loading}
				label={story.name}
				onDoubleClick={onEdit}
				onSelect={onSelect}
				selected={story.selected}
			>
				<CardContent>
					<div className="story-card-summary">
						<StoryCardPicture story={story} />
						<div className="story-card-summary-text">
							<StoryCardTitle
								created={created}
								name={story.name}
								onPeek={onPeekCreated}
							/>
							<div className="story-card-facts">
								<span>
									{t('components.storyCard.passageCount', {
										count: story.passages.length
									})}
								</span>
								<span>
									{t('components.storyCard.lastUpdated', {
										date: dateFormatter.format(story.lastUpdate)
									})}
								</span>
								<StoryCardAuthors
									createdBy={createdBy}
									lastEditedBy={lastEditedBy}
								/>
							</div>
							{publicPage && <StoryCardPublished page={publicPage} />}
							<StoryCardSyncBadge
								presence={presence}
								record={syncRecord}
								sync={story.sync}
							/>
						</div>
					</div>
					{loading && (
						<div
							className="story-card-loading"
							data-testid="story-card-loading"
						>
							<span>
								{t('components.storyCard.loadingAssets')}
							</span>
							<progress
								className="story-card-loading-progress"
								data-testid="story-card-loading-progress"
								max={1}
								value={
									loading.total > 0 ? loading.done / loading.total : undefined
								}
							/>
						</div>
					)}
					{!loading && downloading && (
						<div
							className="story-card-loading"
							data-testid="story-card-downloading"
						>
							<span>
								{downloading.total > 0
									? t('components.storyCard.updatingAssetsCount', {
											done: downloading.done,
											total: downloading.total
										})
									: t('components.storyCard.updatingAssets')}
							</span>
							<progress
								className="story-card-loading-progress"
								data-testid="story-card-downloading-progress"
								max={1}
								value={
									downloading.total > 0
										? downloading.done / downloading.total
										: undefined
								}
							/>
						</div>
					)}
					{conflict && onResolveConflict && (
						// Not a press on the card behind it, by mouse or by key.
						<div
							className="story-card-resolve"
							data-testid="story-card-resolve"
							onClick={event => event.stopPropagation()}
							onDoubleClick={event => event.stopPropagation()}
							onKeyDown={event => event.stopPropagation()}
						>
							<IconButton
								disabled={!!loading}
								icon={<IconAlertTriangle />}
								label={t('routes.storyList.server.resolve')}
								onClick={onResolveConflict}
								variant="danger"
							/>
						</div>
					)}
					{problems.length > 0 && <StoryProblems problems={problems} />}
					{story.tags && (
						<StoryCardTags
							colors={storyTagColors}
							onChangeColor={onChangeTagColor}
							onRemove={onRemoveTag}
							// The button above says it, or it is fixed.
							tags={
								listed
									? story.tags.filter(tag => tag !== PROBLEMS_TAG)
									: story.tags
							}
						/>
					)}
				</CardContent>
			</SelectableCard>
			{onPurge && (
				<StoryCardMenu
					disabled={!!loading}
					name={story.name}
					onPurge={onPurge}
				/>
			)}
		</div>
	);
};
