/**
 * `<sliders-stage>` — one scene, playing.
 *
 * The element owns nothing about scene semantics: `@sliders/scene-core` turns a scene into
 * a list of stages, `@sliders/render-dom` draws one, and this only decides when to move
 * from one to the next. Every beat that says something waits for a click (or the auto
 * advance timer); everything else falls through in the same tick, so a run of stage-only
 * beats is a single transition rather than a stutter.
 */

import {
	applyScene,
	beatTiming,
	beatTransitions,
	diffStages,
	linePage,
	resolveStage,
	runBeats,
	timeTransitions,
	wordsBeat
} from '@sliders/scene-core';
import type {BeatTiming} from '@sliders/scene-core';
import {
	DialogueLayer,
	DomRenderer,
	LinkListLayer,
	mergeBubbleStyle
} from '@sliders/render-dom';
import type {LinkListEntry} from '@sliders/render-dom';
import {beatLines} from '@sliders/scene-types';
import type {Beat, Scene, SceneError, Stage} from '@sliders/scene-types';
import {go} from '../actions';
import {createLoggers} from '../logger';
import {set} from '../state';
import {passageNamed} from '../story';
import {CustomElement} from '../util/custom-element';
import {manifestResolver} from './assets';
import {
	SCENE_START,
	currentStop,
	lastStop,
	previousStop,
	stopIndices
} from './beat-steps';
import {enterCinema, leaveCinema} from './cinema';
import {
	STAGE_VAR,
	autoAdvanceMs,
	handCueOn,
	fullScreenScenes,
	muted,
	storyBubbleDefaults
} from './config';
import {gridOn} from './grid';
import {GRID_EVENT} from './grid-setting';
import {currentPassage, resumeAtEnd} from './history';
import {openExternal} from './external-link';
import {LANGUAGE_EVENT, translated} from './language';
import {holdLinkList, holdLinkListAgain, releaseLinkList} from './link-list';
import {claimDeck, releaseDeck} from './player-deck';
import {SOUND_EVENT} from './sound-switch';
import {autoplayAllowed, navigateWhenReady, whenRevealed} from './preload';
import {stageFrom} from './scene-graph';
import {atHome} from './story-gate';
import {takeStartBeat} from './start-beat';
import {testHook, type StageTestInfo} from './test-hook';
import {setLinkTransition} from './transitions';
import {soleWayOut, undrawnLinks, type WayOut} from './sole-way-out';

const {warn} = createLoggers('scene');

/**
 * `navigator.userActivation`, which the DOM lib of the TypeScript this repo pins does not
 * know about yet.
 *
 * Stated here rather than left to the lib because the root `tsconfig.json` does not cover
 * `format/src/runtime` at all: the gap is invisible to the build and to the bundler, and
 * surfaces only under ts-jest — where it failed the compile of every test that so much as
 * imports this file. See `listenForGesture`.
 */
interface ActivationNavigator extends Navigator {
	userActivation?: {hasBeenActive: boolean};
}

/** What the `[scene]` modifier packs into the element's `scene` attribute. */
export interface StagePayload {
	scene: Scene;
	/** Link name -> passage name, with `if:` already evaluated. */
	links?: Record<string, string>;
	/**
	 * The same names, in the order the list is to be drawn in.
	 *
	 * In a menu the order is the content, and `links` cannot carry it: an integer-like key
	 * sits at the FRONT of an object whatever position it was written in. The map is for
	 * lookup by name and nothing else; this is the order.
	 *
	 * It is the order the PARSER produced, which is the YAML's for every ordinary link
	 * name. `Scene.links` is a map as well, so a scene that names its links `1`, `2`, `3`
	 * has already lost the author's order before the modifier sees it — not something this
	 * end can recover, only something it can stop compounding.
	 */
	linkOrder?: string[];
	/**
	 * Draw the list inside the stage box rather than expecting Chapbook markup under it.
	 *
	 * Set by the modifier, which is the one place that can read story state and so the one
	 * place that can answer `show:` (`showSceneLinks`). True means the scene wrote a
	 * `linkList:` block AND the list is to be shown; either half missing and the element
	 * draws nothing, because the markup path has it covered or nobody wanted it.
	 */
	drawLinks?: boolean;
}

export function encodePayload(payload: StagePayload): string {
	return encodeURIComponent(JSON.stringify(payload));
}

function decodePayload(raw: string): StagePayload | undefined {
	try {
		return JSON.parse(decodeURIComponent(raw));
	} catch (error) {
		warn(`Couldn't read a scene from the page: ${(error as Error).message}`);
		return undefined;
	}
}

