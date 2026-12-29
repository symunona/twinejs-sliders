/**
 * The Translations window against a real server (docs/sliders/20-i18n.md): add a language,
 * type, lose the server, share the table with somebody, and read the result in Korean.
 *
 * Named `server-*` for the `server-sync` project: needs Go, see `server-helpers.ts`.
 */

import type {Page} from '@playwright/test';
import * as path from 'node:path';
import {
	Editor,
	enterStory,
	expect,
	ghostCard,
	goOffline,
	goOnline,
	selectStory,
	test,
	TestServer
} from './server-helpers';

const ID = '33333333-3333-4333-8333-333333333330';
const NAME = 'Many Words';
const SCENES = 8;
const BEATS = 8;

function story() {
	return {
		id: ID,
		ifid: ID.toUpperCase(),
		lastUpdate: '2026-01-01T00:00:00.000Z',
		name: NAME,
		passages: Array.from({length: SCENES}, (_, scene) => ({
			height: 100,
			highlighted: false,
			id: `${ID.slice(0, -1)}${scene + 1}`,
			left: scene * 150,
			name: `Page ${scene + 1}`,
			selected: false,
			story: ID,
			tags: [],
			text:
				(scene === 0 ? 'sliders.clickCue: false\n--\n' : '') +
				`[scene]\nlinks: {next: Page ${Math.min(scene + 2, SCENES)}}\nlinkList: {show: never}\nbeats:\n` +
				Array.from(
					{length: BEATS},
					(_, beat) =>
						`  - ${beat % 3 ? 'mira' : 'joren'}: "Line ${beat + 1} of page ${scene + 1}, about the lamp."\n`
				).join(''),
			top: 0,
			width: 100
		})),
		script: '',
		snapToGrid: true,
		startPassage: `${ID.slice(0, -1)}1`,
		storyFormat: 'Sliders',
		storyFormatVersion: '0.2.0',
		stylesheet: '',
		tagColors: {},
		tags: [],
		zoom: 1
	};
}

async function put(server: TestServer) {
	const response = await server.api(`/api/v1/stories/${ID}`, {
		body: JSON.stringify({client: 'playwright', story: story()}),
		headers: {'Content-Type': 'application/json'},
		method: 'PUT'
	});

	expect(response.ok).toBe(true);
}

async function open({page}: Editor, checkout = true) {
	if (checkout) {
		await page.reload();

		const card = ghostCard(page, NAME);

		await expect(card).toBeVisible({timeout: 20000});
		await card.getByTestId('ghost-checkout').click();
		await expect(card).toHaveCount(0, {timeout: 60000});
	}

	await enterStory(page, NAME);
	await page.getByRole('button', {name: 'Translations', exact: true}).click();
	await expect(page.getByRole('dialog', {name: 'Translations'})).toBeVisible();
}

const rows = (page: Page) => page.locator('.translation-row');
const cell = (page: Page, index: number) =>
	rows(page).nth(index).locator('textarea');

async function shot(page: Page, name: string) {
	if (process.env.SHOTS) {
		await page.screenshot({path: path.join(process.env.SHOTS, `${name}.png`)});
	}
}

