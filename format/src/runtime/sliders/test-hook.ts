/**
 * Where the test tools (`format/src/test-tools`, the beat list beside a test play) plug in.
 *
 * They are a script of their own, put into the page by the editor for a test play only
 * (`src/util/test-tools.ts`), so a published story carries these few calls and no panel.
 * No script, no hook: every call here is `undefined?.()`.
 *
 * Types only besides `testHook()`: the tools import this file, and must not drag a second
 * copy of the runtime along.
 */

import type {Beat, BeatEase, Stage} from '@sliders/scene-types';

/** What a stage tells about the scene it plays. */
export interface StageTestInfo {
	beats: Beat[];
	/** `runBeats` output: `states[i]` is the stage just before beat `i`. */
	states: Stage[];
	/** The next beat to play, `beats.length` at the end. */
	next: number;
	ease?: BeatEase;
	autoAdvanceSec: number;
}

/** `<sliders-stage>`, as the test tools see it. */
export interface TestStage extends HTMLElement {
	testInfo(): StageTestInfo;
	/** Stand just before beat `index`. False when something newer took the stage over. */
	rewind(index: number, musicElapsed?: Record<string, number>): Promise<boolean>;
	/** Play the next beat, alone: the one after it waits for a click. */
	playOne(): void;
}

export interface TestHook {
	/** Playback speed of beats, 1 = as written. */
	rate: number;
	/** A scene came up. Before its first beat. */
	stage(stage: TestStage): void;
	/** Beat `index` starts. `-1`: the opening stage. */
	beat(stage: TestStage, index: number): void;
	gone(stage: TestStage): void;
}

export function testHook(): TestHook | undefined {
	return (window as {slidersTestTools?: TestHook}).slidersTestTools;
}
