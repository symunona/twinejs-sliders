/**
 * Why the image editor can not take this picture, as a locale key, or undefined when it can.
 * It works on pixels: an animation would be flattened, an SVG has none.
 */
export function imageEditBlock(meta: {animated?: boolean; mime?: string}) {
	if (meta.animated) return 'dialogs.slidersAssets.editImageAnimated';
	if (meta.mime === 'image/svg+xml') return 'dialogs.slidersAssets.editImageVector';
	return undefined;
}
