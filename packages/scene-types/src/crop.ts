/**
 * `crop:` — which part of its picture an entity shows. Spec 02, "Crop".
 *
 * Parameters on the PROP. The file is never touched, so one asset can be cropped ten ways
 * on ten slides, and replacing that asset replaces it in all ten. The asset editor's
 * `CropRect` is the other thing: source pixels, baked into a new file.
 */

/**
 * The visible box, in FRACTIONS of the whole picture, from its top left corner. Fractions
 * and not pixels, so a picture replaced by one of another resolution (or an SVG) with the
 * same shape is still cropped the same.
 *
 * May reach outside the picture (`x: -0.1`, `w: 1.2`): there is nothing there, so that part
 * of the box is transparent.
 */
export interface EntityCrop {
	x: number;
	y: number;
	w: number;
	h: number;
}

/** In the order they are written back into YAML. */
export const CROP_KEYS = ['x', 'y', 'w', 'h'] as const;

/** The whole picture: the same as no crop at all. */
export function cropIsWhole(crop: EntityCrop | undefined): boolean {
	return (
		!crop || (crop.x === 0 && crop.y === 0 && crop.w === 1 && crop.h === 1)
	);
}

/** Absent and whole are the same picture. */
export function sameCrop(
	a: EntityCrop | undefined,
	b: EntityCrop | undefined
): boolean {
	return (
		(cropIsWhole(a) && cropIsWhole(b)) ||
		(!!a && !!b && CROP_KEYS.every(key => a[key] === b[key]))
	);
}

/** Between two crops. Absent = whole. */
export function lerpCrop(
	a: EntityCrop | undefined,
	b: EntityCrop | undefined,
	t: number
): EntityCrop {
	const from = a ?? {h: 1, w: 1, x: 0, y: 0};
	const to = b ?? {h: 1, w: 1, x: 0, y: 0};
	const mix = (key: (typeof CROP_KEYS)[number]) =>
		from[key] + (to[key] - from[key]) * t;

	return {h: mix('h'), w: mix('w'), x: mix('x'), y: mix('y')};
}
