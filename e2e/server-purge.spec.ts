/**
 * Purging stories from the library, and a deleted story staying deleted.
 *
 * Two TABS (one context) share `localStorage`; two EDITORS (two contexts) do not.
 */

import type {Page} from '@playwright/test';
import {
	expect,
	expectSyncState,
	ghostCard,
	goOffline,
	goToLibrary,
	newStory,
	publishStory,
	refreshServer,
	selectStory,
	storyCard,
	test,
	waitForLibrary
} from './server-helpers';
import {BASE_URL} from './sliders-helpers';

const STORY = 'Purge me';

/** Names of the stories really in `localStorage`, plus passages nobody owns. */
const stored = (page: Page) =>
	page.evaluate(() => {
		const ids = (key: string) =>
			(localStorage.getItem(key) ?? '').split(',').filter(Boolean);

		return {
			passages: ids('twine-passages').length,
			stories: ids('twine-stories').map(
				id => JSON.parse(localStorage.getItem(`twine-stories-${id}`) ?? '{}').name
			)
		};
	});

const gone = {passages: 0, stories: []};

async function published(page: Page) {
	await newStory(page, STORY);
	await goToLibrary(page);
	await publishStory(page, STORY);
	await expectSyncState(page, STORY, 'idle');
}

test.describe('Delete button', () => {
	test('a story deleted here stays deleted with a second tab open', async ({
		alice,
		server
	}) => {
		const {context, page} = alice;

		await published(page);

		const second = await context.newPage();

		await second.goto(BASE_URL);
		await waitForLibrary(second);
		await expect(storyCard(second, STORY)).toBeVisible();

		await selectStory(page, STORY);
		await page.getByRole('button', {exact: true, name: 'Delete'}).click();
		await page
			.getByTestId('delete-also-remove-server')
			.click();
		await page
			.getByRole('dialog')
			.getByRole('button', {exact: true, name: 'Delete'})
			.click();

		await expect(storyCard(page, STORY)).toHaveCount(0);
		await expect
			.poll(async () => (await server.storyNamed(STORY))?.deleted ?? true)
			.toBe(true);
		await expect(storyCard(second, STORY)).toHaveCount(0);

		// This is what used to write it back: the story is gone from the server, so the
		// second tab turned its sync off, and saved it.
		await refreshServer(second);
		await expect(ghostCard(second, STORY)).toHaveCount(0);
		await second.waitForTimeout(1000);
		expect(await stored(second)).toEqual(gone);

		await page.reload();
		await waitForLibrary(page);
		await expect(storyCard(page, STORY)).toHaveCount(0);
	});
});

const SHOTS = process.env.PURGE_SHOTS;

async function openPurge(page: Page) {
	await page.getByRole('button', {name: `More actions for “${STORY}”`}).click();

	if (SHOTS) {
		await page.waitForTimeout(300);
		await page.screenshot({path: `${SHOTS}/menu.png`});
	}

	await page.getByRole('button', {name: 'Purge…'}).click();

	return page.locator('.purge-story-dialog');
}

async function shot(page: Page, name: string) {
	if (SHOTS) {
		await page.waitForTimeout(400);
		await page.screenshot({path: `${SHOTS}/${name}.png`});
	}
}

test.describe('Purge', () => {
	test('from this browser, then from the server', async ({alice, server}) => {
		const {page} = alice;

		await published(page);

		let dialog = await openPurge(page);

		await expect(dialog).toContainText('in this browser and on the server');
		await expect(dialog.getByRole('button', {name: /^Delete from/})).toHaveCount(
			3
		);
		await shot(page, 'both');
		await dialog.getByRole('button', {name: 'Delete from This Browser'}).click();
		await expect(dialog).toHaveCount(0);
		await expect(ghostCard(page, STORY)).toBeVisible();
		expect(await stored(page)).toEqual(gone);

		// Not pulled back by a reload or another look.
		await page.reload();
		await waitForLibrary(page);
		await refreshServer(page);
		await expect(ghostCard(page, STORY)).toBeVisible();
		await expect(storyCard(page, STORY)).toHaveCount(0);
		expect(await stored(page)).toEqual(gone);

		dialog = await openPurge(page);
		await expect(dialog).toContainText('only on the server');
		await expect(dialog.getByRole('button', {name: /^Delete from/})).toHaveCount(
			1
		);
		await shot(page, 'server');
		await dialog.getByRole('button', {name: 'Delete from Server'}).click();
		await expect(ghostCard(page, STORY)).toHaveCount(0);
		expect(await server.storyNamed(STORY)).toBeUndefined();
	});

	test('from the server keeps it here; then from this browser', async ({
		alice,
		bob,
		server
	}) => {
		const {page} = alice;

		await published(page);

		// Bob holds it too, and must not bring it back.
		await refreshServer(bob.page);
		await ghostCard(bob.page, STORY)
			.getByRole('button', {name: 'Check Out'})
			.click();
		await expect(storyCard(bob.page, STORY)).toBeVisible({timeout: 30000});

		let dialog = await openPurge(page);

		await dialog.getByRole('button', {name: 'Delete from Server'}).click();
		await expect(dialog).toHaveCount(0);
		await expect(storyCard(page, STORY)).toBeVisible();
		await page.reload();
		await waitForLibrary(page);
		await refreshServer(page);
		await refreshServer(bob.page);
		await page.waitForTimeout(2000);
		expect(await server.storyNamed(STORY)).toBeUndefined();
		await expect(storyCard(bob.page, STORY)).toBeVisible();
		expect((await stored(page)).stories).toEqual([STORY]);

		dialog = await openPurge(page);
		await expect(dialog).toContainText('only in this browser');
		await shot(page, 'client');
		await dialog.getByRole('button', {name: 'Delete from This Browser'}).click();
		await expect(storyCard(page, STORY)).toHaveCount(0);
		await page.reload();
		await waitForLibrary(page);
		expect(await stored(page)).toEqual(gone);
	});

	test('from both, with the story open in another tab', async ({
		alice,
		server
	}) => {
		const {context, page} = alice;

		await published(page);

		const second = await context.newPage();

		await second.goto(BASE_URL);
		await waitForLibrary(second);
		await storyCard(second, STORY).dblclick();
		await expect(second.locator('.story-edit-route')).toBeAttached();

		const dialog = await openPurge(page);

		await dialog.getByRole('button', {name: 'Delete from Both'}).click();
		await expect(storyCard(page, STORY)).toHaveCount(0);
		await expect(second.getByTestId('cloud-story-gate')).toBeVisible();
		await second.getByRole('button', {name: 'Back to Library'}).click();
		await waitForLibrary(second);
		await expect(storyCard(second, STORY)).toHaveCount(0);
		await expect(ghostCard(second, STORY)).toHaveCount(0);
		await page.reload();
		await waitForLibrary(page);
		await refreshServer(page);
		await expect(ghostCard(page, STORY)).toHaveCount(0);
		expect(await stored(page)).toEqual(gone);
		expect(await server.storyNamed(STORY)).toBeUndefined();
	});

	test('with the server away, only here', async ({alice}) => {
		const {page} = alice;

		await published(page);
		await goOffline(alice);

		const dialog = await openPurge(page);

		await expect(dialog).toContainText('cannot be reached');
		await expect(dialog.getByRole('button', {name: /^Delete from/})).toHaveCount(
			1
		);
		await shot(page, 'offline');
		await dialog.getByRole('button', {name: 'Delete from This Browser'}).click();
		await expect(storyCard(page, STORY)).toHaveCount(0);
		expect(await stored(page)).toEqual(gone);
	});
});