/**
 * The entries the stage draws, in the scene's own order.
 *
 * `links` is the modifier's map, already filtered by `if:`, so a gated link that failed its
 * condition is absent here and never reaches the menu — the same pruning the bubbles and
 * the clickable entities get, and the reason a name in `linkOrder` may have no target.
 *
 * `icon:` and `transition:` are merged from the block's defaults HERE rather than at parse
 * time, because the parser leaves them apart on purpose: a scene that inherits its links
 * through `from:` would otherwise inherit the other scene's list style baked into them.
 */
export function linkEntries(
	payload: StagePayload,
	links: Record<string, string>
): LinkListEntry[] {
	const style = payload.scene.linkList;
	const order = payload.linkOrder ?? Object.keys(links);

	return order
		.filter(name => links[name])
		.map(name => {
			const link = payload.scene.links?.[name];

			return {
				name,
				to: links[name],
				icon: link?.icon ?? style?.icon,
				transition: link?.transition ?? style?.transition
			};
		});
}

/** Publishes the stage so a story can read `{sliders.stage}` — debugging, mostly. */
function publishStage(stage: Stage): void {
	set(STAGE_VAR, JSON.stringify(stage));
}

export class SlidersStage extends CustomElement {
	private renderer?: DomRenderer;
	private dialogue?: DialogueLayer;
	private states: Stage[] = [];
	private scene?: Scene;
	/** The scene as written, before the reader's language. */
	private source?: Scene;
	private links: Record<string, string> = {};
	private beatIndex = 0;
	/** The Chapbook fork under the stage — only a scene WITHOUT `linkList:` has one. */
	private linkList?: HTMLElement;
	/** The list drawn inside the stage box — only a scene WITH `linkList:` has one. */
	private linkListLayer?: LinkListLayer;
	private linkListEntries: LinkListEntry[] = [];
	private timer?: number;
	/** What `timer` was set to, while it runs. */
	private timerMs?: number;
	/** Runs while the last move does: the hand comes up after it. */
	private cueTimer?: number;
	/** Behind the start screen (`goHome` in `preload.ts`). */
	private suspended = false;
	/** `performance.now()` the beat on screen stops moving at. A click before it snaps. */
	private movingUntil = 0;
	/** Bumped by `rewind()`: a beat still being drawn then belongs to a run that is over. */
	private run = 0;
	private cinema = false;
	/** The opening picture has been handed to the renderer. */
	private drawn = false;
	private markReady!: () => void;

	/**
	 * Settles once the opening picture is drawn — first `renderer.apply` done — or the
	 * stage gave up trying. The page transition awaits it (capped), so the view
	 * transition's "new" snapshot is the scene and not an empty box.
	 */
	readonly ready: Promise<void> = new Promise(resolve => {
		this.markReady = resolve;
	});

	private handleClick = (event: MouseEvent) => {
		// A link is a navigation, not an advance — in a bubble (an <a>) or on the stage (an
		// entity carrying `link:`). Tapping anywhere ELSE still advances, which is what lets
		// a clickable door coexist with tap-to-read.
		if (
			(event.target as HTMLElement | null)?.closest(
				'a, [data-sliders-link], video[data-controls]'
			)
		) {
			return;
		}

		if (!this.goOn()) {
			void this.play();
		}
	};

	/**
	 * Beats done, and the scene leaves exactly one way out: take it, the way a slide deck
	 * goes on. Two or more ways out is a choice, and the stage cannot guess which.
	 *
	 * A click anywhere on the stage and Right / Enter (`keyboard.ts`) both land here. While
	 * the last beat still moves, the step finishes the move instead of turning the page.
	 */
	goOn(): boolean {
		const out = this.canAdvance() ? undefined : this.soleWayOut();

		if (!out) {
			return false;
		}

		if (this.movingUntil > performance.now()) {
			void this.play();
		} else {
			this.followLink(out.name, out.to);
		}

		return true;
	}

	/** Would `goOn()` go? */
	canGoOn(): boolean {
		return !this.canAdvance() && this.soleWayOut() !== undefined;
	}

	/** See `sole-way-out.ts`. Read at click time: `if:` filtering is already done. */
	private soleWayOut(): WayOut | undefined {
		return soleWayOut(
			this.links,
			this.states[this.states.length - 1],
			to => passageNamed(to)?.name ?? to,
			undrawnLinks(this.links, this.scene, this.states)
		);
	}

