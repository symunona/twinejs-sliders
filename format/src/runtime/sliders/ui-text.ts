/**
 * The player's own words, in the reader's language. English where there are no others.
 */

import {language} from './language';

const EN = {
	back: 'Back',
	continue: 'Continue',
	controls: 'Controls',
	forward: 'Forward',
	hand:
		'When you see this, you can use the → right arrow key or click anywhere to continue!',
	handTouch: 'When you see this, tap anywhere to continue!',
	hint: 'Press Tab for the controls',
	hintEsc: 'Press Esc to toggle this screen',
	hintKeys: 'Press ← → to move between slides',
	hintTouch: 'Tap ⋯ for the controls',
	home: 'Start screen',
	loading: 'Loading…',
	mute: 'Turn sound off',
	play: 'Play',
	restart: 'Restart',
	soundHint: 'Turn sounds on for the full experience',
	unmute: 'Turn sound on'
};

const WORDS: Record<string, typeof EN> = {
	en: EN,
	ko: {
		back: '뒤로',
		continue: '이어서 보기',
		controls: '버튼',
		forward: '앞으로',
		hand: '이 손이 보이면 → 오른쪽 화살표 키를 누르거나 아무 데나 클릭하세요!',
		handTouch: '이 손이 보이면 아무 데나 누르세요!',
		hint: 'Tab 키를 누르면 버튼이 나와요',
		hintEsc: 'Esc 키로 이 화면을 열고 닫아요',
		hintKeys: '← → 키로 슬라이드를 넘겨요',
	hintTouch: '⋯ 를 누르면 버튼이 나와요',
		home: '시작 화면',
		loading: '불러오는 중…',
		mute: '소리 끄기',
		play: '시작',
		restart: '처음부터',
		soundHint: '소리를 켜면 더 재미있어요',
		unmute: '소리 켜기'
	}
};

export function uiText(key: keyof typeof EN): string {
	return (WORDS[language().toLowerCase().split(/[-_]/)[0]] ?? EN)[key];
}
