/** What the test tools' passage map asks of the player. See `test-hook.ts`. */

import {DomRenderer} from '@sliders/render-dom';
import {go} from '../actions';
import {manifestResolver} from './assets';
import {currentPassage} from './history';
import {artSettled, navigateWhenReady, preloading} from './preload';
import {testHook} from './test-hook';

export function initTestStory(): void {
	testHook()?.story({
		artOf: artSettled,
		current: currentPassage,
		draw(host, stage) {
			const renderer = new DomRenderer();

			// The stage has no music, so it stays silent.
			void renderer
				.mount(host, manifestResolver)
				.then(() => renderer.apply(stage, []))
				.catch(() => undefined);
			return () => renderer.destroy();
		},
		go(name) {
			// The start screen is up: the story behind it stands still.
			if (!preloading()) {
				navigateWhenReady(name, () => go(name));
			}
		}
	});
}
