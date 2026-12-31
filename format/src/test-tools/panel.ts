/**
 * The beat list: what a test play (Ctrl+Enter) shows beside the stage.
 *
 * The passage's beats top to bottom, the one on stage lit. A click on a beat puts the stage
 * where that beat starts and plays that beat alone, with its real animation, as often as the
 * author likes. It then waits: the next click on the stage goes on as in any play.
 *
 * Below it the story's passages (`passage-map.ts`).
 */

import {sceneTimeline} from '@sliders/scene-core';
import {gridWanted, setGridOn} from '../runtime/sliders/grid-setting';
import type {TestHook, TestStage, TestStory} from '../runtime/sliders/test-hook';
import {describeBeat, musicElapsed} from './describe-beat';
import {PassageMap} from './passage-map';

const CLOSED_KEY = 'sliders.player.beats';
const RATES = [1, 0.5, 0.25];
/** Below this the stage needs the room more. */
const NARROW_PX = 800;
/** The eye needs a moment on the still picture before it moves. */
const LEAD_MS = 150;
/** A picture that will not decode must not hold the beat up. */
const ART_MS = 500;

interface Listed {
	beats: unknown;
	current: number;
	list: HTMLOListElement;
	rows: HTMLButtonElement[];
}

function el<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	className: string,
	text = ''
): HTMLElementTagNameMap[K] {
	const out = document.createElement(tag);

	out.className = className;
	out.textContent = text;
	return out;
}

function button(className: string, text: string, title: string, press: () => void) {
	const out = el('button', className, text);

	out.type = 'button';
	out.title = title;
	out.addEventListener('click', press);
	return out;
}

function pause(ms: number): Promise<void> {
	return new Promise(resolve => window.setTimeout(resolve, ms));
}

export class BeatPanel implements TestHook {
	rate = 1;
	private stages = new Map<TestStage, Listed>();
	/** The stage whose beat ran last: what Replay means. */
	private active?: TestStage;
	private jumps = 0;
	private slowed = false;
	private player?: TestStory;
	private map?: PassageMap;
	private root?: HTMLElement;
	private body!: HTMLElement;
	private count!: HTMLElement;
	private replayButton!: HTMLButtonElement;

	// The hook ----------------------------------------------------------------

	story(story: TestStory): void {
		this.player = story;
	}

	stage(stage: TestStage): void {
		this.mount();
		this.active = stage;
		this.list(stage);
		this.arrange();
	}

	beat(stage: TestStage, index: number): void {
		const listed = this.stages.get(stage);

		if (!listed) {
			return;
		}

		this.active = stage;

		// Another language gives the scene new beats.
		if (listed.beats !== stage.testInfo().beats) {
			this.list(stage);
			this.arrange();
		}

		this.mark(stage, index);
	}

	gone(stage: TestStage): void {
		this.stages.delete(stage);

		if (this.active === stage) {
			this.active = undefined;
		}

		if (this.root) {
			this.arrange();
		}
	}

	// Playing -----------------------------------------------------------------

	async jump(stage: TestStage, index: number): Promise<void> {
		const jump = ++this.jumps;
		const {autoAdvanceSec, beats, ease, states} = stage.testInfo();
		const {beats: timeline} = sceneTimeline(states, beats, {
			autoAdvanceSec,
			readerSec: 0,
			sceneEase: ease
		});

		this.active = stage;
		this.mark(stage, index);

		const elapsed = musicElapsed(states, timeline, index);

		// It plays on through the pause below, and is to be in step when the beat starts.
		for (const key of Object.keys(elapsed)) {
			elapsed[key] -= LEAD_MS / 1000;
		}

		if (!(await stage.rewind(index, elapsed))) {
			return;
		}

		await Promise.race([
			pause(ART_MS),
			Promise.all(
				[...stage.querySelectorAll('img')].map(img =>
					img.decode?.().catch(() => undefined)
				)
			)
		]);
		await pause(LEAD_MS);

		// Another jump, or a click on the stage that has played this beat already.
		if (jump === this.jumps && stage.isConnected && stage.testInfo().next === index) {
			this.setSpeed(stage);
			stage.playOne();
		}
	}

