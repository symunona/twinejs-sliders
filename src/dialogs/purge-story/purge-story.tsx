/**
 * Erasing a story for good. Says where the story is, and offers only what applies: this
 * browser, the server, or both. Every button names what it deletes, and none is preset.
 */

import {IconTrash, IconX} from '@tabler/icons';
import * as React from 'react';
import {useTranslation} from 'react-i18next';
import {ButtonBar} from '../../components/container/button-bar';
import {CardContent} from '../../components/container/card';
import {DialogCard} from '../../components/container/dialog-card';
import {IconButton} from '../../components/control/icon-button';
import {unbindStory} from '../../store/asset-library/engine-registry';
import {useServerSyncContext} from '../../store/persistence/server';
import {
	NOT_MODIFIED,
	type ServerClient
} from '../../store/persistence/server/client';
import {storyHash} from '../../store/persistence/server/sync-record';
import {Story, useStoriesContext} from '../../store/stories';
import {DialogComponentProps} from '../dialogs.types';
import './purge-story.css';

export interface PurgeStoryDialogProps extends DialogComponentProps {
	/** Kept apart from the story, which may be gone before the dialog is. */
	name: string;
	storyId: string;
}

type OnServer = 'checking' | 'yes' | 'no' | 'unknown';

interface Found {
	/** The copy here has something the server's does not. Undefined: could not tell. */
	differs?: boolean;
	onServer: OnServer;
}

/** Asked fresh: the index on screen can be minutes old. */
async function look(
	client: ServerClient | undefined,
	storyId: string,
	local?: Story
): Promise<Found> {
	if (!client) {
		return {onServer: 'no'};
	}

	try {
		const entry = (await client.listStories()).find(({id}) => id === storyId);

		if (!entry || entry.deleted) {
			return {onServer: 'no'};
		}
	} catch {
		return {onServer: 'unknown'};
	}

	if (!local) {
		return {onServer: 'yes'};
	}

	try {
		const got = await client.getStory(storyId);

		return {
			differs:
				got === NOT_MODIFIED
					? undefined
					: storyHash(got.story) !== storyHash(local),
			onServer: 'yes'
		};
	} catch {
		return {onServer: 'yes'};
	}
}

export const PurgeStoryDialog: React.FC<PurgeStoryDialogProps> = props => {
	const {name, storyId, ...other} = props;
	const {actions, client, clientsIn} = useServerSyncContext();
	const {stories} = useStoriesContext();
	const {t} = useTranslation();
	const [found, setFound] = React.useState<Found>({onServer: 'checking'});
	const [busy, setBusy] = React.useState(false);
	const [error, setError] = React.useState<string>();
	const mounted = React.useRef(true);
	const local = stories.find(story => story.id === storyId);

	React.useEffect(() => {
		mounted.current = true;

		return () => {
			mounted.current = false;
		};
	}, []);

	// Again after every edit, so "nothing is lost" is never about older text.
	React.useEffect(() => {
		let cancelled = false;

		void look(client, storyId, local).then(next => {
			if (!cancelled) {
				setFound(next);
			}
		});

		return () => {
			cancelled = true;
		};
	}, [client, local, storyId]);

	const {differs, onServer} = found;
	const checking = onServer === 'checking';
	const others = [
		...new Set((clientsIn?.(storyId) ?? []).map(person => person.name))
	];
	const where = checking
		? 'checking'
		: !local
			? onServer === 'yes'
				? 'server'
				: onServer === 'no'
					? 'nowhere'
					: 'unreachable'
			: onServer === 'yes'
				? 'both'
				: onServer === 'no'
					? 'client'
					: 'unknown';

	async function purge(from: {client?: boolean; server?: boolean}) {
		setBusy(true);
		setError(undefined);

		try {
			await actions.purge(storyId, from);

			// Its last copy: the library stops counting it as using anything. The art stays.
			if ((from.server && (from.client || !local)) || where === 'client') {
				void unbindStory(storyId).catch(() => undefined);
			}

			props.onClose();
		} catch (purgeError) {
			if (mounted.current) {
				setError(
					purgeError instanceof Error ? purgeError.message : String(purgeError)
				);
				setBusy(false);
			}
		}
	}

	const button = (
		key: 'fromClient' | 'fromServer' | 'fromBoth',
		from: {client?: boolean; server?: boolean}
	) => (
		<IconButton
			disabled={busy}
			icon={<IconTrash />}
			label={t(`dialogs.purgeStory.${key}`)}
			onClick={() => void purge(from)}
			variant="danger"
		/>
	);

	const atServer = where === 'server' || where === 'both';

	return (
		<DialogCard
			{...other}
			className="purge-story-dialog"
			fixedSize
			focusOnOpen
			headerLabel={t('dialogs.purgeStory.title')}
		>
			<CardContent>
				<p className="purge-story-name">{name}</p>
				<p role="status">{t(`dialogs.purgeStory.where.${where}`)}</p>
				{where === 'both' && differs !== false && (
					<p className="purge-story-warning">
						{t(
							differs
								? 'dialogs.purgeStory.unsynced'
								: 'dialogs.purgeStory.maybeUnsynced'
						)}
					</p>
				)}
				{atServer && others.length > 0 && (
					<p className="purge-story-warning">
						{t('dialogs.purgeStory.openElsewhere', {names: others.join(', ')})}
					</p>
				)}
				{where !== 'checking' &&
					where !== 'nowhere' &&
					where !== 'unreachable' && (
						<ul>
							{where === 'both' && (
								<li>{t('dialogs.purgeStory.aboutClient')}</li>
							)}
							{atServer && <li>{t('dialogs.purgeStory.aboutServer')}</li>}
							<li>{t('dialogs.purgeStory.picturesStay')}</li>
							{!atServer && <li>{t('dialogs.purgeStory.noUndo')}</li>}
						</ul>
					)}
				{error && (
					<p className="purge-story-warning" role="alert">
						{t('dialogs.purgeStory.failed', {message: error})}
					</p>
				)}
				<ButtonBar>
					{(where === 'client' || where === 'both' || where === 'unknown') &&
						button('fromClient', {client: true})}
					{atServer && button('fromServer', {server: true})}
					{where === 'both' &&
						button('fromBoth', {client: true, server: true})}
					<IconButton
						icon={<IconX />}
						label={t('common.cancel')}
						onClick={() => props.onClose()}
					/>
				</ButtonBar>
			</CardContent>
		</DialogCard>
	);
};