	/**
	 * Follow a link, from a bubble or from a clickable entity.
	 *
	 * One closure for both, handed to the dialogue layer and to the renderer, so the two
	 * cannot resolve the same name differently. `target` is the passage the author wrote
	 * inline; a bare name is looked up in the scene's link map, which the modifier has
	 * already filtered by `if:` — so a gated link that failed its condition is simply not
	 * there and the click does nothing but say so.
	 */
	/**
	 * A reader's click on a scene `links:` entry, an entity `link:` or a bubble link.
	 *
	 * A link that goes nowhere is a dead click and a warning, never an error screen.
	 * `go()` THROWS on an unknown passage, the throw reaches `window.onerror`, and
	 * `<error-handler>` then paints "An unexpected error has occurred" over the story —
	 * so one typo in one link used to end the reader's session, with everything they had
	 * already read replaced by a box. The passage is checked HERE rather than catching
	 * around `go()`, so only this one miss is survivable: `go()`'s other throw (a `trail`
	 * that is not an array) is a broken engine and still deserves the screen.
	 */
	private followLink = (name: string, target?: string) => {
		const to = target ?? this.links[name];

		if (!to) {
			warn(`The link "${name}" has no \`to:\` in this scene's links.`);
			return;
		}

		if (openExternal(to)) {
			return;
		}

		if (!passageNamed(to)) {
			warn(`The link "${name}" points at "${to}", which is not a passage.`);
			return;
		}

		// Not before its art is down: the click waits on a spinner (`preload.ts`).
		navigateWhenReady(to, () => {
			setLinkTransition(this.linkTransition(name));
			go(to);
		});
	};

	/** A link's own `transition:`, else this scene's `linkList:` default. */
	private linkTransition(name: string): string | undefined {
		return (
			this.scene?.links?.[name]?.transition ?? this.scene?.linkList?.transition
		);
	}

	/**
	 * The markup list under the stage is Chapbook `<passage-link>`s, which never pass
	 * through `followLink`. They announce themselves with `passage-navigate` just before
	 * `go()`, so the transition is picked up here, by link name and target.
	 */
	/** The Grid switch of a test play (`grid.ts`). */
	private handleGrid = () => {
		this.renderer?.setGuides(gridOn());
	};

	private handleNavigate = (event: Event) => {
		const link = event.target as HTMLElement | null;
		const to = link?.getAttribute('to');
		const text = link?.textContent?.trim() ?? '';

		if (!to) {
			return;
		}

		// By name first; Markdown may have reworded it, so then by a target only one has.
		const byTarget = Object.keys(this.links).filter(
			name => this.links[name] === to
		);
		const name =
			this.links[text] === to
				? text
				: byTarget.length === 1
				? byTarget[0]
				: undefined;

		if (name !== undefined) {
			setLinkTransition(this.linkTransition(name));
		}
	};

	/**
	 * The gesture the autoplay policy is waiting for.
	 *
	 * A stage mounts muted and unmutes here rather than trying to play and being refused,
	 * because `setMuted(false)` is what actually starts the bed — so the first sound a
	 * reader hears begins on their first tap instead of never. On the document, not on the
	 * stage: a reader who pressed a key or clicked the page chrome has given the browser
	 * the same permission, and the story's first passage is often not a scene at all.
	 */
	private handleGesture = () => {
		this.unlockSound();
	};

	async connectedCallback() {
		try {
			await this.connect();
		} finally {
			// Every way out, including a stage that failed to mount, so nothing waits on it.
			this.markReady();
		}
	}

	/** The scene and its states, in the reader's language. Returns what it starts from. */
	private prepare(source: Scene): Stage {
		const base = stageFrom(source.from);

		this.source = source;
		this.scene = translated(source);

		// NOT `[entry, ...runBeats(...)]`: runBeats ALREADY returns the entry state as its
		// first element, so prepending it again made `states[i]` the stage before beat i-1
		// and every beat's staging landed one beat late — the last beat's never landed at
		// all. Loudest with a pose step list, where "one beat late" means the sprite keeps
		// walking through the line that told it to stop.
		this.states = runBeats(
			applyScene(base, this.scene),
			this.scene.beats ?? []
		);
		return base;
	}

	/**
	 * A flag, on the start screen or in the middle of the scene (`language.ts`): the picture
	 * and the words on it again, in the other language. The beat stays, its timer too.
	 */
	private handleLanguage = () => {
		if (!this.source) {
			return;
		}

		this.prepare(this.source);

		if (!this.drawn) {
			return;
		}

		void this.renderer?.apply(resolveStage(this.states[this.beatIndex]), []);

		const words = this.wordsUp(this.beatIndex);

		if (words) {
			void this.showLine(words, true);
		}
	};

