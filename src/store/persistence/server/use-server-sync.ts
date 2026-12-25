/**
 * The hook that drives server sync (spec 11).
 *
 * Mounted **beside** `usePersistence()`, never inside it. `usePersistence` picks
 * electron or localStorage as the store of record and every story write goes through its
 * middleware; a network call in that path means a dead wifi connection can throw where a
 * keystroke is being saved. Everything here watches the store from outside and is allowed
 * to fail on its own.
 *
 * It also never dispatches through `useUndoableStoriesContext`. A pull is not an author's
 * action, and putting it on the undo stack would offer to "undo" someone else's work.
 */

import {v4 as uuid} from '@lukeed/uuid';
import * as React from 'react';
import {storyDeletedElsewhere} from '../local-storage/stories/use-deleted-elsewhere';
import {getAppInfo} from '../../../util/app-info';
import {unusedName} from '../../../util/unused-name';
import {usePrefsContext} from '../../prefs';
import {
	useStoriesContext,
	type Passage,
	type StoriesDispatch,
	type Story
} from '../../stories';
import {
	isPersistablePassageChange,
	isPersistableStoryChange
} from '../persistable-changes';
import {fetchStoryArt} from '../../asset-library/story-art';
import {applyPulledStory, pullAllowed} from './apply-pull';
import {checkoutStory, type CheckoutProgress} from './checkout-story';
import {
	NOT_MODIFIED,
	createServerClient,
	isServerError,
	type ServerClient
} from './client';
import {createEventsSocket, type EventsSocket} from './events';
import {
	clientsInStory,
	emptyPresence,
	passageLock,
	presenceDisconnected,
	presenceReducer,
	type PassageLock,
	type PresenceState
} from './presence';
import type {
	PresenceClient,
	ServerMessage,
	StoryIndexEntry
} from './server.types';
import {reconcileVerified} from './reconcile';
import {handleServerMessage} from './server-message';
import {installSyncLogDebugHook, logSync} from './sync-log';
import {SyncQueue} from './sync-queue';
import {
	allSyncRecords,
	deleteSyncRecord,
	localSyncRecordStore,
	storyHash,
	updateSyncRecord,
	type SyncRecords
} from './sync-record';

// ---------------------------------------------------------------------------
// Undo, cleared on pull
// ---------------------------------------------------------------------------

const pullListeners = new Set<(storyId: string) => void>();

/**
 * Fires when a pull has replaced a story's text.
 *
 * The undo stack for that story has to be dropped: an undo recorded against a state that
 * no longer exists would resurrect a passage someone else deleted, from a version that was
 * never on the server. `<UndoableStoriesContextProvider>` subscribes to this.
 */
export function onStoryPulled(listener: (storyId: string) => void): () => void {
	pullListeners.add(listener);

	return () => {
		pullListeners.delete(listener);
	};
}

function notifyStoryPulled(storyId: string): void {
	for (const listener of pullListeners) {
		listener(storyId);
	}
}

// ---------------------------------------------------------------------------
// The connect / refresh decision table
// ---------------------------------------------------------------------------

/**
 * Moved to `reconcile.ts`, where the verification step that corrects a suspected
 * `conflict` can sit beside it without this hook and `sync-queue.ts` importing each
 * other. Re-exported so every existing reader keeps its import.
 */
export {reconcileDecision} from './reconcile';
export type {ReconcileAction, ReconcileInput} from './reconcile';

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

/**
 * A checkout in flight.
 */
export type SyncProgress = CheckoutProgress;

export interface ServerSyncActions {
	/** Marks a local story synced and writes it to the server for the first time. */
	publish(story: Story, options?: {newIdentity?: boolean}): Promise<void>;
	/**
	 * Pulls a ghost down. Its art follows lazily through the asset library, or with
	 * `withArt` comes first: the story lands only once every file it uses is here.
	 */
	checkout(storyId: string, options?: {withArt?: boolean}): Promise<void>;
	/** Tombstones the story on the server. Local text is untouched. */
	removeFromServer(storyId: string, purge?: boolean): Promise<void>;
	/**
	 * Erases the story for good, here, on the server or both. Not undoable: no tombstone
	 * and no history are kept. The server goes first, so if it refuses, nothing is lost.
	 * What is not asked for is left alone: a story kept here stops syncing.
	 */
	purge(
		storyId: string,
		from: {client?: boolean; server?: boolean}
	): Promise<void>;
	/** `PUT ?revive=1` — restarts the same rev chain after a tombstone. */
	republish(story: Story): Promise<void>;
	/** Re-`GET` the current rev, then `PUT If-Match` with it. */
	resolveKeepMine(story: Story): Promise<void>;
	/** Duplicate the local text as "… (my copy)", then take the server's version. */
	resolveTakeTheirs(story: Story): Promise<void>;
	refresh(): Promise<void>;
	setSync(story: Story, sync: boolean): void;
}

