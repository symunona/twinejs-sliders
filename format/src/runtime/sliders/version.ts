/**
 * Which player is this: the commit and its time, small in the bottom-left corner.
 *
 * A published story carries its own copy of the player, so a deploy does not reach it. This
 * says which one it carries. Written in by `format/scripts/build-format.mjs`.
 */

declare const __SLIDERS_BUILD__: string | undefined;

export function initVersion(): void {
	const text = typeof __SLIDERS_BUILD__ === 'string' ? __SLIDERS_BUILD__ : '';

	if (!text) {
		return;
	}

	const el = document.createElement('div');

	el.className = 'sliders-version';
	el.setAttribute('aria-hidden', 'true');
	el.textContent = text;
	document.body.appendChild(el);
}