	private async connect() {
		const payload = decodePayload(this.getAttribute('scene') ?? '');

		if (!payload) {
			return;
		}

		if (fullScreenScenes()) {
			this.cinema = true;
			this.style.position = 'absolute';
			enterCinema();
		}

		window.addEventListener(LANGUAGE_EVENT, this.handleLanguage);
		window.addEventListener(SOUND_EVENT, this.handleGesture);
		this.links = payload.links ?? {};

		// Before the first `await`: the outgoing stage may already have released the deck,
		// and its grace timer must find this claim or the music fades out under a scene
		// that wants it. `newScene` forgets the last passage's takes, so a scene-top
		// `restart: true` restarts here while a plain same-id track plays straight through.
		const deck = claimDeck(this);

		deck.newScene();

		// The list under the stage waits for the beats to finish. A scene with NO beats is
		// never held: there is nothing to spoil and nothing to wait for, so it keeps drawing
		// the list the moment the passage renders. Done before the first `await`, and
		// custom element reactions run after the whole passage has been inserted, so the
		// list is never painted in its shown state first.
		if ((payload.scene.beats?.length ?? 0) > 0) {
			this.linkList = holdLinkList(this);
		}

		const base = this.prepare(payload.scene);

		this.beatIndex = 0;
		this.renderer = new DomRenderer({
			// The player's deck, shared by every passage (`player-deck.ts`), so music carries
			// across a page turn instead of dying with this renderer.
			deck,
			guides: gridOn(),
			onLink: this.followLink
		});
		await this.renderer.mount(this, manifestResolver);

		// The reader went to the start screen while this page was being turned to.
		if (atHome()) {
			this.suspend();
		}

		this.dialogue = new DialogueLayer({onLink: this.followLink});
		this.dialogue.mount(this, this.renderer);

		if (payload.drawLinks) {
			// The SAME `followLink` the bubbles and the clickable entities get, so a name
			// cannot resolve one way in a bubble and another in the menu.
			this.linkListLayer = new LinkListLayer({onLink: this.followLink});
			this.linkListLayer.mount(this, this.renderer);
			this.linkListEntries = linkEntries(payload, this.links);

			// Revealed on the same beat as the markup list (`link-list.ts`): a scene with
			// beats keeps its choices back until they are done, or the menu answers the
			// question before the line that poses it has been read. A scene with no beats
			// has nothing to spoil, so it draws at once.
			if ((payload.scene.beats?.length ?? 0) === 0) {
				this.revealLinkList();
			}
		}

		// The scene enters FROM the stage it inherited, so a character already on stage in
		// the previous scene slides instead of popping.
		const entry = this.states[0];
		const from = resolveStage(base);
		const to = resolveStage(entry);

		// Under a page transition (`transitions.ts`) the view transition IS the entrance. A
		// diff here plays inside its live "new" picture: the backdrop fades up from black for
		// the whole push/zoom, a half-drawn scene. Draw the opening picture outright instead.
		const underPageTransition = document.documentElement.hasAttribute(
			'data-sliders-transition'
		);

		this.drawn = true;
		await this.renderer.apply(
			to,
			underPageTransition ? [] : diffStages(from, to)
		);
		this.markReady();
		publishStage(entry);
		testHook()?.stage(this);
		this.addEventListener('click', this.handleClick);
		window.addEventListener('passage-navigate', this.handleNavigate);
		window.addEventListener(GRID_EVENT, this.handleGrid);
		this.listenForGesture();

		// Alt+T in the editor: open on the beat the author was staging. Asked before the
		// back-step below because a story that has just been launched has no trail to walk
		// back along, so the two can never both answer.
		const start = takeStartBeat();

		if (start !== undefined) {
			const stop = currentStop(this.stops(), start);

			// SCENE_START means the request lands before the scene's first line, which is
			// exactly what a normal play shows — so play, rather than snap to a picture the
			// reader would never otherwise stand on.
			if (stop !== SCENE_START) {
				void this.showStop(stop);
				return;
			}
		}

		// A reader who walked BACK into this passage arrives at the end of the scene, where
		// they left it, instead of watching it play out a second time.
		if (resumeAtEnd(currentPassage())) {
			void this.showStop(lastStop(this.stops()), true);
			return;
		}

		// Behind the preload bar or the boot screen nothing plays: a timed beat would run
		// out unseen. The browser may allow sound without a gesture (kiosk, allow-listed
		// site); then nothing will ever unmute it but this.
		await whenRevealed();

		if (!this.isConnected) {
			return;
		}

		if (autoplayAllowed()) {
			this.unlockSound();
		}

		// The author clicked a beat before the first one had started.
		if (this.run === 0) {
			void this.play();
		}
	}

	/**
	 * Unmute now if the reader has already interacted with the page, and otherwise as soon
	 * as they do.
	 *
	 * `userActivation.hasBeenActive` is the difference between a story whose second scene
	 * has music and one whose every scene needs its own tap first: activation is sticky for
	 * the document, so a reader who clicked to get here has already paid for it.
	 */
	private listenForGesture() {
		if ((navigator as ActivationNavigator).userActivation?.hasBeenActive) {
			this.unlockSound();
			return;
		}

		document.addEventListener('pointerdown', this.handleGesture, {once: true});
		document.addEventListener('keydown', this.handleGesture, {once: true});
	}