/**
 * How often to poll `GET /stories` with no socket. Spec 11's fallback.
 *
 * With a socket the poll does not go away, it only slows down: the bus can miss a message
 * — a reconnect straddling someone else's write — and a five-minute sweep is what notices.
 */
export const POLL_INTERVAL = 30000;
export const SOCKET_POLL_INTERVAL = 300000;

export interface ServerSyncContextProps {
	/**
	 * Undefined until the backend prefs are filled in. Dialogs that read one-off endpoints
	 * — revision history, the conflict preview — talk to it directly rather than growing
	 * an action apiece for a call they make once.
	 */
	client?: ServerClient;
	records: SyncRecords;
	/** Index entries with no local story. Ghost cards. */
	ghosts: StoryIndexEntry[];
	/** Everything the server listed, ghosts included. */
	index: StoryIndexEntry[];
	connected: boolean;
	lastError?: string;
	/** In-flight checkout, by story id. Drives the progress bar. */
	progress: Record<string, SyncProgress | undefined>;
	actions: ServerSyncActions;

	// -------------------------------------------------------------------
	// Presence and soft locks — all of it optional, all of it silent when the socket is
	// down. See `presence.ts`; these are the bound versions of its queries.
	// -------------------------------------------------------------------

	/** The last `welcome` / `presence` payload, plus who we are. */
	presence: PresenceState;
	/** The websocket, separately from `connected`, which is about HTTP. */
	socketConnected: boolean;
	/** Everyone else in a story. What the story-list card and the toolbar draw. */
	clientsIn(storyId: string): PresenceClient[];
	/** Who is holding this passage against us, and whether it has been taken over. */
	lock(storyId: string, passageId: string): PassageLock | undefined;
	/** Passage null means "in the story map, not in a passage". */
	focusPassage(storyId: string, passageId: string | null): void;
	blurPassage(storyId: string, passageId: string | null): void;
	/** Take over: announces, does not kick. Both editors end up writable. */
	stealPassage(storyId: string, passageId: string): void;
}

const noopActions: ServerSyncActions = {
	checkout: async () => undefined,
	publish: async () => undefined,
	purge: async () => undefined,
	refresh: async () => undefined,
	removeFromServer: async () => undefined,
	republish: async () => undefined,
	resolveKeepMine: async () => undefined,
	resolveTakeTheirs: async () => undefined,
	setSync: () => undefined
};

export const ServerSyncContext = React.createContext<ServerSyncContextProps>({
	actions: noopActions,
	blurPassage: () => undefined,
	clientsIn: () => [],
	connected: false,
	focusPassage: () => undefined,
	ghosts: [],
	index: [],
	lock: () => undefined,
	presence: emptyPresence(),
	progress: {},
	records: {},
	socketConnected: false,
	stealPassage: () => undefined
});

ServerSyncContext.displayName = 'ServerSync';

export const useServerSyncContext = () => React.useContext(ServerSyncContext);

// ---------------------------------------------------------------------------
// Change detection
// ---------------------------------------------------------------------------

/**
 * Reference equality, except that two arrays with the same members are the same array.
 *
 * `tags: []` is rebuilt on every spread of a passage, so a strict compare would report a
 * change on every keystroke and hand the network a story that never stops looking dirty.
 */
function sameValue(a: unknown, b: unknown): boolean {
	if (a === b) {
		return true;
	}

	return (
		Array.isArray(a) &&
		Array.isArray(b) &&
		a.length === b.length &&
		a.every((item, index) => item === b[index])
	);
}

function changedProps<T extends object>(previous: T, next: T): Partial<T> {
	const result: Partial<T> = {};

	for (const key of Object.keys(next) as (keyof T)[]) {
		if (!sameValue(previous[key], next[key])) {
			result[key] = next[key];
		}
	}

	return result;
}

/**
 * Did anything worth a network round trip change between these two versions of a story?
 *
 * Uses the same `isPersistable*Change` predicates the local save path does, so "selected a
 * passage" costs nothing here for exactly the reason it costs nothing there.
 */
export function hasPersistableChange(previous: Story, next: Story): boolean {
	if (previous === next) {
		return false;
	}

	const storyDiff = changedProps(previous, next);

	delete storyDiff.passages;

	if (isPersistableStoryChange(storyDiff)) {
		return true;
	}

	if (previous.passages === next.passages) {
		return false;
	}

	if (previous.passages.length !== next.passages.length) {
		return true;
	}

	const before = new Map<string, Passage>(
		previous.passages.map(passage => [passage.id, passage])
	);

	for (const passage of next.passages) {
		const old = before.get(passage.id);

		if (!old) {
			return true;
		}

		if (
			old !== passage &&
			isPersistablePassageChange(changedProps(old, passage))
		) {
			return true;
		}
	}

	return false;
}