	private replay = () => {
		const stage = this.active;
		const current = stage && this.stages.get(stage)?.current;

		if (stage && current !== undefined && current >= 0) {
			void this.jump(stage, current);
		}
	};

	/**
	 * The renderer stretches the beat's own moves (`DomRenderer.setRate`): every transition
	 * and scripted animation on the stage. Its CSS loops, and all that bubbles do, are slowed
	 * here.
	 */
	private setSpeed(stage: Element): void {
		if (this.rate !== 1) {
			this.slowed = true;
		}

		if (!this.slowed) {
			return;
		}

		for (const animation of stage.getAnimations?.({subtree: true}) ?? []) {
			const target = (animation.effect as KeyframeEffect | null)?.target;

			if (
				animation instanceof CSSAnimation ||
				!target?.closest('.sliders-stage-box')
			) {
				animation.playbackRate = this.rate;
			}
		}
	}

	private handleMoving = (event: Event) => {
		const stage =
			event.target instanceof Element && event.target.closest('sliders-stage');

		if (stage) {
			this.setSpeed(stage);
		}
	};

	// Drawing -----------------------------------------------------------------

	private mount(): void {
		if (this.root) {
			return;
		}

		const root = el('aside', 'sliders-beats');
		const head = el('header', 'sliders-beats__head');
		const rates = el('div', 'sliders-beats__rates');
		const toggle = button('sliders-beats__toggle', '', '', () =>
			this.setOpen(root.hasAttribute('data-closed'), true)
		);
		const grid = button(
			'sliders-beats__grid',
			'▦ Grid',
			'Show the measuring grid over the stage',
			() => {
				setGridOn(grid.getAttribute('aria-pressed') !== 'true');
				grid.setAttribute('aria-pressed', String(gridWanted()));
			}
		);

		root.setAttribute('aria-label', 'Beats');
		this.root = root;
		this.body = el('div', 'sliders-beats__body');
		this.count = el('span', 'sliders-beats__count');
		this.replayButton = button(
			'sliders-beats__replay',
			'↻ Replay beat',
			'Play this beat again (R)',
			this.replay
		);
		grid.setAttribute('aria-pressed', String(gridWanted()));
		rates.setAttribute('role', 'group');
		rates.setAttribute('aria-label', 'Speed');

		for (const rate of RATES) {
			const one = button(
				'sliders-beats__rate',
				`${rate}×`,
				rate === 1 ? 'Normal speed' : `Beats play at ${rate}× speed`,
				() => {
					this.rate = rate;

					for (const other of rates.children) {
						other.setAttribute('aria-pressed', String(other === one));
					}

					for (const stage of this.stages.keys()) {
						this.setSpeed(stage);
					}
				}
			);

			one.setAttribute('aria-pressed', String(rate === this.rate));
			rates.append(one);
		}

		head.append(this.replayButton, rates, grid, this.count);
		root.append(toggle, head, this.body);
		// The reader's keys (`keyboard.ts`) also listen on the document: Enter on a beat here
		// must press the beat and not turn the page.
		root.addEventListener('keydown', event => {
			if (event.key === 'Enter') {
				event.stopPropagation();
			}
		});
		document.addEventListener('keydown', event => {
			const typing = (event.target as Element | null)?.closest?.(
				'input, textarea, select, [contenteditable]'
			);

			if (
				event.key === 'r' &&
				!event.altKey &&
				!event.ctrlKey &&
				!event.metaKey &&
				!typing &&
				// The start screen is up: the story behind it stands still.
				!document.documentElement.classList.contains('sliders-home')
			) {
				this.replay();
			}
		});
		document.addEventListener('animationstart', this.handleMoving);
		document.addEventListener('transitionrun', this.handleMoving);
		document.body.append(root);
		this.setOpen(this.wantsOpen());

		const data = document.querySelector('tw-storydata');

		if (this.player && data) {
			this.map = new PassageMap(this.player, data);
			root.append(this.map.root);
			this.map.light();
		}
	}