	private unlockSound() {
		if (this.suspended) {
			return;
		}

		// Re-read the config rather than cache it: a vars section in this very passage may
		// have just silenced the chapter.
		this.renderer?.setMuted?.(muted());
	}

	disconnectedCallback() {
		this.run++;
		testHook()?.gone(this);

		if (this.cinema) {
			this.cinema = false;
			leaveCinema();
		}

		// A stage that leaves must never leave an invisible link list behind it.
		releaseLinkList(this.linkList);
		this.linkList = undefined;
		this.removeEventListener('click', this.handleClick);
		window.removeEventListener('passage-navigate', this.handleNavigate);
		window.removeEventListener(GRID_EVENT, this.handleGrid);
		window.removeEventListener(LANGUAGE_EVENT, this.handleLanguage);
		window.removeEventListener(SOUND_EVENT, this.handleGesture);
		// `once` removes it on the way in, never on the way out — a stage that left before
		// the reader touched anything would otherwise unmute the NEXT stage's renderer
		// through a closure over a destroyed one.
		document.removeEventListener('pointerdown', this.handleGesture);
		document.removeEventListener('keydown', this.handleGesture);
		this.disarm();
		window.clearTimeout(this.cueTimer);
		this.dialogue?.destroy();
		this.linkListLayer?.destroy();
		this.renderer?.destroy();
		// The renderer let go of the deck without stopping it. Whether the music goes too is
		// decided by the NEXT passage: a stage claims it back within the grace, prose does not.
		releaseDeck(this);
		this.dialogue = undefined;
		this.linkListLayer = undefined;
		this.renderer = undefined;
	}

	/** Hand the entries to the layer. Safe to call twice; a scene without one does nothing. */
	private revealLinkList() {
		this.linkListLayer?.set(this.linkListEntries, this.scene?.linkList);
	}

	/**
	 * Take them away again — the reader stepped BACK into the beats.
	 *
	 * An empty list is how the layer clears itself, and the style still goes with it so a
	 * later reveal draws the same menu rather than a differently shaped one.
	 */
	private hideLinkList() {
		this.linkListLayer?.set([], this.scene?.linkList);
	}

	/**
	 * Run beats until one of them needs to be read, or the scene is over.
	 *
	 * `one`: a single beat, and then wait for a click whatever it says (`playOne`).
	 */
	async play(one = false) {
		const run = this.run;
		const rate = testHook()?.rate ?? 1;
		const beats: Beat[] = this.scene?.beats ?? [];

		// A click while the beat on screen is still moving finishes the move first (spec 02,
		// "Timing"). On a line that is all it does — the reader asked to see the picture,
		// not to skip the words — so the line's own timer, if any, keeps running.
		if (this.movingUntil > performance.now()) {
			this.movingUntil = 0;
			this.renderer?.finishTransitions?.();

			const shown = beats[this.beatIndex - 1];

			if (shown && beatLines(shown).length > 0) {
				this.syncCue();
				return;
			}
		}

		this.disarm();
		this.hideCue();

		while (this.beatIndex < beats.length) {
			const index = this.beatIndex;
			const beat = this.scene!.beats![index];
			const before = this.states[this.beatIndex];
			const after = this.states[this.beatIndex + 1] ?? before;
			const transitions =
				after !== before
					? beatTransitions(before, after, beat, this.scene?.ease)
					: [];
			const timing = beatTiming(beat, transitions, after, {
				autoAdvanceSec: this.autoAdvanceDelay() / 1000,
				last: this.beatIndex === beats.length - 1
			});

			testHook()?.beat(this, this.beatIndex);
			this.beatIndex++;

			if (after !== before) {
				this.renderer?.setRate(rate);
				await this.renderer?.apply(resolveStage(after), transitions);

				if (run !== this.run) {
					return;
				}

				publishStage(after);
			}

			this.movingUntil = performance.now() + (timing.animSec * 1000) / rate;

			// Before the switch, not inside it: a sound rides on a line, on a stage move or
			// on a beat of its own, and all three arrive here.
			if (beat.sfx) {
				this.renderer?.cue?.(beat.sfx);
			}

			if (timing.lines.length > 0) {
				// Read again: the language may have changed while the stage was drawn.
				await this.showLine(this.scene!.beats![index]);

				if (run !== this.run) {
					return;
				}
			}

			if (one) {
				this.waitForClick();
				return;
			}

			if (timing.lines.length > 0 || timing.advance === 'reader') {
				this.waitForReader(timing, rate);
				return;
			}

			// Nothing to read: on when the beat's own animation has run — a walk ends when
			// the walker arrives — or when its `dur:` / `- wait:` says. A beat that moves
			// nothing (a mark, a sound, `dur: 0`) is 0 and falls through in the same tick.
			const hold = timing.holdSec ?? 0;

			if (hold > 0) {
				this.setAttribute('data-waiting', 'timer');
				this.arm((hold * 1000) / rate);
				return;
			}
		}

		this.removeAttribute('data-waiting');
		// The beats are done, so the choices have stopped being a spoiler. That is one click
		// later than the final line appearing: the last beat always waits for the reader
		// (see `waitForReader`), and the click that used to do nothing but clear the beat
		// marker now brings the list up.
		releaseLinkList(this.linkList);
		this.revealLinkList();
		this.syncCue();
	}

