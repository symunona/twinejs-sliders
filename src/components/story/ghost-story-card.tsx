import {IconCloudDownload, IconTrash} from '@tabler/icons';
import classNames from 'classnames';
import * as React from 'react';
import {useTranslation} from 'react-i18next';
import type {CheckoutProgress} from '../../store/persistence/server/checkout-story';
import type {StoryIndexEntry} from '../../store/persistence/server/server.types';
import type {StoryCreated} from '../../store/persistence/server/story-created';
import {formatRelativeTime} from '../../util/relative-time';
import {PROBLEMS_TAG} from '../../util/story-problems';
import {ButtonBar} from '../container/button-bar';
import {Card, CardContent} from '../container/card';
import {ConfirmButton} from '../control/confirm-button';
import {IconButton} from '../control/icon-button';
import './ghost-story-card.css';
import {GhostStoryCardCover} from './ghost-story-card-cover';
import {StoryCardAuthors} from './story-card-authors';
import {StoryCardMenu} from './story-card-menu';
import {StoryCardPublished} from './story-card-published';
import {StoryCardTitle} from './story-card-title';
import {StoryProblems} from './story-problems';
import {LoadPublicPage, usePublicPage} from './use-public-page';

export interface GhostStoryCardProps {
	/** For the title's tooltip. See `StoryCardTitle`. */
	created?: StoryCreated;
	entry: StoryIndexEntry;
	/** Pulls the story and every asset it needs. */
	onCheckOut: () => Promise<unknown> | unknown;
	/**
	 * Deletes the story from the server, after a confirmation naming it. Only ghosts get
	 * this: nothing local is left behind to republish from. Omitted, no button.
	 */
	onDelete?: () => Promise<unknown> | unknown;
	/** The story's `problems`, off the server. The list only says there are some. */
	onLoadProblems?: () => Promise<unknown>;
	/** The story's public page: its cover, and that it is published. */
	onLoadPublicPage?: LoadPublicPage;
	/** Asks for `created`. */
	onPeekCreated?: () => void;
	/** Asks to erase the story. Omitted, no menu. */
	onPurge?: () => void;
	/**
	 * The checkout running for this story, if one is. It outlives the card: somebody who
	 * leaves the library and comes back finds the bar where it is by then.
	 */
	progress?: CheckoutProgress;
}

