/**
 * The player's own words, in the reader's language. English where there are no others.
 */

import {language} from './language';

const EN = {
	back: 'Back',
	continue: 'Continue',
	controls: 'Controls',
	forward: 'Forward',
	hint: 'Press Tab for the controls',
	hintTouch: 'Tap ⋯ for the controls',
	home: 'Start screen',
	loading: 'Loading…',
	play: 'Play',
	restart: 'Restart'
};

const WORDS: Record<string, typeof EN> = {
	en: EN,
	ko: {
		back: '뒤로',
		continue: '이어서 보기',
		controls: '버튼',
		forward: '앞으로',
		hint: 'Tab 키를 누르면 버튼이 나와요',
		hintTouch: '⋯ 를 누르면 버튼이 나와요',
		home: '시작 화면',
		loading: '불러오는 중…',
		play: '시작',
		restart: '처음부터'
	}
};

export function uiText(key: keyof typeof EN): string {
	return (WORDS[language().toLowerCase().split(/[-_]/)[0]] ?? EN)[key];
}
