/**
 * A story in two languages, end to end (docs/sliders/20-i18n.md): `scripts/story-lang.mjs`
 * translates it on a real server, the app publishes it, and the public page is read in both.
 *
 * Named `server-*` for the `server-sync` project: needs Go, see `server-helpers.ts`.
 */

import type {Browser, Page} from '@playwright/test';
import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {expect, ghostCard, selectStory, test, TestServer} from './server-helpers';

const COVER = 'e2e/fixtures/assets/tavern-night.png';
const SIGN = 'text: {say: "OPEN LATE", as: title, w: 0.4, h: 0.2}';

function story(id: string, name: string) {
	const passage = (pid: string, title: string, text: string) => ({
		height: 100,
		highlighted: false,
		id: pid,
		left: 0,
		name: title,
		selected: false,
		story: id,
		tags: [],
		text,
		top: 0,
		width: 100
	});

	return {
		id,
		ifid: id.toUpperCase(),
		lastUpdate: '2026-01-01T00:00:00.000Z',
		name,
		passages: [
			passage(
				`${id.slice(0, -1)}a`,
				'Start',
				`sliders.clickCue: false\n--\n[scene]\nlinks: {next: Two}\nlinkList: {show: never}\nprops:\n  sign: {at: [0, 0.3], ${SIGN}}\nbeats:\n  - voice: {say: "HELLO", as: shard}\n  - box: "The lamp hums."\n`
			),
			passage(
				`${id.slice(0, -1)}b`,
				'Two',
				'[scene]\nfrom: Start\nbeats:\n  - voice: "Not translated"\n'
			)
		],
		script: '',
		snapToGrid: true,
		startPassage: `${id.slice(0, -1)}a`,
		storyFormat: 'Sliders',
		storyFormatVersion: '0.2.0',
		stylesheet: '',
		tagColors: {},
		tags: [],
		zoom: 1
	};
}

const KOREAN: Record<string, string> = {
	'HELLO': '*안녕하세요!*',
	'OPEN LATE': '늦게까지 영업',
	'The lamp hums.': '램프가 웅웅거려요.'
};

function lang(server: TestServer, ...args: string[]) {
	return execFileSync('node', ['scripts/story-lang.mjs', ...args], {
		encoding: 'utf8',
		env: {...process.env, LIB_SERVER_URL: server.url, LIB_TOKEN: server.token}
	});
}

async function put(server: TestServer, id: string, name: string) {
	const response = await server.api(`/api/v1/stories/${id}`, {
		body: JSON.stringify({client: 'playwright', story: story(id, name)}),
		headers: {'Content-Type': 'application/json'},
		method: 'PUT'
	});

	expect(response.ok).toBe(true);
}

/** Checks the story out and publishes it, the way an author does. */
async function publish(page: Page, name: string) {
	const card = ghostCard(page, name);

	await expect(card).toBeVisible({timeout: 20000});
	await card.getByTestId('ghost-checkout').click();
	await expect(card).toHaveCount(0, {timeout: 60000});
	await selectStory(page, name);

	const [answer] = await Promise.all([
		page.waitForResponse(
			response =>
				response.url().endsWith('/player') && response.request().method() === 'PUT',
			{timeout: 30000}
		),
		page.getByRole('button', {name: 'Copy Public URL'}).click()
	]);

	expect(answer.ok()).toBe(true);
}

async function read(browser: Browser, url: string, locale: string) {
	const context = await browser.newContext({locale});
	const page = await context.newPage();

	await page.goto(url);
	return page;
}

async function shot(page: Page, name: string) {
	if (process.env.SHOTS) {
		await page.screenshot({path: path.join(process.env.SHOTS, `${name}.png`)});
	}
}

