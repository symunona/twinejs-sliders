/**
 * The test tools: a script the editor adds to a page it publishes for a test play, and to no
 * other (`src/util/test-tools.ts`). Runs before the player's own script and leaves the hook
 * the player looks for (`runtime/sliders/test-hook.ts`).
 */

import css from './panel.css?inline';
import {BeatPanel} from './panel';

const style = document.createElement('style');

style.textContent = css;
document.head.append(style);
(window as {slidersTestTools?: BeatPanel}).slidersTestTools = new BeatPanel();
