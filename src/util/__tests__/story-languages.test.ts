import type {BackedAssetStore} from '@sliders/asset-store';
import type {Story} from '../../store/stories';
import {sceneRenames} from '../rename-plan';
import {collectAssetRefs} from '../sliders-bundle/collect-asset-refs';
import {ASSETS_PASSAGE_NAME, withSlidersManifests} from '../sliders-manifest';
import {writeStoryLanguages} from '../story-languages';

const LANG = {code: 'ko', lines: {a: {text: '안녕'}}, main: 'en'};
const METAS = [
	{hash: 'aa', id: 'a1', kind: 'lang', lang: LANG, mime: 'text/plain', name: 'ko'},
	{hash: 'bb', id: 'a2', kind: 'bg', mime: 'image/webp', name: 'dock'}
];
const store = {
	character: async () => undefined,
	list: async () => METAS,
	meta: async (id: string) => METAS.find(meta => meta.id === id)
} as unknown as BackedAssetStore;
const TEXT = 'sliders.languages: "ko"\n--\n[scene]\nbg: dock\n';

function story(text: string): Story {
	return {id: 's', passages: [{id: 'p', name: 'P', tags: [], text}]} as unknown as Story;
}

async function manifest(text: string) {
	const out = await withSlidersManifests(story(text), store, {
		urls: {remote: hash => `https://art.test/${hash}`}
	});

	return JSON.parse(
		out.passages.find(passage => passage.name === ASSETS_PASSAGE_NAME)!.text
	);
}

it('writes and clears the line', () => {
	const cleared = writeStoryLanguages(TEXT, []);

	expect(cleared).toBe('[scene]\nbg: dock\n');
	expect(writeStoryLanguages(cleared, ['ko'])).toBe(TEXT);
});

it('counts as used art, and follows a rename', () => {
	expect(collectAssetRefs(story(TEXT)).assetRefs).toEqual(['dock', 'ko']);
	expect(sceneRenames([{id: 'p', text: TEXT}], 'ko', 'ko-kr').p.text).toContain(
		'sliders.languages: "ko-kr"'
	);
});

it('publishes the translation once, with nothing to download', async () => {
	const {assets, urls} = await manifest(TEXT);

	expect(assets.filter((meta: {lang?: unknown}) => meta.lang)).toEqual([METAS[0]]);
	expect(Object.keys(urls).sort()).toEqual(['a2', 'dock']);
});

it('stays out of a story that does not name it', async () => {
	const {assets} = await manifest('[scene]\nbg: dock\n');

	expect(assets.some((meta: {lang?: unknown}) => meta.lang)).toBe(false);
});
