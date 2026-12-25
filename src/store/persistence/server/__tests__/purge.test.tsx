import {act, render, waitFor} from '@testing-library/react';
import * as React from 'react';
import {FakeStateProvider} from '../../../../test-util';
import {useStoriesContext, type Story} from '../../../stories';
import {
	resetSyncRecordsForTests,
	storyHash,
	syncRecord,
	updateSyncRecord
} from '../sync-record';
import {testStory} from '../test-fixtures';
import {useServerSync, type ServerSyncContextProps} from '../use-server-sync';

let sync: ServerSyncContextProps;
let stories: Story[];
let listed: Record<string, unknown>[];
let deleteStatus: number;
let calls: string[];

const Probe = () => {
	sync = useServerSync();
	stories = useStoriesContext().stories;

	return null;
};

function answer(status: number, body: unknown) {
	return {
		headers: {get: () => null},
		json: async () => body,
		ok: status < 300,
		status,
		statusText: ''
	} as unknown as Response;
}

const story = testStory({id: 'story-1', sync: true});

async function start(local: Story[] = [story], dirty = false) {
	updateSyncRecord(story.id, {
		pushedHash: dirty ? 'older' : storyHash(story),
		rev: 3
	});
	render(
		<FakeStateProvider
			prefs={{
				backendAutosave: true,
				backendClientId: 'me',
				backendToken: 'sekrit',
				backendUrl: 'https://example.test'
			}}
			stories={local}
		>
			<Probe />
		</FakeStateProvider>
	);
	await waitFor(() => expect(sync.connected).toBe(true));
	calls = [];
}

beforeEach(() => {
	jest.spyOn(console, 'warn').mockReturnValue();
	window.localStorage.clear();
	resetSyncRecordsForTests();
	listed = [
		{deleted: false, id: story.id, name: 'x', rev: 3, updatedAt: '2026-01-01'}
	];
	deleteStatus = 200;
	calls = [];
	(globalThis as Record<string, unknown>).fetch = jest.fn(
		async (url: string, init: RequestInit) => {
			const method = init.method ?? 'GET';

			calls.push(`${method} ${url.replace('https://example.test/api/v1', '')}`);

			if (method === 'DELETE') {
				if (deleteStatus === 200) {
					listed = [];
				}

				return answer(deleteStatus, {});
			}

			return url.endsWith('/stories')
				? answer(200, {stories: listed})
				: answer(200, {rev: 4});
		}
	);
});

afterEach(() => jest.restoreAllMocks());

describe('purge', () => {
	it('from this browser: leaves the server alone, and the story is a ghost', async () => {
		await start();
		await act(() => sync.actions.purge(story.id, {client: true}));
		expect(stories).toEqual([]);
		expect(syncRecord(story.id)).toBeUndefined();
		await waitFor(() => expect(sync.ghosts.map(g => g.id)).toEqual([story.id]));
		// Another look does not bring it back by itself.
		await act(() => sync.actions.refresh());
		expect(stories).toEqual([]);
		expect(calls.filter(call => !call.startsWith('GET'))).toEqual([]);
	});

	it('from the server: keeps the story here, not synced, and never sends it again', async () => {
		await start([story], true);
		jest.useFakeTimers();

		try {
			await act(() => sync.actions.purge(story.id, {server: true}));
			await act(async () => {
				jest.advanceTimersByTime(60000);
			});
		} finally {
			jest.useRealTimers();
		}

		expect(stories.map(s => [s.id, s.sync])).toEqual([[story.id, false]]);
		expect(calls.filter(call => !call.startsWith('GET'))).toEqual([
			'DELETE /stories/story-1?purge=1'
		]);
		expect(syncRecord(story.id)).toBeUndefined();
	});

	it('from both: gone here and there', async () => {
		await start();
		await act(() =>
			sync.actions.purge(story.id, {client: true, server: true})
		);
		expect(stories).toEqual([]);
		expect(calls).toContain('DELETE /stories/story-1?purge=1');
		await waitFor(() => expect(sync.ghosts).toEqual([]));
	});

	it('deletes nothing here when the server refuses, and syncs on', async () => {
		await start();
		deleteStatus = 500;
		await act(async () => {
			await expect(
				sync.actions.purge(story.id, {client: true, server: true})
			).rejects.toThrow();
		});
		expect(stories.map(s => [s.id, s.sync])).toEqual([[story.id, true]]);
		expect(syncRecord(story.id)?.rev).toBe(3);
	});

	it('takes "not there" from the server as done', async () => {
		await start();
		deleteStatus = 404;
		await act(() =>
			sync.actions.purge(story.id, {client: true, server: true})
		);
		expect(stories).toEqual([]);
	});

	it('stops offering it in a tab that only heard of the delete', async () => {
		await start([]);
		expect(sync.ghosts).toHaveLength(1);
		listed = [];
		window.dispatchEvent(
			new StorageEvent('storage', {
				key: `twine-stories-${story.id}`,
				newValue: null
			})
		);
		await waitFor(() => expect(sync.ghosts).toEqual([]), {timeout: 3000});
	});

	it('erases a story that is only on the server', async () => {
		await start([]);
		await act(() => sync.actions.purge(story.id, {server: true}));
		await waitFor(() => expect(sync.ghosts).toEqual([]));
	});
});