test('a translated story is read in either language', async ({
	alice,
	browser,
	server
}, info) => {
	const id = '11111111-1111-4111-8111-111111111110';
	const plain = '22222222-2222-4222-8222-222222222220';
	const dir = info.outputPath('work');

	await put(server, id, 'Two Tongues');
	await put(server, plain, 'One Tongue');
	lang(server, 'extract', id, '--lang', 'ko', '--dir', dir);

	const file = path.join(dir, 'ko.json');
	const work = JSON.parse(fs.readFileSync(file, 'utf8'));

	for (const line of Object.values<{src: string; text: string}>(work.lines)) {
		line.text = KOREAN[line.src] ?? '';
	}

	fs.writeFileSync(file, JSON.stringify(work));
	expect(
		lang(server, 'apply', id, '--lang', 'ko', '--dir', dir, '--cover', COVER)
	).toContain('no translation');

	await alice.page.reload();
	await publish(alice.page, 'Two Tongues');
	await publish(alice.page, 'One Tongue');

	const url = `${server.url}/pub/${id}`;
	const flags = '.sliders-languages a';

	// A Korean browser opens in Korean, and waits: nobody has said so yet.
	const ko = await read(browser, url, 'ko-KR');
	const play = ko.getByRole('button', {name: /시작/});

	await expect(play).toBeEnabled({timeout: 20000});
	await expect(ko.locator(flags)).toHaveCount(2);
	await expect(ko.getByRole('link', {name: '한국어'})).toHaveAttribute(
		'aria-current',
		'true'
	);
	await expect(ko.locator('.sliders-cover[data-at]')).toBeVisible();
	await shot(ko, 'cover-ko');
	await play.click();
	await expect(ko.locator(flags)).toHaveCount(0);

	const stage = ko.locator('sliders-stage');

	await expect(stage).toContainText('늦게까지 영업');
	await expect(stage).toContainText('안녕하세요!');
	await shot(ko, 'one-ko');
	await ko.keyboard.press('ArrowRight');
	await expect(stage).toContainText('램프가 웅웅거려요.');
	await ko.keyboard.press('ArrowRight');
	// The sign is inherited, in Korean. The line has no translation, so it stays.
	await expect(stage).toContainText('Not translated');
	await expect(stage).toContainText('늦게까지 영업');
	await shot(ko, 'two-ko');

	// An English one switches on the cover: same page, new words, remembered.
	const en = await read(browser, url, 'en-US');

	await expect(en.getByRole('button', {name: /Play/})).toBeEnabled({timeout: 20000});
	await expect(en.getByRole('link', {name: 'English'})).toHaveAttribute(
		'aria-current',
		'true'
	);
	await en.evaluate(() => ((window as {same?: boolean}).same = true));
	await en.getByRole('link', {name: '한국어'}).click();
	await en.getByRole('button', {name: /시작/}).click();
	await expect(en.locator('sliders-stage')).toContainText('늦게까지 영업');
	await expect(en.locator('sliders-stage')).toContainText('안녕하세요!');
	await expect(en.locator('html')).toHaveAttribute('lang', 'ko');
	expect(await en.evaluate(() => (window as {same?: boolean}).same)).toBe(true);
	// Every load ends on the start screen, with nothing of the story behind it.
	await en.reload();
	await expect(en.getByRole('button', {name: /시작/})).toBeEnabled({timeout: 20000});
	await expect(en.locator('sliders-stage')).toHaveCount(0);
	await en.getByRole('button', {name: /시작/}).click();
	await expect(en.locator('sliders-stage')).toContainText('안녕하세요!');

	// The buttons Tab brings up: a flag in the middle of a scene, Home, and back.
	const lamp = en.locator('sliders-stage');

	await en.keyboard.press('ArrowRight');
	await expect(lamp).toContainText('램프가 웅웅거려요.');
	await en.keyboard.press('Tab');
	await en.locator('.sliders-controls').getByRole('link', {name: 'English'}).click();
	await expect(lamp).toContainText('The lamp hums.');
	await expect(lamp).toContainText('OPEN LATE');
	await en.getByRole('button', {name: 'Forward'}).click();
	await expect(lamp).toContainText('Not translated');
	await en.getByRole('button', {name: 'Start screen'}).click();
	await expect(en.locator('.sliders-controls')).toHaveCount(0);
	await en.getByRole('button', {name: /Continue/}).click();
	await expect(lamp).toContainText('Not translated');
	await en.reload();
	await en.getByRole('button', {name: /Restart/}).click({timeout: 20000});
	await expect(lamp).toContainText('HELLO');

	// The address wins over the browser.
	const asked = await read(browser, `${url}?lang=en`, 'ko-KR');

	await asked.getByRole('button', {name: /Play/}).click({timeout: 20000});
	await expect(asked.locator('sliders-stage')).toContainText('HELLO');
	await expect(asked.locator('sliders-stage')).toContainText('OPEN LATE');
	await expect(asked.locator('.sliders-boot')).toHaveCount(0);
	await shot(asked, 'one-en');

	const single = await read(browser, `${server.url}/pub/${plain}?lang=ko`, 'ko-KR');

	await single.getByRole('button', {name: /Play/}).click({timeout: 20000});
	await expect(single.locator('sliders-stage')).toContainText('HELLO');
	await expect(single.locator('.sliders-languages')).toHaveCount(0);
});