export function formatBytes(bytes: number): string {
	if (bytes < 1024) {
		return `${bytes} B`;
	}

	if (bytes < 1024 * 1024) {
		return `${Math.round(bytes / 1024)} KB`;
	}

	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const CheckoutBar: React.FC<{progress?: CheckoutProgress}> = ({progress}) => {
	const {t} = useTranslation();
	// Until the files are counted there is nothing true to show but "busy".
	const counted = progress?.phase === 'art' && progress.total > 0;
	const byBytes = counted && !!progress?.totalBytes;
	let label = t('routes.storyList.server.checkOutStory');

	if (progress?.phase === 'art') {
		label = counted
			? t(
					byBytes
						? 'routes.storyList.server.checkOutArtBytes'
						: 'routes.storyList.server.checkOutArt',
					{
						bytes: formatBytes(progress.bytes ?? 0),
						done: progress.done,
						total: progress.total,
						totalBytes: formatBytes(progress.totalBytes ?? 0)
					}
				)
			: t('routes.storyList.server.checkOutCounting');
	}

	return (
		<div className="ghost-story-card-checkout">
			<span>{label}</span>
			<progress
				aria-label={label}
				className="ghost-story-card-progress"
				data-testid="ghost-checkout-progress"
				max={1}
				value={
					counted && progress
						? byBytes
							? (progress.bytes ?? 0) / progress.totalBytes!
							: progress.done / progress.total
						: undefined
				}
			/>
		</div>
	);
};

export const GhostStoryCard: React.FC<GhostStoryCardProps> = props => {
	const {
		created,
		entry,
		onCheckOut,
		onDelete,
		onLoadProblems,
		onLoadPublicPage,
		onPeekCreated,
		onPurge,
		progress
	} = props;
	const ref = React.useRef<HTMLDivElement>(null);
	const publicPage = usePublicPage(ref, onLoadPublicPage, entry.rev);
	const buttonRef = React.useRef<HTMLSpanElement>(null);
	const deleteRef = React.useRef<HTMLSpanElement>(null);
	const [asked, setAsked] = React.useState(false);
	const [checkOutError, setCheckOutError] = React.useState<string>();
	const [deleting, setDeleting] = React.useState(false);
	const [deleteError, setDeleteError] = React.useState<string>();
	const {t} = useTranslation();
	const busy = asked || !!progress;

	// `IconButton` doesn't take arbitrary DOM props, and widening it for one card isn't
	// worth it. Same trick as the backend prefs section.

	React.useEffect(() => {
		buttonRef.current
			?.querySelector('button')
			?.setAttribute('data-testid', 'ghost-checkout');
		deleteRef.current
			?.querySelector('button')
			?.setAttribute('data-testid', 'ghost-delete');
	});

	const mounted = React.useRef(true);

	React.useEffect(() => {
		mounted.current = true;

		return () => {
			mounted.current = false;
		};
	}, []);

	async function handleDelete() {
		if (!onDelete) {
			return;
		}

		setDeleting(true);
		setDeleteError(undefined);

		try {
			await onDelete();
		} catch (error) {
			setDeleteError(error instanceof Error ? error.message : String(error));
		} finally {
			setDeleting(false);
		}
	}

	async function handleCheckOut() {
		setAsked(true);
		setCheckOutError(undefined);
		setDeleteError(undefined);

		try {
			await onCheckOut();
		} catch (error) {
			if (mounted.current) {
				setCheckOutError(error instanceof Error ? error.message : String(error));
			}
		} finally {
			// A story that landed took this card with it.
			if (mounted.current) {
				setAsked(false);
			}
		}
	}

	return (
		<div
			aria-busy={busy}
			className={classNames('ghost-story-card', {
				active: busy || !!checkOutError || !!deleteError,
				published: !!publicPage,
				'with-menu': !!onPurge
			})}
			data-story-name={entry.name}
			data-testid="ghost-story-card"
			ref={ref}
		>
			<Card>
				<CardContent>
					<div className="ghost-story-card-summary">
						<GhostStoryCardCover url={publicPage?.cover} />
						<div className="ghost-story-card-summary-text">
							<StoryCardTitle
								created={created}
								name={entry.name}
								onPeek={onPeekCreated}
							/>
							<div className="story-card-facts">
								<span>{t('routes.storyList.server.onServer')}</span>
								<span>
									{t('components.storyCard.passageCount', {
										count: entry.passageCount
									})}
								</span>
								<span>
									{t('routes.storyList.server.ghostSize', {
										size: formatBytes(entry.bytes + entry.assetBytes)
									})}
								</span>
								<span>
									{t('routes.storyList.server.ghostUpdated', {
										time: formatRelativeTime(entry.updatedAt)
									})}
								</span>
								<StoryCardAuthors
									createdBy={entry.createdBy}
									lastEditedBy={entry.lastClient}
								/>
							</div>
							{publicPage && <StoryCardPublished page={publicPage} />}
						</div>
					</div>
					{onLoadProblems && entry.tags?.includes(PROBLEMS_TAG) && (
						<StoryProblems onLoad={onLoadProblems} />
					)}
					{busy && <CheckoutBar progress={progress} />}
					{!busy && checkOutError && (
						<p className="ghost-story-card-error" role="alert">
							{t('routes.storyList.server.checkOutFailed', {
								message: checkOutError
							})}
						</p>
					)}
					<ButtonBar>
						<span ref={buttonRef}>
							<IconButton
								disabled={busy}
								icon={<IconCloudDownload />}
								label={t(
									busy
										? 'routes.storyList.server.checkingOut'
										: checkOutError
										? 'routes.storyList.server.checkOutRetry'
										: 'routes.storyList.server.checkOut'
								)}
								onClick={handleCheckOut}
								variant="primary"
							/>
						</span>
						{onDelete && (
							<span ref={deleteRef}>
								<ConfirmButton
									confirmIcon={<IconTrash />}
									confirmLabel={t('routes.storyList.server.deleteFromServer')}
									confirmVariant="danger"
									disabled={busy || deleting}
									icon={<IconTrash />}
									label={t(
										deleting
											? 'routes.storyList.server.deletingFromServer'
											: 'routes.storyList.server.deleteFromServer'
									)}
									onConfirm={() => void handleDelete()}
									prompt={t('routes.storyList.server.deleteFromServerWarning', {
										storyName: entry.name
									})}
									variant="danger"
								/>
							</span>
						)}
					</ButtonBar>
					{deleteError && (
						<p className="ghost-story-card-error" role="alert">
							{t('routes.storyList.server.deleteFromServerFailed', {
								message: deleteError
							})}
						</p>
					)}
				</CardContent>
			</Card>
			{onPurge && (
				<StoryCardMenu disabled={busy} name={entry.name} onPurge={onPurge} />
			)}
		</div>
	);
};
