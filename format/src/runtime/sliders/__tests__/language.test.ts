import type {AssetMeta} from '@sliders/scene-types';

const story: {assets: Partial<AssetMeta>[]; testing: boolean} = {
	assets: [],
	testing: false
};

jest.mock('../../state', () => ({
	get: (name: string) => (name === 'config.testing' ? story.testing : undefined)
}));
jest.mock('../../story', () => ({ifid: () => 'IFID'}));
jest.mock('../assets', () => ({manifestArt: () => ({assets: story.assets})}));

import {parseScene} from '@sliders/scene-schema';
import {
	LANGUAGE_EVENT,
	initLanguage,
	language,
	languageUnsaid,
	languages,
	matchLanguage,
	mountLanguages,
	translated
} from '../language';

const KO = {
	kind: 'lang',
	lang: {code: 'ko', lines: {a: {text: '안녕'}}, main: 'en'}
} as Partial<AssetMeta>;

function browser(...codes: string[]) {
	Object.defineProperty(navigator, 'languages', {configurable: true, value: codes});
}

function open(search = '') {
	window.history.replaceState(null, '', `/play${search}`);
	initLanguage();
}

const hello = () =>
	(translated(parseScene('beats:\n  - mira: Hello\n    id: a\n').scene).beats[0] as {
		text: string;
	}).text;

beforeEach(() => {
	story.assets = [KO];
	story.testing = false;
	window.localStorage.clear();
	document.body.innerHTML = '';
	document.documentElement.lang = '';
	browser('en-US');
});

it('matches by region or without', () => {
	expect(matchLanguage(['en', 'ko'], 'ko-KR')).toBe('ko');
	expect(matchLanguage(['pt-PT', 'pt-BR'], 'pt-br')).toBe('pt-BR');
	expect(matchLanguage(['en', 'ko'], 'de')).toBeUndefined();
	expect(matchLanguage(['en', 'ko'], null)).toBeUndefined();
});

describe('preselect', () => {
	it('takes the closest browser language, in the browser\'s order', () => {
		browser('hu', 'ko-KR', 'en');
		open();
		expect(language()).toBe('ko');
		expect(languageUnsaid()).toBe(true);
		expect(document.documentElement.lang).toBe('ko');
		expect(hello()).toBe('안녕');
	});

	it('falls back to the main one', () => {
		browser('hu');
		open();
		expect(language()).toBe('en');
		expect(hello()).toBe('Hello');
	});

	it('puts a saved pick over the browser, and the address over both', () => {
		browser('ko');
		window.localStorage.setItem('sliders-lang-IFID', 'en');
		open();
		expect(language()).toBe('en');
		expect(languageUnsaid()).toBe(false);
		open('?lang=ko');
		expect(language()).toBe('ko');
		expect(languageUnsaid()).toBe(false);
	});

	it('ignores a language the story does not have', () => {
		window.localStorage.setItem('sliders-lang-IFID', 'fr');
		open('?lang=de');
		expect(language()).toBe('en');
		expect(languageUnsaid()).toBe(true);
	});
});

it('has nothing to pick in a one-language story, nor in a test', () => {
	story.assets = [{kind: 'bg'} as Partial<AssetMeta>];
	open('?lang=ko');
	expect(languages()).toEqual([]);
	expect(languageUnsaid()).toBe(false);
	expect(mountLanguages()).toBeUndefined();
	expect(document.documentElement.lang).toBe('');

	story.assets = [KO];
	story.testing = true;
	browser('ko');
	open();
	expect(language()).toBe('en');
	expect(mountLanguages()).toBeUndefined();
});

it('shows a named flag per language and swaps in place', () => {
	open('?x=1');

	const heard = jest.fn();

	window.addEventListener(LANGUAGE_EVENT, heard);
	mountLanguages();

	const [en, ko] = Array.from(
		document.querySelectorAll<HTMLAnchorElement>('.sliders-languages a')
	);

	expect(en.getAttribute('aria-current')).toBe('true');
	expect(ko.getAttribute('aria-label')).toBe('한국어');
	expect(ko.title).toBe('한국어');
	expect(ko.querySelector('svg')).not.toBeNull();
	expect(new URL(ko.href).search).toBe('?x=1&lang=ko');

	ko.click();
	expect(heard).toHaveBeenCalledTimes(1);
	expect(language()).toBe('ko');
	expect(languageUnsaid()).toBe(false);
	expect(window.localStorage.getItem('sliders-lang-IFID')).toBe('ko');
	expect(ko.getAttribute('aria-current')).toBe('true');
	expect(en.hasAttribute('aria-current')).toBe(false);
	expect(hello()).toBe('안녕');
	expect(window.location.search).toBe('?x=1');
	window.removeEventListener(LANGUAGE_EVENT, heard);
});

it('keeps the address in step, or a reload would undo the pick', () => {
	open('?lang=ko&x=1');
	mountLanguages();
	document.querySelector<HTMLElement>('.sliders-languages a[lang="en"]')!.click();
	expect(window.location.search).toBe('?lang=en&x=1');
	open(window.location.search);
	expect(language()).toBe('en');
});

it('writes the code where it has no flag', () => {
	story.assets = [
		{kind: 'lang', lang: {code: 'hu', lines: {}}} as unknown as Partial<AssetMeta>
	];
	open();
	mountLanguages();
	expect(
		document.querySelector('.sliders-languages a[lang="hu"]')?.textContent
	).toBe('HU');
});
