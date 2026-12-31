/**
 * The Sliders layer over Chapbook: a `[scene]` modifier, the element it renders to, and the
 * config variables that control both.
 *
 * Everything scene-shaped lives under this directory. Chapbook's own files reach in at
 * exactly four points — this init, the modifier list, the block filter in `render-parsed`,
 * and the stylesheet — so a Chapbook upgrade is a merge with four conflicts, not a rewrite.
 */

import {setDefaults} from '../state';
import {defineElements} from '../util/custom-element';
import {resetManifests} from './assets';
import {slidersDefaults} from './config';
import {initControlsButton} from './controls';
import {initKeyboard} from './keyboard';
import {initLanguage} from './language';
import {preloadArt} from './preload';
import {initSceneIndex} from './scene-graph';
import {SlidersStage} from './stage-element';
import {initTestBar} from './test-bar';
import {initTestStory} from './test-story';
import {initVersion} from './version';

export {sceneModifier} from './scene-modifier';
export {sceneOnlyBlocks} from './scene-only';

export function initSliders(): void {
	setDefaults(slidersDefaults);
	resetManifests();
	initLanguage();
	preloadArt();
	initSceneIndex();
	defineElements({'sliders-stage': SlidersStage});
	initKeyboard();
	initControlsButton();
	initTestBar();
	initTestStory();
	initVersion();
}