	private wantsOpen(): boolean {
		try {
			const stored = window.localStorage.getItem(CLOSED_KEY);

			if (stored) {
				return stored === 'open';
			}
		} catch {
			// Storage blocked: the default.
		}

		return window.innerWidth >= NARROW_PX;
	}

	private setOpen(open: boolean, remember = false): void {
		const toggle = this.root!.querySelector('.sliders-beats__toggle')!;

		this.root!.toggleAttribute('data-closed', !open);
		document.body.classList.toggle('sliders-beats-open', open);
		toggle.textContent = open ? '→' : '←';
		toggle.setAttribute('aria-expanded', String(open));
		toggle.setAttribute('aria-label', open ? 'Hide beats' : 'Show beats');

		if (remember) {
			try {
				window.localStorage.setItem(CLOSED_KEY, open ? 'open' : 'closed');
			} catch {
				// Storage blocked: it still opens.
			}
		}
	}

	/** Build one scene's rows. */
	private list(stage: TestStage): void {
		const {autoAdvanceSec, beats, ease, next, states} = stage.testInfo();
		const {beats: timeline} = sceneTimeline(states, beats, {
			autoAdvanceSec,
			sceneEase: ease
		});
		const list = el('ol', 'sliders-beats__list');
		const rows = timeline.map(({beat, timing}, index) => {
			const {does, says, time} = describeBeat(
				beat,
				states[index],
				states[index + 1],
				timing
			);
			const row = button('sliders-beats__beat', '', 'Play this beat', () =>
				void this.jump(stage, index)
			);
			const what = el('span', 'sliders-beats__what');

			for (const {text, who} of says) {
				const line = el('span', 'sliders-beats__says', text);

				line.title = text;

				if (who) {
					line.prepend(el('b', '', `${who}: `));
				}

				what.append(line);
			}

			for (const change of does.length + says.length > 0 ? does : [beat.kind]) {
				what.append(el('span', 'sliders-beats__does', change));
			}

			row.append(
				el('span', 'sliders-beats__number', String(index + 1)),
				what,
				el('span', 'sliders-beats__time', time)
			);
			return row;
		});

		list.append(
			...rows.map(row => {
				const item = document.createElement('li');

				item.append(row);
				return item;
			})
		);
		this.stages.set(stage, {beats, current: -1, list, rows});
		this.mark(stage, next - 1);
	}

	/** Every scene on the page, top to bottom. Nearly always one. */
	private arrange(): void {
		const lists = [...this.stages.values()].map(listed => listed.list);
		const empty = ![...this.stages.values()].some(({rows}) => rows.length > 0);

		this.body.replaceChildren(
			...lists,
			...(empty ? [el('p', 'sliders-beats__empty', 'No beats in this passage.')] : [])
		);
		this.replayButton.disabled = empty;
		this.showCount();
	}

	private mark(stage: TestStage, index: number): void {
		const listed = this.stages.get(stage);

		if (!listed) {
			return;
		}

		listed.rows[listed.current]?.removeAttribute('aria-current');
		listed.current = index;
		this.showCount();

		const row = listed.rows[index];

		if (row) {
			row.setAttribute('aria-current', 'step');

			// By hand: `scrollIntoView` would scroll the page behind as well.
			const {bottom, top} = this.body.getBoundingClientRect();
			const at = row.getBoundingClientRect();
			const room = Math.min(at.height * 2, (bottom - top) / 4);

			if (at.top - room < top) {
				this.body.scrollTop += at.top - room - top;
			} else if (at.bottom + room > bottom) {
				this.body.scrollTop += at.bottom + room - bottom;
			}
		}
	}

	private showCount(): void {
		const listed = this.active && this.stages.get(this.active);

		this.count.textContent = listed
			? `${listed.current + 1} / ${listed.rows.length}`
			: '';
	}
}
