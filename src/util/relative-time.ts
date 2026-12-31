const relativeFormatter = new Intl.RelativeTimeFormat([], {numeric: 'auto'});

const relativeUnits: [Intl.RelativeTimeFormatUnit, number][] = [
	['year', 365 * 24 * 60 * 60 * 1000],
	['month', 30 * 24 * 60 * 60 * 1000],
	['day', 24 * 60 * 60 * 1000],
	['hour', 60 * 60 * 1000],
	['minute', 60 * 1000]
];

export function formatRelativeTime(iso: string, now = Date.now()): string {
	const at = Date.parse(iso);

	if (Number.isNaN(at)) {
		return iso;
	}

	const delta = at - now;

	for (const [unit, size] of relativeUnits) {
		if (Math.abs(delta) >= size) {
			return relativeFormatter.format(Math.round(delta / size), unit);
		}
	}

	return relativeFormatter.format(0, 'minute');
}
