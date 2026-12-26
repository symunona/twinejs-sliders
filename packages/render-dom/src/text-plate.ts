/**
 * An entity's `text:` — words on the stage, in any bubble look.
 *
 * Composed once at a 1920x1080 reference and written in container units, so the entity's box
 * can move, zoom and resize without a second layout. The type is fitted in a hidden copy at
 * reference size, since the real box may be at `scale: 0` right now.
 */

import {TEXT_BOX, VIDEO_SIZE, withStyleDefaults} from '@sliders/scene-types';
import type {BubbleStyle, EntityText} from '@sliders/scene-types';
import {bubbleShape, namePlate} from './bubble-shapes';
import {applyStyleAttributes, fitText} from './dialogue';
import {renderIndented, renderRichText} from './rich-text';

/** No `as:` = `caption`: plain words, no plate. */
function lookOf(text: EntityText): BubbleStyle {
	return withStyleDefaults({as: 'caption', ...text}) as BubbleStyle;
}

/** The entity's box at `scale: 1`, in reference px. */
export function textBox(text: EntityText): {w: number; h: number} {
	const style = lookOf(text);

	return {
		h: (style.h ?? TEXT_BOX.h) * VIDEO_SIZE.h,
		w: (style.w ?? TEXT_BOX.w) * VIDEO_SIZE.w
	};
}

export function textKey(text: EntityText): string {
	return JSON.stringify(text);
}

export function textPlate(
	doc: Document,
	host: HTMLElement | undefined,
	text: EntityText
): HTMLElement {
	const {w, h} = textBox(text);
	const style = {...lookOf(text), sizing: 'absolute' as const};
	const drawn = bubbleShape(style.as, {
		accent: style.accent ?? '',
		anchor: null,
		color: style.bg ?? '',
		height: h,
		seed: 1,
		side: 'above',
		width: w
	});
	const pad = drawn?.padding ?? {bottom: 0, left: 0, right: 0, top: 0};
	const cq = (px: number) => `${(px / w) * 100}cqw`;
	const root = doc.createElement('div');
	const plate = doc.createElement('div');
	const body = doc.createElement('div');

	root.className = 'sliders-text';
	plate.className = 'sliders-text-plate';
	body.className = 'sliders-bubble-body';
	applyStyleAttributes(plate, style);

	if (drawn) {
		const shape = doc.createElement('div');
		const m = drawn.margin;

		shape.className = 'sliders-bubble-shape';
		shape.innerHTML = drawn.svg;
		plate.dataset.shape = style.as;

		const svg = shape.firstElementChild as SVGElement | null;

		svg?.setAttribute(
			'style',
			`left:${cq(-m)};top:${cq(-m)};width:${cq(w + m * 2)};height:${cq(h + m * 2)}`
		);
		plate.appendChild(shape);
	}

	const tab = namePlate(style.as, w, h);

	if (tab && style.name) {
		const el = doc.createElement('div');

		el.className = 'sliders-bubble-tab';
		el.textContent = style.name;
		el.style.cssText =
			`left:${cq(tab.left)};top:${cq(tab.top)};width:${cq(tab.width)};` +
			`height:${cq(tab.height)};font-size:${cq(tab.height * 0.6)}`;
		plate.appendChild(el);
	}

	if (text.indent) {
		renderIndented(body, text.say ?? '', text.indent);
	} else {
		renderRichText(body, text.say ?? '');
	}

	plate.appendChild(body);
	root.appendChild(plate);
	plate.style.padding = [pad.top, pad.right, pad.bottom, pad.left].map(cq).join(' ');

	if (host) {
		const probe = root.cloneNode(true) as HTMLElement;
		const probeBody = probe.querySelector<HTMLElement>('.sliders-bubble-body')!;

		probe.style.cssText = `position:absolute;left:0;top:0;visibility:hidden;width:${w}px;height:${h}px`;
		host.appendChild(probe);
		fitText(probeBody, VIDEO_SIZE.h, w - pad.left - pad.right, h - pad.top - pad.bottom, style);

		const size = parseFloat(probeBody.style.fontSize);

		probe.remove();
		body.style.fontSize = Number.isFinite(size) ? cq(size) : '';
	}

	return root;
}
