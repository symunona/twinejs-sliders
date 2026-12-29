import {go, restart} from './actions';
import {initDisplay} from './display';
import {initExtensibility} from './extensibility';
import {initLoggerState, loggerDefaults} from './logger';
import {initSliders} from './sliders';
import {resetToStart, restoreSaved} from './sliders/saved';
import {holdStory, onStoryStart} from './sliders/story-gate';
import {applyStoryStartVars} from './sliders/story-start-vars';
import {initSound} from './sound';
import {initState, setDefaults} from './state';
import {initLookups} from './state/lookups';
import {
  addCustomStyles,
  initStory,
  loadFromData,
  runCustomScripts
} from './story';
import {initStyle} from './style';
import {initTemplate} from './template';

/**
 * Does all initialization of the engine. This function is called when the page
 * first loads.
 */
export function init() {
  const data = document.querySelectorAll('tw-storydata');

  if (data.length === 0) {
    console.warn('No <tw-storydata> element was found in HTML.');
    return;
  }

  if (data.length > 1) {
    console.warn(
      'Multiple <tw-storydata> elements were found in HTML. Using the first.'
    );
  }

  loadFromData(data[0] as HTMLElement);
  initExtensibility();
  initState();
  Object.assign(window, {go, restart});

  // Logger-related init is here to avoid a circular dependency between state
  // and logger.

  initLoggerState();
  setDefaults(loggerDefaults);
  initDisplay();
  initStyle();
  initTemplate();
  initLookups();
  initSound();

  // Sliders: from here on nothing is saved until the reader presses a button, or what is set
  // below would replace the save the start screen offers.

  holdStory(true);

  // Before `initStory()`, which defaults `trail` -- and the `trail` state-change is what
  // renders the first passage. A "test from here" publish points `startnode=` at the
  // passage under test, so the story's own vars, which live in the REAL start passage,
  // would otherwise never be set at all. No-op on a normal play.

  applyStoryStartVars();
  initStory();
  initSliders();

  // Sliders: no backstage. The test tools are a script of their own (`src/test-tools`).

  addCustomStyles();

  // Sliders: the rest waits for Play (`sliders/story-gate.ts`).

  onStoryStart(restart => {
    // Sliders: a save whose passage is gone is left alone (`sliders/saved.ts`).

    if (restart) {
      resetToStart();
    } else {
      restoreSaved();
    }

    // Run story custom code last.

    runCustomScripts();
  });
}

init();
