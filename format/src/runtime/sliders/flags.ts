/**
 * Flags as pictures. Not emoji: Windows draws those as two letters.
 *
 * A language without one here shows its code.
 */

/** One trigram of the Korean flag: three bars, `broken` ones split in the middle. */
function trigram(turn: number, broken: string): string {
	return (
		`<g transform="rotate(${turn})" stroke="#000" stroke-width="2">` +
		[-22, -20, -18]
			.map((_, bar) => {
				const y = -26 + bar * 4;

				return broken[bar] === '1'
					? `<path d="M-6 ${y}h5.5M.5 ${y}h5.5"/>`
					: `<path d="M-6 ${y}h12"/>`;
			})
			.join('') +
		'</g>'
	);
}

// atan(2/3), the angle of a 3:2 flag's diagonal.
const DIAGONAL = 33.69;

const KO =
	'<svg viewBox="-36 -24 72 48"><path fill="#fff" d="M-36-24h72v48h-72z"/>' +
	trigram(DIAGONAL - 90, '000') +
	trigram(90 - DIAGONAL, '101') +
	trigram(-90 - DIAGONAL, '010') +
	trigram(90 + DIAGONAL, '111') +
	`<g transform="rotate(${DIAGONAL})"><circle r="12" fill="#0047a0"/>` +
	'<path fill="#cd2e3a" d="M-12 0a12 12 0 0 1 24 0a6 6 0 0 0-12 0a6 6 0 0 1-12 0z"/>' +
	'</g></svg>';

const EN =
	'<svg viewBox="0 0 72 48"><path fill="#fff" d="M0 0h72v48H0z"/>' +
	'<path stroke="#b22234" stroke-width="3.7" d="' +
	[0, 1, 2, 3, 4, 5, 6].map(i => `M0 ${(1.85 + i * 7.385).toFixed(2)}h72`).join('') +
	'"/><path fill="#3c3b6e" d="M0 0h32v25.8H0z"/><g fill="#fff">' +
	[0, 1, 2, 3]
		.flatMap(row =>
			[0, 1, 2, 3, 4].map(
				col => `<circle cx="${4 + col * 6}" cy="${4 + row * 6}" r="1.3"/>`
			)
		)
		.join('') +
	'</g></svg>';

const FLAGS: Record<string, string> = {en: EN, ko: KO};

export function flagSvg(code: string): string | undefined {
	const svg = FLAGS[code.toLowerCase().split(/[-_]/)[0]];

	return svg?.replace('<svg ', '<svg aria-hidden="true" ');
}