test('a story is translated in the editor', async ({
	alice,
	bob,
	browser,
	server
}) => {
	const {page} = alice;

	await put(server);
	await open(alice);
	await shot(page, '1-none');
	await page
		.getByRole('dialog', {name: 'Translations'})
		.getByRole('button', {name: 'Add', exact: true})
		.click();
	await expect(rows(page)).toHaveCount(SCENES * BEATS);

	// Yellow while it is on its way, clear when the server has it.
	await cell(page, 0).click();
	await page.keyboard.type('첫 번째 줄');
	await expect(rows(page).nth(0)).toHaveClass(/unsaved/);
	await shot(page, '2-typing');
	await expect(rows(page).nth(0)).not.toHaveClass(/unsaved/, {timeout: 20000});
	await expect(page.getByText('All saved')).toBeVisible();
	await shot(page, '3-saved');

	// A syllable in the making: not saved, not lost.
	const cdp = await page.context().newCDPSession(page);

	await cell(page, 1).click();

	for (const text of ['ㄴ', '나', '난']) {
		await cdp.send('Input.imeSetComposition', {
			selectionEnd: 1,
			selectionStart: 1,
			text
		});
		await page.waitForTimeout(500);
	}

	await page.waitForTimeout(1000);
	await expect(cell(page, 1)).toHaveValue('난');
	await expect(rows(page).nth(1)).toHaveClass(/unsaved/);
	await cdp.send('Input.insertText', {text: '난'});
	await page.keyboard.type('로');
	await expect(cell(page, 1)).toHaveValue('난로');
	await expect(rows(page).nth(1)).not.toHaveClass(/unsaved/, {timeout: 20000});

	// The server goes away. The words stay, through a reload too.
	await goOffline(alice);
	await cell(page, 2).click();
	await page.keyboard.type('서버 없음');
	await expect(page.getByText(/the server is not answering/)).toBeVisible({
		timeout: 20000
	});
	await expect(rows(page).nth(2)).toHaveClass(/unsaved/);
	await shot(page, '4-offline');
	await page.reload();
	await page.getByRole('button', {name: 'Translations', exact: true}).click();
	await expect(cell(page, 2)).toHaveValue('서버 없음', {timeout: 20000});
	await expect(rows(page).nth(2)).toHaveClass(/unsaved/);
	await goOnline(alice);
	await expect(rows(page).nth(2)).not.toHaveClass(/unsaved/, {timeout: 60000});

	// Two people, two lines.
	await open(bob);
	await expect(cell(bob.page, 2)).toHaveValue('서버 없음', {timeout: 20000});
	await Promise.all([
		cell(page, 3).fill('앨리스'),
		cell(bob.page, 4).fill('밥')
	]);
	await expect(cell(page, 4)).toHaveValue('밥', {timeout: 20000});
	await expect(cell(bob.page, 3)).toHaveValue('앨리스', {timeout: 20000});

	// Earlier wording, back again. Then none left.
	await cell(page, 0).fill('바꾼 줄');
	await cell(page, 0).blur();
	await rows(page).nth(0).getByRole('button', {name: 'Previous versions'}).click();
	await shot(page, '5-versions');
	await page.getByRole('button', {name: /첫 번째 줄/}).click();
	await expect(cell(page, 0)).toHaveValue('첫 번째 줄');
	await page.getByRole('button', {name: 'More', exact: true}).click();
	await page.getByRole('button', {name: 'Cleanse translation history'}).click();
	await shot(page, '6-cleanse');
	await page
		.getByRole('dialog', {name: 'Translations'})
		.getByRole('button', {name: 'Delete', exact: true})
		.click();
	await expect(page.getByRole('button', {name: 'Previous versions'})).toHaveCount(0);

	// No key: it says so. The answer below is made up, nothing goes to Google.
	await page.getByRole('button', {name: /missing lines/}).click();
	await expect(page.getByText('Auto translate needs a Google key.')).toBeVisible();
	await shot(page, '7-no-key');
	await expect(page.getByText('All saved')).toBeVisible({timeout: 20000});
});

test('auto translate, and the page in Korean', async ({alice, browser, server}) => {
	const {page} = alice;

	await alice.context.addInitScript(() => {
		window.localStorage.setItem(
			'twine-prefs-key',
			JSON.stringify({id: 'key', name: 'geminiApiKey', value: 'made-up'})
		);
		window.localStorage.setItem(
			'twine-prefs',
			`${window.localStorage.getItem('twine-prefs')},key`
		);
	});
	await alice.context.route('https://generativelanguage.googleapis.com/**', async route => {
		const {translate} = JSON.parse(
			route.request().postDataJSON().contents[0].parts[0].text
		);

		await new Promise(resolve => setTimeout(resolve, 700));
		await route.fulfill({
			json: {
				candidates: [
					{
						content: {
							parts: [
								{
									text: JSON.stringify(
										translate.map((id: string) => ({id, text: `번역 ${id}`}))
									)
								}
							]
						}
					}
				]
			}
		});
	});
	await put(server);
	await open(alice);
	await page
		.getByRole('dialog', {name: 'Translations'})
		.getByRole('button', {name: 'Add', exact: true})
		.click();
	await expect(rows(page)).toHaveCount(SCENES * BEATS);
	await cell(page, 0).fill('손으로 쓴 줄');
	await cell(page, 0).blur();
	await page.getByRole('button', {name: /missing lines/}).click();
	await expect(page.locator('.translations progress')).toBeVisible();
	await shot(page, '8-running');
	await expect(page.getByText(/Filled: 63/)).toBeVisible({timeout: 30000});
	await expect(cell(page, 0)).toHaveValue('손으로 쓴 줄');
	await expect(cell(page, 63)).toHaveValue(/번역/);
	await expect(page.getByText('All saved')).toBeVisible({timeout: 20000});
	await shot(page, '9-filled');
	await page.evaluate(() =>
		document.documentElement.setAttribute('data-app-theme', 'dark')
	);
	await cell(page, 5).fill('어두운 화면');
	await shot(page, '10-dark');
	await expect(rows(page).nth(5)).not.toHaveClass(/unsaved/, {timeout: 20000});
	await page
		.getByRole('dialog', {name: 'Translations'})
		.getByRole('button', {name: /Unmaximize|Restore Size|Unmaximise/})
		.click();
	await shot(page, '11-narrow');

	await page.goto(new URL('/', page.url()).href);
	await selectStory(page, NAME);
	await Promise.all([
		page.waitForResponse(
			response =>
				response.url().endsWith('/player') && response.request().method() === 'PUT',
			{timeout: 30000}
		),
		page.getByRole('button', {name: 'Copy Public URL'}).click()
	]);

	const reader = await (await browser.newContext()).newPage();

	await reader.goto(`${server.url}/pub/${ID}?lang=ko`);
	await reader.getByRole('button', {name: /시작/}).click({timeout: 20000});
	await expect(reader.locator('sliders-stage')).toContainText('손으로 쓴 줄');
	await shot(reader, '12-player');
});