	/**
	 * Put a beat's words on screen: the narration box and every speaker's bubble at once.
	 *
	 * Shared by playing forward and by stepping back, so a line the reader returns to looks
	 * exactly like the line they read the first time — the merge order alone is four layers
	 * deep, and two copies of it would drift. `snap`: a jump, so no `leave:` plays.
	 */
	private async showLine(beat: Beat, snap = false): Promise<void> {
		const run = this.run;
		const scene = this.scene;
		const lines = beatLines(beat);
		const index = this.scene?.beats?.indexOf(beat) ?? -1;
		const box = lines.find(line => line.who === undefined);
		const bubbles = await Promise.all(
			lines
				.filter(line => line.who !== undefined)
				.map(async line => ({
					// Four layers, widest first: the story's `sliders.bubble.*` variables, the
					// scene's own `bubble:`, the speaking character's, then this beat's
					// `as:`/`bubble:`. Merged key by key the whole way, so each one only
					// states what it cares about.
					style: mergeBubbleStyle(
						mergeBubbleStyle(
							this.sceneBubbleDefaults(),
							await this.bubbleDefaults(line.who!)
						),
						line.style
					),
					name: await this.speakerName(line.who!),
					page: linePage(this.scene?.beats ?? [], index, line.who!),
					text: line.text,
					who: line.who!
				}))
		);

		// Another language meanwhile: `handleLanguage` shows the line, in that one.
		if (run !== this.run || scene !== this.scene) {
			return;
		}

		this.dialogue?.setBubbles(bubbles, {snap});
		this.dialogue?.setBox(
			box ? box.text : null,
			box ? mergeBubbleStyle(this.sceneBubbleDefaults(), box.style) : undefined
		);
	}

	/**
	 * The beat whose words are on screen just before beat `index`. A silent beat leaves the
	 * last ones up, so they are looked for all the way back.
	 */
	private wordsUp(index: number): Beat | undefined {
		return (this.scene?.beats ?? [])
			.slice(0, index)
			.reverse()
			.find(beat => beatLines(beat).length > 0);
	}

	/** The beats this scene stops on. See `beat-steps.ts` for what counts as a stop. */
	private stops(): number[] {
		return stopIndices(this.scene?.beats ?? []);
	}

	/**
	 * Draw the scene as it stood at stop `index`, or at its opening stage for `-1`.
	 *
	 * Backwards is a SNAP, not a rewind: the transitions are re-timed to zero, so a
	 * five-second pan does not cost five seconds to step out of. Sound is not re-cued
	 * either — a door that slammed once slammed once, and replaying it on the way back
	 * would make walking through a scene sound like a scene being walked through twice.
	 *
	 * `end` draws the scene's FINAL stage instead of the stage at that stop, for a reader
	 * arriving from a back-step: the last line may be followed by beats that move the
	 * camera, and they belong to the picture the reader left.
	 */
	private async showStop(index: number, end = false): Promise<void> {
		this.disarm();

		const beats = this.scene?.beats ?? [];
		const from = resolveStage(
			this.states[this.beatIndex] ?? this.states[this.states.length - 1]
		);
		const target = end
			? this.states[this.states.length - 1]
			: this.states[index + 1] ?? this.states[0];

		this.beatIndex = end ? beats.length : index + 1;

		testHook()?.beat(this, this.beatIndex - 1);

		const to = resolveStage(target);

		// A `spin:` is no part of either stage, so the snap below would not stop one.
		this.renderer?.finishTransitions?.();
		await this.renderer?.apply(to, timeTransitions(diffStages(from, to), 0));
		publishStage(target);

		if (index >= 0) {
			const words = wordsBeat(beats, index);

			if (words) {
				await this.showLine(words, true);
			} else {
				this.dialogue?.clear();
			}
		} else {
			this.dialogue?.clear();
			this.dialogue?.setBox(null);
		}

		// No auto advance is re-armed here. The reader has taken the wheel; a timer that
		// pulled them forward out of the beat they just stepped back into would make Left
		// look broken on any scene with an `autoAdvance:`.
		// Both lists, always together: the Chapbook one under the stage and the layer drawn
		// inside it are the same choices in two markups, and a step that moved one without
		// the other would either spoil the scene or strand the reader in it.
		if (this.beatIndex < beats.length) {
			this.waitForClick();
			holdLinkListAgain(this.linkList);
			this.hideLinkList();
		} else {
			this.removeAttribute('data-waiting');
			releaseLinkList(this.linkList);
			this.revealLinkList();
			this.syncCue();
		}
	}