// ---------------------------------------------------------------------------
// The provider
// ---------------------------------------------------------------------------

export interface ServerSyncProviderProps {
	children?: React.ReactNode;
}

export const ServerSyncProvider: React.FC<ServerSyncProviderProps> = ({
	children
}) => {
	const value = useServerSync();

	// `React.createElement` rather than JSX so this stays a `.ts` file — the module is
	// mostly plain logic and the tests import the decision table out of it.
	return React.createElement(ServerSyncContext.Provider, {value}, children);
};

/**
 * Everything above, wired up. Exported on its own so a test can drive it without a
 * provider, and so the mount point can be a one-liner beside `<StateLoader>`.
 */
export function useServerSync(): ServerSyncContextProps {
	const {dispatch, stories} = useStoriesContext();
	const {dispatch: prefsDispatch, prefs} = usePrefsContext();
	const [records, setRecords] = React.useState<SyncRecords>(() =>
		allSyncRecords()
	);
	const [index, setIndex] = React.useState<StoryIndexEntry[]>([]);
	const [connected, setConnected] = React.useState(false);
	const [socketConnected, setSocketConnected] = React.useState(false);
	const [presence, setPresence] = React.useState<PresenceState>(() =>
		emptyPresence()
	);
	const [lastError, setLastError] = React.useState<string | undefined>();
	const [progress, setProgress] = React.useState<
		Record<string, SyncProgress | undefined>
	>({});

	// Refs, not deps: the callbacks below are handed to timers and event listeners that
	// outlive a render, and rebuilding the queue every time a passage changes would
	// restart every debounce.
	const storiesRef = React.useRef(stories);
	const dispatchRef = React.useRef<StoriesDispatch>(dispatch);
	const previousRef = React.useRef<Map<string, Story>>(new Map());
	const socketRef = React.useRef<EventsSocket | undefined>(undefined);
	/** What we last told the hub we were looking at, so `pagehide` can release it. */
	const focusRef = React.useRef<
		{story: string; passage: string | null} | undefined
	>(undefined);

	storiesRef.current = stories;
	dispatchRef.current = dispatch;

	/**
	 * The side table as a seam, so the hook and the queue it builds read and write the one
	 * store. Memoised because `reconcileStory` depends on it and a fresh object each
	 * render would rebuild every callback hanging off it.
	 */
	const recordStore = React.useMemo(() => localSyncRecordStore(), []);

	// `window.__slidersSyncLog.enable()`. Inert until someone calls that, so this costs
	// one property — and it is the difference between reconstructing a sync bug from
	// symptoms hours later and reading the decisions off a live session.
	React.useEffect(() => {
		if (typeof window !== 'undefined') {
			installSyncLogDebugHook(window as unknown as Record<string, unknown>);
		}
	}, []);

	const {backendAutosave, backendClientId, backendToken, backendUrl} = prefs;
	const backendUsername = prefs.backendUsername;

	// A client id is minted once per browser and then never changes: it is how presence,
	// locks and revision history tell two tabs of the same person apart.
	React.useEffect(() => {
		if (!backendClientId) {
			prefsDispatch({
				name: 'backendClientId',
				type: 'update',
				value: uuid()
			});
		}
	}, [backendClientId, prefsDispatch]);

	const clientName =
		backendUsername || `user-${(backendClientId || '').slice(0, 4)}`;

	/**
	 * Land a story the queue merged. Through a ref: the queue is memoised on `client`,
	 * and this closes over `dispatch` and the story list, both of which move on every
	 * render.
	 */
	const applyPulledStoryRef = React.useRef<
		(story: Story, rev: number) => boolean
	>(() => false);

	const client = React.useMemo<ServerClient | undefined>(() => {
		if (!backendUrl || !backendToken || !backendClientId) {
			return undefined;
		}

		const info = getAppInfo();

		return createServerClient({
			appVersion:
				`${info.name ?? 'twine-sliders'} ${info.version ?? ''}`.trim(),
			clientId: backendClientId,
			clientName,
			token: backendToken,
			url: backendUrl
		});
	}, [backendClientId, backendToken, backendUrl, clientName]);

	const queue = React.useMemo(() => {
		if (!client) {
			return undefined;
		}

		return new SyncQueue({
			client,
			onError: (_storyId, error) => {
				setLastError(error instanceof Error ? error.message : String(error));

				if (isServerError(error) && error.network) {
					setConnected(false);
				}
			},
			/**
			 * A merge the queue wrote to the server, on its way into the store.
			 *
			 * Returns `true` only when the store really took it, because that is what
			 * the queue records a new rev on. `applyPulledStory` is the honest answer —
			 * it dry-runs the real reducer — and it is the same landing check a pull
			 * goes through, which is the point: a merge arrives carrying somebody
			 * else's passages, so it is a pull with extra steps and must clear undo the
			 * same way.
			 *
			 * A `true` returned on faith is how a passage gets dropped: the next patch
			 * would diff against a base the store never reached.
			 */
			onMerged: (merged, rev) =>
				applyPulledStoryRef.current(merged, rev)
		});
	}, [client]);

	React.useEffect(() => () => queue?.dispose(), [queue]);

	React.useEffect(() => {
		if (!queue) {
			return;
		}

		setRecords({...queue.records});

		return queue.onChange(next => setRecords({...next}));
	}, [queue]);

	const setStoryProgress = React.useCallback(
		(storyId: string, next: SyncProgress | undefined) =>
			setProgress(current => ({...current, [storyId]: next})),
		[]
	);

	/**
	 * Replaces a local story with the server's copy and drops its undo history.
	 *
	 * The whole decision lives in `apply-pull.ts`, which checks that the store will take
	 * the update before recording that it did. This used to record success
	 * unconditionally, and the stories reducer refuses a duplicate name in silence — see
	 * the note at the top of that file.
	 */
	const applyPull = React.useCallback(
		(story: Story, rev: number): boolean => {
			const outcome = applyPulledStory({
				dispatch: dispatchRef.current,
				onPulled: notifyStoryPulled,
				records: recordStore,
				rev,
				// A ref, read fresh: the store may have moved on while the fetch was out.
				stories: () => storiesRef.current,
				story
			});

			setRecords({...allSyncRecords()});

			if (!outcome.landed) {
				return false;
			}

			// The story the store actually holds, which may carry a name the collision
			// forced. The watcher diffs against this map to decide whether the AUTHOR
			// changed something, so the copy that landed is the honest answer.
			//
			// Not load-bearing on its own: `previousRef` is a fast path, and a wrong
			// entry here only costs a `queue.push` that the hash check then drops (see
			// the watcher below, and `SyncQueue.push`). What actually stopped the old
			// bug pushing stale text back over somebody else's work is that a REFUSED
			// pull now writes no `pushedHash` at all.
			previousRef.current.set(story.id, outcome.story);

			return true;
		},
		[recordStore]
	);

	// The queue reaches this through a ref, so it can be memoised on `client` alone.
	React.useEffect(() => {
		applyPulledStoryRef.current = applyPull;
	}, [applyPull]);

	const pull = React.useCallback(
		async (storyId: string, ifNoneMatch?: number) => {
			if (!client) {
				return;
			}

			updateSyncRecord(storyId, {state: 'pulling'});
			setRecords({...allSyncRecords()});

			const fetched = await client.getStory(storyId, ifNoneMatch);

			if (fetched === NOT_MODIFIED) {
				updateSyncRecord(storyId, {state: 'idle'});
				setRecords({...allSyncRecords()});
				return;
			}

			applyPull(fetched.story, fetched.rev);
		},
		[applyPull, client]
	);

	/**
	 * One story, one row of the decision table, applied.
	 *
	 * Both callers go through here: the poll, which learns `server` from an index entry,
	 * and the websocket, which learns it from a `story` / `deleted` / `revived` message. A
	 * second copy of this for the socket is exactly how the two paths would come to
	 * disagree about what a stale-and-dirty story means.
	 *
	 * `reconcileVerified`, not the bare table: a `conflict` out of the table is a
	 * SUSPICION taken on this browser's own bookkeeping, and one browser can be behind its
	 * own landed write (`docs/sliders/bugs/rev-lag.md`). The verification fetches and
	 * compares content, so what arrives here is an answer. This is the "next page load"
	 * path — the poll on mount is what repairs a tab-hide push whose receipt died.
	 */
	const reconcileStory = React.useCallback(
		async (
			story: Story,
			server: {rev: number; deleted: boolean; lastClient?: string} | undefined
		) => {
			if (!queue || !client) {
				return;
			}

			const decision = await reconcileVerified({
				client,
				local: story,
				records: recordStore,
				server: server ? {deleted: server.deleted, rev: server.rev} : undefined
			});

			// Deleted from the library while that was being worked out.
			if (!storiesRef.current.some(({id}) => id === story.id)) {
				return;
			}

			switch (decision) {
				case 'pull':
					// A pull the store already refused at this rev is not worth asking for
					// again: landing one clears the story's undo stack, so a poll that
					// keeps trying would wipe the author's history on a timer. `Checkout`
					// is the way past this; the block lifts on its own the moment the
					// server's rev moves.
					if (
						server &&
						!pullAllowed(recordStore.get(story.id), server.rev)
					) {
						logSync('pull', 'skipped: refused at this rev', story.id, () => ({
							rev: server.rev
						}));
						break;
					}

					try {
						await pull(story.id);
					} catch (error) {
						setLastError(
							error instanceof Error ? error.message : String(error)
						);
					}
					break;

				case 'conflict':
					// Verified: the server really is holding something this browser did
					// not write. Only a person can say which copy wins.
					logSync('reconcile', 'conflict', story.id, () => ({
						conflictClient: server?.lastClient,
						conflictRev: server?.rev
					}));
					updateSyncRecord(story.id, {
						conflictClient: server?.lastClient,
						conflictRev: server?.rev,
						state: 'conflict'
					});
					break;

				case 'gone':
					// The text stays exactly where it is. All that changes is that this
					// browser stops pushing it, and the card offers Republish.
					updateSyncRecord(story.id, {state: 'gone'});
					queue.cancel(story.id);
					dispatchRef.current({
						props: {sync: false},
						storyId: story.id,
						type: 'updateStory'
					});
					break;

				case 'push':
					if (backendAutosave) {
						queue.push(story);
					}
					break;

				default:
					break;
			}
		},
		[backendAutosave, client, pull, queue, recordStore]
	);

	const refresh = React.useCallback(async () => {
		if (!client || !queue) {
			setConnected(false);
			return;
		}

		let entries: StoryIndexEntry[];

		try {
			entries = await client.listStories();
			setConnected(true);
			setLastError(undefined);
		} catch (error) {
			setConnected(false);
			setLastError(error instanceof Error ? error.message : String(error));
			return;
		}

		setIndex(entries);

		const byId = new Map(entries.map(entry => [entry.id, entry]));

		await Promise.all(
			storiesRef.current.map(story => {
				const entry = byId.get(story.id);

				return reconcileStory(
					story,
					entry
						? {
								deleted: entry.deleted,
								lastClient: entry.lastClient,
								rev: entry.rev
							}
						: undefined
				);
			})
		);
		setRecords({...allSyncRecords()});
	}, [client, queue, reconcileStory]);

	// Connect on mount, and whenever the credentials change.
	React.useEffect(() => {
		void refresh();
	}, [refresh]);

	// The polling fallback. It is not disabled when the socket is up, only slowed: a
	// message lost across a reconnect would otherwise never be noticed.
	React.useEffect(() => {
		if (!client) {
			return;
		}

		const timer = setInterval(
			() => void refresh(),
			socketConnected ? SOCKET_POLL_INTERVAL : POLL_INTERVAL
		);

		return () => clearInterval(timer);
	}, [client, refresh, socketConnected]);

	// Watch the store and queue pushes. This is the autosave path.
	React.useEffect(() => {
		const seen = previousRef.current;

		for (const story of stories) {
			const previous = seen.get(story.id);

			seen.set(story.id, story);

			if (!queue || !backendAutosave || story.sync !== true) {
				continue;
			}

			// First sight of a story after a reload: no diff to take, so fall back to the
			// hash, which is what `queue.push` checks anyway.
			if (previous && !hasPersistableChange(previous, story)) {
				continue;
			}

			queue.push(story);
		}

		for (const id of [...seen.keys()]) {
			if (!stories.some(story => story.id === id)) {
				seen.delete(id);
			}
		}
	}, [backendAutosave, queue, stories]);

	// Last chance to save before the tab is hidden or closed. `keepalive` is what lets the
	// request outlive the document.
	React.useEffect(() => {
		if (!queue) {
			return;
		}

		const onVisibilityChange = () => {
			if (document.visibilityState === 'hidden') {
				void queue.flushAll({keepalive: true});
			}
		};

		document.addEventListener('visibilitychange', onVisibilityChange);

		return () =>
			document.removeEventListener('visibilitychange', onVisibilityChange);
	}, [queue]);

	// ---------------------------------------------------------------------
	// The websocket: the fast path in front of the poll, plus presence
	// ---------------------------------------------------------------------

	/**
	 * One message off the bus.
	 *
	 * Two folds of the same message, one line apart and deliberately not combined.
	 * `presenceReducer` says who is here; `handleServerMessage` (`server-message.ts`) says
	 * what our stories should do about it. Both are pure of React and tested without one —
	 * everything below is the wiring that makes hook state look like an env.
	 */
	const handleServerEvent = React.useCallback(
		(message: ServerMessage) => {
			setPresence(current => presenceReducer(current, message));

			handleServerMessage(message, {
				onReconciled: () => setRecords({...allSyncRecords()}),
				reconcile: reconcileStory,
				records: recordStore,
				refresh: () => void refresh(),
				setIndex,
				// A function, not `stories`: a message can land at any moment between
				// renders, and an array captured at render time answers for a browser that
				// no longer exists.
				stories: () => storiesRef.current
			});
		},
		[reconcileStory, recordStore, refresh]
	);

	// A ref so the socket's listener never has to be torn down and rebuilt: reconnecting
	// on every keystroke-driven re-render of the handler would be worse than useless.
	//
	// The indirection survives the move of the body into `server-message.ts` and has to.
	// `handleServerEvent` still changes identity whenever `reconcileStory` or `refresh`
	// does, and those follow `client`, `queue` and `backendAutosave`; the `socket.onMessage`
	// subscription below is made once per CONNECTION, so anything it captured directly
	// would freeze at whatever the first render handed it. Reading through the ref is what
	// lets the callback keep being replaced while the socket is left alone.
	const handlerRef = React.useRef(handleServerEvent);

	handlerRef.current = handleServerEvent;

	React.useEffect(() => {
		setPresence(current =>
			current.selfId === (backendClientId ?? '')
				? current
				: {...current, selfId: backendClientId ?? ''}
		);
	}, [backendClientId]);

	React.useEffect(() => {
		if (!backendUrl || !backendToken || !backendClientId) {
			setSocketConnected(false);
			setPresence(presenceDisconnected);
			return;
		}

		const socket = createEventsSocket({
			clientId: backendClientId,
			clientName,
			stories: () =>
				storiesRef.current
					.filter(story => story.sync === true)
					.map(story => story.id),
			token: backendToken,
			url: backendUrl
		});

		socketRef.current = socket;

		const offMessage = socket.onMessage(message => handlerRef.current(message));
		const offStatus = socket.onStatus(next => {
			setSocketConnected(next);

			if (!next) {
				// Presence that cannot be refreshed is worse than none: a banner naming
				// someone who left twenty minutes ago is a lie the user cannot check.
				setPresence(presenceDisconnected);
				return;
			}

			// Say where we are again. The editor almost always opens a passage before the
			// handshake finishes, and after a reconnect the hub has forgotten us entirely
			// — either way, without this the author holds a lock nobody can see.
			const focus = focusRef.current;

			if (focus) {
				socket.send({passage: focus.passage, story: focus.story, t: 'focus'});
			}
		});

		socket.connect();

		return () => {
			offMessage();
			offStatus();
			socket.dispose();

			if (socketRef.current === socket) {
				socketRef.current = undefined;
			}
		};
	}, [backendClientId, backendToken, backendUrl, clientName]);

	const focusPassage = React.useCallback(
		(storyId: string, passageId: string | null) => {
			focusRef.current = {passage: passageId, story: storyId};
			socketRef.current?.send({
				passage: passageId,
				story: storyId,
				t: 'focus'
			});
		},
		[]
	);

	const blurPassage = React.useCallback(
		(storyId: string, passageId: string | null) => {
			const focus = focusRef.current;

			if (focus && focus.story === storyId && focus.passage === passageId) {
				// Closing a passage leaves the author in the story map, and the hub reads
				// it the same way. Forgetting the story here instead would cost this
				// browser its place on the story-list card after any reconnect.
				focusRef.current =
					passageId === null ? undefined : {passage: null, story: storyId};
			}

			socketRef.current?.send({passage: passageId, story: storyId, t: 'blur'});
		},
		[]
	);

	const stealPassage = React.useCallback(
		(storyId: string, passageId: string) => {
			// No optimistic local state: the hub echoes `stolen` back to the stealer too,
			// so both banners are driven by the same message on the same code path.
			socketRef.current?.send({passage: passageId, story: storyId, t: 'steal'});
		},
		[]
	);

	// The hub expires a silent client after 60 s. That is the backstop for a closed
	// laptop; for a closed tab, saying so is instant and costs one frame.
	React.useEffect(() => {
		const release = () => {
			const focus = focusRef.current;

			if (focus) {
				socketRef.current?.send({
					passage: focus.passage,
					story: focus.story,
					t: 'blur'
				});
			}
		};

		window.addEventListener('pagehide', release);
		window.addEventListener('beforeunload', release);

		return () => {
			window.removeEventListener('pagehide', release);
			window.removeEventListener('beforeunload', release);
		};
	}, []);

	// ---------------------------------------------------------------------
	// Actions
	// ---------------------------------------------------------------------

	const publish = React.useCallback(
		async (story: Story, options: {newIdentity?: boolean} = {}) => {
			if (!client) {
				return;
			}

			let target = story;

			if (options.newIdentity) {
				// "Publish as new" — the server already has something under this id, and
				// the author said it is not this story. A fresh id and ifid make it a
				// different document everywhere, which is what they meant.
				const id = uuid();

				target = {
					...story,
					id,
					ifid: uuid().toUpperCase(),
					passages: story.passages.map(passage => ({...passage, story: id})),
					sync: true
				};

				dispatchRef.current({storyId: story.id, type: 'deleteStory'});
				dispatchRef.current({props: target, type: 'createStory'});
				deleteSyncRecord(story.id);
			} else {
				target = {...story, sync: true};
				dispatchRef.current({
					props: {sync: true},
					storyId: story.id,
					type: 'updateStory'
				});
			}

			// Claim the hash before the PUT, not after: `sync: true` has just gone into
			// the store, so the watcher is about to see a change and queue a push. With a
			// blank hash that push would send this very body a second time — a wasted rev,
			// a burnt slot of the keep-N history, and a second row in the history dialog.
			//
			// `deleteSyncRecord` first, because this lowers a rev on purpose: the PUT
			// below carries no `If-Match` and overwrites whatever is on the server, so
			// anything this browser thought it knew is void. Records are monotonic in
			// `rev` (`sync-record.ts`), so a reset has to be said out loud — dropping the
			// record and minting it is that escape, and `checkoutStory` uses the same one.
			deleteSyncRecord(target.id);
			updateSyncRecord(target.id, {
				pushedHash: storyHash(target),
				rev: 0,
				state: 'pushing'
			});
			setRecords({...allSyncRecords()});

			try {
				const result = await client.putStory(target);

				updateSyncRecord(target.id, {
					lastError: undefined,
					lastPushedAt: Date.now(),
					pushedHash: storyHash(target),
					rev: result.rev,
					state: 'idle'
				});
				previousRef.current.set(target.id, target);
				setRecords({...allSyncRecords()});
			} catch (error) {
				// The claim above was optimistic; hand it back so the next edit retries.
				updateSyncRecord(target.id, {
					lastError: error instanceof Error ? error.message : String(error),
					pushedHash: '',
					state: 'error'
				});
				setRecords({...allSyncRecords()});
				throw error;
			}

			await refresh();
		},
		[client, refresh]
	);

	const republish = React.useCallback(
		async (story: Story) => {
			if (!client) {
				return;
			}

			const target: Story = {...story, sync: true};

			dispatchRef.current({
				props: {sync: true},
				storyId: story.id,
				type: 'updateStory'
			});

			const result = await client.reviveStory(target);

			updateSyncRecord(target.id, {
				lastError: undefined,
				lastPushedAt: Date.now(),
				pushedHash: storyHash(target),
				rev: result.rev,
				state: 'idle'
			});
			previousRef.current.set(target.id, target);
			setRecords({...allSyncRecords()});
			await refresh();
		},
		[client, refresh]
	);

	const checkout = React.useCallback(
		async (storyId: string, options: {withArt?: boolean} = {}) => {
			if (!client) {
				return;
			}

			try {
				await checkoutStory({
					client,
					// Through the refs: fetching the art can take minutes.
					dispatch: action => dispatchRef.current(action),
					fetchArt: options.withArt ? fetchStoryArt : undefined,
					onProgress: next => setStoryProgress(storyId, next),
					stories: () => storiesRef.current,
					storyId
				});
				setRecords({...allSyncRecords()});
			} finally {
				setStoryProgress(storyId, undefined);
			}

			await refresh();
		},
		[client, refresh, setStoryProgress]
	);

	// Another tab deleted a story, and maybe the server's copy with it. The server does not
	// tell: to it, all tabs of a browser are one client. Without a look, this tab would go
	// on offering to check out a story that is no more. A moment later, because a plain
	// delete reaches the server after it reaches storage.
	React.useEffect(() => {
		if (!client) {
			return;
		}

		let timer: ReturnType<typeof setTimeout> | undefined;

		function handleStorage(event: StorageEvent) {
			if (storyDeletedElsewhere(event)) {
				clearTimeout(timer);
				timer = setTimeout(() => void refresh(), 1000);
			}
		}

		window.addEventListener('storage', handleStorage);

		return () => {
			clearTimeout(timer);
			window.removeEventListener('storage', handleStorage);
		};
	}, [client, refresh]);

	const removeFromServer = React.useCallback(
		async (storyId: string, purge = false) => {
			if (!client) {
				return;
			}

			try {
				await client.deleteStory(storyId, purge);
			} catch (error) {
				// Already gone is what was asked for.
				if (!isServerError(error) || !error.gone) {
					throw error;
				}
			}

			queue?.cancel(storyId);
			deleteSyncRecord(storyId);

			if (storiesRef.current.some(story => story.id === storyId)) {
				dispatchRef.current({
					props: {sync: false},
					storyId,
					type: 'updateStory'
				});
			}

			setRecords({...allSyncRecords()});
			await refresh();
		},
		[client, queue, refresh]
	);

	const purge = React.useCallback(
		async (storyId: string, from: {client?: boolean; server?: boolean}) => {
			const held = () =>
				storiesRef.current.find(story => story.id === storyId);
			const synced = held()?.sync === true;
			const setSynced = (sync: boolean) =>
				dispatchRef.current({props: {sync}, storyId, type: 'updateStory'});

			if (from.server) {
				if (!client) {
					throw new Error('No server is set up.');
				}

				// Before the request, not after: an autosave between the two would put the
				// story straight back.
				if (synced) {
					setSynced(false);
				}

				await queue?.settle(storyId);

				try {
					await client.deleteStory(storyId, true);
				} catch (error) {
					// Already gone is what was asked for.
					if (!isServerError(error) || !error.gone) {
						if (synced && held()) {
							setSynced(true);
						}

						throw error;
					}
				}

				setIndex(current => current.filter(entry => entry.id !== storyId));
			}

			if (from.client) {
				await queue?.settle(storyId);

				if (held()) {
					dispatchRef.current({storyId, type: 'deleteStory'});
				}
			}

			deleteSyncRecord(storyId);
			setRecords({...allSyncRecords()});

			// Not awaited: it is done, whatever the next look at the server says.
			void refresh();
		},
		[client, queue, refresh]
	);

	const resolveKeepMine = React.useCallback(
		async (target: Story) => {
			const storyId = target.id;
			const story =
				storiesRef.current.find(item => item.id === storyId) ?? target;

			if (!client) {
				return;
			}

			// Re-read to learn the rev we are overwriting. Their version is already a
			// snapshot in `revs/`, one click from coming back.
			const current = await client.getStory(storyId);
			const rev = current === NOT_MODIFIED ? undefined : current.rev;
			const result = await client.putStory(story, rev);

			updateSyncRecord(storyId, {
				conflictClient: undefined,
				conflictRev: undefined,
				lastError: undefined,
				lastPushedAt: Date.now(),
				pushedHash: storyHash(story),
				rev: result.rev,
				state: 'idle'
			});
			previousRef.current.set(storyId, story);
			setRecords({...allSyncRecords()});
		},
		[client]
	);

	const resolveTakeTheirs = React.useCallback(
		async (target: Story) => {
			const storyId = target.id;
			const story =
				storiesRef.current.find(item => item.id === storyId) ?? target;

			if (!client) {
				return;
			}

			// The author's version is duplicated before it is replaced. No sync path
			// destroys anything — worst case, something gets renamed.
			const copyId = uuid();

			dispatchRef.current({
				props: {
					...story,
					id: copyId,
					ifid: uuid().toUpperCase(),
					name: unusedName(
						`${story.name} (my copy)`,
						storiesRef.current.map(item => item.name)
					),
					passages: story.passages.map(passage => ({
						...passage,
						id: uuid(),
						story: copyId
					})),
					sync: false
				},
				type: 'createStory'
			});

			await pull(storyId);
			setRecords({...allSyncRecords()});
		},
		[client, pull]
	);

	const setSync = React.useCallback(
		(story: Story, sync: boolean) => {
			dispatchRef.current({
				props: {sync},
				storyId: story.id,
				type: 'updateStory'
			});

			if (sync) {
				updateSyncRecord(story.id, {state: 'dirty'});
				queue?.push({...story, sync: true});
			} else {
				queue?.cancel(story.id);
				deleteSyncRecord(story.id);
			}

			setRecords({...allSyncRecords()});
		},
		[queue]
	);

	const ghosts = React.useMemo(
		() =>
			index
				.filter(
					entry =>
						!entry.deleted && !stories.some(story => story.id === entry.id)
				)
				.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
		[index, stories]
	);

	const clientsIn = React.useCallback(
		(storyId: string) => clientsInStory(presence, storyId),
		[presence]
	);

	const lock = React.useCallback(
		(storyId: string, passageId: string) =>
			passageLock(presence, storyId, passageId),
		[presence]
	);

	const value = React.useMemo<ServerSyncContextProps>(
		() => ({
			actions: {
				checkout,
				publish,
				purge,
				refresh,
				removeFromServer,
				republish,
				resolveKeepMine,
				resolveTakeTheirs,
				setSync
			},
			blurPassage,
			client,
			clientsIn,
			connected,
			focusPassage,
			ghosts,
			index,
			lastError,
			lock,
			presence,
			progress,
			records,
			socketConnected,
			stealPassage
		}),
		[
			blurPassage,
			checkout,
			client,
			clientsIn,
			connected,
			focusPassage,
			ghosts,
			index,
			lastError,
			lock,
			presence,
			progress,
			publish,
			purge,
			records,
			refresh,
			removeFromServer,
			republish,
			resolveKeepMine,
			resolveTakeTheirs,
			setSync,
			socketConnected,
			stealPassage
		]
	);

	// The Playwright suite polls this instead of guessing at timings. Cheap enough to
	// leave on in production, and it makes a bug report reproducible.
	React.useEffect(() => {
		(globalThis as Record<string, unknown>).__slidersSync = {
			connected,
			ghosts,
			presence: presence.clients,
			records,
			socketConnected
		};
	}, [connected, ghosts, presence, records, socketConnected]);

	return value;
}
