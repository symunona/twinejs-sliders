/**
 * The measuring grid over a test play's stage.
 *
 * Off unless the author turns it on: a test play is mostly for watching the scene, and a
 * grid that was always there sat on every frame of it. The choice is remembered across
 * test plays, like the editor's own grid (`sliders.preview.grid`), so an author measuring
 * a scene does not have to switch it back on after every Ctrl+Enter.
 *
 * Test mode only: `gridOn()` is false in a normal play whatever is in storage. The switch is
 * in the test tools' panel (`format/src/test-tools/panel.ts`).
 */

import {get} from '../state';
import {gridWanted} from './grid-setting';

export function gridOn(): boolean {
	return !!get('config.testing') && gridWanted();
}