	private arm(ms: number) {
		this.timerMs = ms;

		if (!this.suspended) {
			this.timer = window.setTimeout(() => void this.play(), ms);
		}
	}

	private disarm() {
		window.clearTimeout(this.timer);
		this.timerMs = undefined;
	}

	/**
	 * Hold everything: the reader went to the start screen. A move on screen ends, the timer
	 * of a timed beat waits, sound and videos pause. `resume()` goes on from the same beat.
	 */
	suspend(): void {
		this.suspended = true;
		window.clearTimeout(this.timer);
		this.movingUntil = 0;
		this.renderer?.finishTransitions?.();
		this.renderer?.setVideoPlayback(false);
		this.renderer?.setMuted?.(true);
	}

	resume(): void {
		if (!this.suspended || !this.isConnected) {
			return;
		}

		this.suspended = false;
		this.renderer?.setVideoPlayback(true);
		this.unlockSound();

		if (this.timerMs !== undefined) {
			this.arm(this.timerMs);
		}
	}

	/** For the test tools. See `test-hook.ts`. */
	testInfo(): StageTestInfo {
		return {
			autoAdvanceSec: this.autoAdvanceDelay() / 1000,
			beats: this.scene?.beats ?? [],
			ease: this.scene?.ease,
			next: this.beatIndex,
			states: this.states
		};
	}

	/**
	 * Stand exactly where a play from the top stands just before beat `index`, from anywhere:
	 * the stage that beat starts from with nothing left moving, the words still up from the
	 * last line, the music as far in as it would be. No sound of a beat in between is fired.
	 *
	 * Not `showStop`, which is a reader's step back onto a line and shows that line.
	 */
	async rewind(
		index: number,
		musicElapsed: Record<string, number> = {}
	): Promise<boolean> {
		const run = ++this.run;
		const stage = this.states[index];

		if (!stage || !this.renderer) {
			return false;
		}

		this.disarm();
		this.movingUntil = 0;
		this.beatIndex = index;
		this.removeAttribute('data-waiting');
		this.hideCue();
		holdLinkListAgain(this.linkList);
		this.hideLinkList();
		// Before the stage: `apply` hands the deck the same music again, with its fades.
		this.renderer.jumpMusic(stage.music, musicElapsed);
		await this.renderer.apply(resolveStage(stage), []);

		if (run !== this.run) {
			return false;
		}

		publishStage(stage);

		const words = this.wordsUp(index);

		if (words) {
			await this.showLine(words, true);
		} else {
			this.dialogue?.clear();
		}

		if (run !== this.run) {
			return false;
		}

		this.renderer?.settle();
		return true;
	}

	/** The next beat with its own animation and sound, and then wait. For the test tools. */
	playOne(): void {
		void this.play(true);
	}

	/**
	 * Nothing will move on without the reader. `'beat'` (the small triangle) is the same
	 * wait with a timer still running.
	 */
	private waitForClick() {
		this.setAttribute('data-waiting', 'click');
		this.syncCue();
	}

	private hideCue() {
		window.clearTimeout(this.cueTimer);
		this.renderer?.setWaitingForClick?.(false);
	}

	/**
	 * The hand, bottom right: the scene waits for a click and nothing moves any more. Between
	 * beats and at the end alike. None while a timer goes on by itself, none at a dead end.
	 */
	private syncCue() {
		this.hideCue();

		const waits =
			this.beatIndex < (this.scene?.beats?.length ?? 0)
				? this.getAttribute('data-waiting') === 'click'
				: Object.keys(this.links).length > 0 ||
				  this.querySelector('[data-sliders-link]') !== null;

		if (!handCueOn() || !waits) {
			return;
		}

		this.cueTimer = window.setTimeout(
			() => this.renderer?.setWaitingForClick?.(true),
			Math.max(0, this.movingUntil - performance.now())
		);
	}

	/**
	 * Is there anything left for a step forward to do?
	 *
	 * `data-waiting` is part of the answer, not just the beat cursor. The LAST beat always
	 * waits for the reader, and the step that ends that wait plays no beat at all — it is
	 * the one that reveals the links under the stage. Counting beats alone said "nothing
	 * left" one step too early, and a keyboard reader never got the list: Right looked for
	 * a link to follow, the list was still held back, so nothing happened and the scene had
	 * no way out that did not involve a mouse.
	 */
	canAdvance(): boolean {
		if (this.beatIndex < (this.scene?.beats?.length ?? 0)) {
			return true;
		}

		// The step after the last line only brings the links up. With `show: never` there is
		// nothing to bring up, so that step is the way out itself.
		return (
			this.hasAttribute('data-waiting') &&
			!(this.scene?.linkList?.show === 'never' && this.soleWayOut())
		);
	}

