import type {BackedAssetStore} from '@sliders/asset-store';
import type {Story} from '../../store/stories';
import {sceneRenames} from '../rename-plan';
import {collectAssetRefs} from '../sliders-bundle/collect-asset-refs';
import {ASSETS_PASSAGE_NAME, withSlidersManifests} from '../sliders-manifest';
import {insertCover, storyCoverUrl, writeStoryCover} from '../story-cover';

const PAGE =
	'<!doctype html><html><head><title>x</title><meta charset="utf-8"/>' +
	'<script type="module">"<body>.sliders-cover"</script></head>' +
	'<body><div id="page"></div></body>{{STORY_DATA}}</html>';

const METAS = [
	{hash: 'aa', id: 'a1', mime: 'image/webp', name: 'front'},
	{hash: 'bb', id: 'a2', mime: 'image/webp', name: 'dock'},
	{hash: 'cc', id: 'a3', mime: 'audio/mpeg', name: 'theme'}
];

const store = {
	character: async () => undefined,
	list: async () => METAS,
	meta: async (id: string) => METAS.find(meta => meta.id === id)
} as unknown as BackedAssetStore;
const urls = {remote: (hash: string) => `https://art.test/${hash}`};

function story(...texts: string[]): Story {
	return {
		id: 's',
		passages: texts.map((text, index) => ({
			id: `p${index}`,
			name: `P${index}`,
			tags: [],
			text
		}))
	} as unknown as Story;
}

const COVERED = 'sliders.cover: "front"\n--\n[scene]\nbg: dock\n';

describe('writeStoryCover', () => {
	it('writes, replaces and clears one line, leaving other vars alone', () => {
		const first = writeStoryCover('sliders.clickCue: false\n--\n[scene]', 'front');

		expect(first).toBe(
			'sliders.clickCue: false\nsliders.cover: "front"\n--\n[scene]'
		);
		expect(writeStoryCover(first, 'dock')).toContain('sliders.cover: "dock"');
		expect(writeStoryCover(first, undefined)).toBe(
			'sliders.clickCue: false\n--\n[scene]'
		);
		expect(writeStoryCover(writeStoryCover('Hi', 'front'), undefined)).toBe('Hi');
	});
});

it('counts as used art, and follows a rename', () => {
	expect(collectAssetRefs(story(COVERED)).assetRefs).toEqual(['dock', 'front']);
	expect(
		sceneRenames([{id: 'p', text: COVERED}], 'front', 'cover-1').p.text
	).toContain('sliders.cover: "cover-1"');
});

describe('storyCoverUrl', () => {
	it('resolves the name to a url', async () => {
		expect(await storyCoverUrl(story(COVERED), store, urls)).toBe(
			'https://art.test/aa'
		);
	});

	it('is nothing for no cover, unknown art or a sound', async () => {
		for (const text of [
			'Hi',
			'sliders.cover: nope\n--\n',
			'sliders.cover: theme\n--\n'
		]) {
			expect(await storyCoverUrl(story(text), store, urls)).toBeUndefined();
		}
	});
});

it('keeps a cover no scene draws out of the manifest', async () => {
	const published = await withSlidersManifests(story(COVERED), store, {urls});
	const manifest = JSON.parse(
		published.passages.find(p => p.name === ASSETS_PASSAGE_NAME)!.text
	);

	expect(manifest.urls.dock).toBe('https://art.test/bb');
	expect(manifest.urls.front).toBeUndefined();
	expect(published.passages[0].text).toBe(COVERED);
});

describe('insertCover', () => {
	it('puts the image first in the body and preloads it before the script', () => {
		const page = insertCover(PAGE, 'https://art.test/a?b&c');

		expect(page.indexOf('rel="preload"')).toBeLessThan(page.indexOf('<script'));
		expect(page).toContain('</head><body><div class="sliders-cover"');
		expect(page).toContain('src="https://art.test/a?b&amp;c"');
	});

	it('writes embedded art once', () => {
		const page = insertCover(PAGE, 'data:image/webp;base64,AAAA');

		expect(page.split('base64,AAAA')).toHaveLength(2);
	});

	it('changes nothing without a cover, or for a format that would never remove it', () => {
		expect(insertCover(PAGE, undefined)).toBe(PAGE);

		const other = PAGE.replace('.sliders-cover', '');

		expect(insertCover(other, 'https://art.test/a')).toBe(other);
	});
});