	/** Forward one step, exactly as a click on the stage would. */
	advance(): void {
		void this.play();
	}

	/**
	 * Back one line, and `false` when the scene has no line behind it.
	 *
	 * `false` is the signal to the caller that back means something bigger than a beat —
	 * the reader is at the mouth of the scene, so the step out of it is a step out of the
	 * passage.
	 */
	stepBack(): boolean {
		const target = this.stopBehind();

		// The scene's opening stage is not a step of its own. Going forward the reader never
		// stands on it — the beats run straight through to the first line — so stopping
		// there on the way back would be a press that shows them a picture with nothing to
		// read and no memory of having been there. From the first line, back means out.
		if (target === SCENE_START) {
			return false;
		}

		void this.showStop(target);
		return true;
	}

	/** Is there a line behind the one on screen? */
	canStepBack(): boolean {
		return this.stopBehind() !== SCENE_START;
	}

	private stopBehind(): number {
		const stops = this.stops();

		return previousStop(stops, currentStop(stops, this.beatIndex));
	}

	/** The story's variables with this scene's own `bubble:` over them. */
	private sceneBubbleDefaults() {
		return mergeBubbleStyle(storyBubbleDefaults(), this.scene?.bubble);
	}

	/**
	 * A speaker's own bubble defaults.
	 *
	 * The entity on stage first, since it is already resolved, then the cast manifest — a
	 * narrator speaks without standing anywhere, and their character exists only in the
	 * manifest.
	 */
	private async speakerName(who: string): Promise<string | undefined> {
		return (
			this.renderer?.characterOf(who) ?? (await manifestResolver.character(who))
		)?.name;
	}

	private async bubbleDefaults(who: string) {
		const onStage = this.renderer?.characterOf(who);

		if (onStage) {
			return onStage.bubble;
		}

		return (await manifestResolver.character(who))?.bubble;
	}

	/**
	 * How long an untimed beat holds, in ms, and `0` for "wait for a click".
	 *
	 * Three layers, narrowest first: a beat's own `dur:` (handled by the caller), then the
	 * scene's `autoAdvance:`, then the reader's `sliders.autoAdvance`. The scene key exists
	 * because the reader's is a Chapbook STATE variable — global, and persisted to the
	 * reader's localStorage — so setting it in one passage re-paces every later scene and
	 * every later session. Pacing belongs to the scene; the reader's setting is the
	 * fallback for scenes that express no opinion.
	 *
	 * NOT inherited through `from:`: that key inherits the STAGE, and a patch scene is
	 * usually a different moment at a different pace. Insert Scene seeds the key into every
	 * skeleton it writes, so a story that wants one pace says so per scene.
	 */
	private autoAdvanceDelay(): number {
		const own = this.scene?.autoAdvance;

		if (typeof own === 'number' && Number.isFinite(own)) {
			return Math.max(0, own) * 1000;
		}

		return autoAdvanceMs();
	}

	/**
	 * Auto advance is a convenience, never the only way forward: the last beat always waits
	 * for the reader, and that wait is now load-bearing. The click that ends it is what
	 * reveals the links under the stage (`link-list.ts`), so a timer running past the last
	 * beat would pop the choices up while the final line was still being read — the exact
	 * spoiler the reveal exists to prevent, and worse, because the reader never asked.
	 *
	 * A beat's own `dur:` beats the scene's `autoAdvance:` and the READER's
	 * `sliders.autoAdvance` alike — the author timed this line, and neither a scene default
	 * nor a preference may stretch or shorten it. It does NOT beat the last-beat rule: that
	 * one is about the links, not about pacing, and honouring `dur` there would mean "end
	 * the scene on a timer", which is a different feature with no way back from it.
	 *
	 * `data-waiting` stays `'beat'` either way, so the marker still says "there is more to
	 * read" and a click still skips ahead.
	 */
	private waitForReader(timing: BeatTiming, rate = 1) {
		this.setAttribute('data-waiting', 'beat');

		// `reader`: the last beat, or no auto-advance anywhere. `auto` and `timer` already
		// carry the longer of the line's hold and its animation — a line never moves on
		// while its speaker is still walking.
		//
		// The two zeros mean opposite things, and `beatTiming` keeps them apart: a `dur: 0`
		// is a `timer` of 0 (straight on), a zero `autoAdvance` is `reader` (let them click).
		if (timing.advance === 'reader' || timing.holdSec === undefined) {
			this.waitForClick();
			return;
		}

		this.arm((timing.holdSec * 1000) / rate);
	}
}
