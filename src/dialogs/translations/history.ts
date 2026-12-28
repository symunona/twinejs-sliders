/**
 * Earlier wordings of a translation, in this browser only. One localStorage entry per
 * story, so cleansing one story's history touches nothing else.
 *
 * Never in the way of a save: a full or broken storage loses history, not the edit.
 */

export interface OldVersion {
	/** When it was replaced, ms. */
	at: number;
	text: string;
}

/** Language → line id → versions, newest first. */
export type TranslationHistory = Record<string, Record<string, OldVersion[]>>;

export const VERSIONS_PER_LINE = 20;
/** Characters per story. The stories themselves live in the same 5 MB. */
export const HISTORY_CHARS = 200_000;

function storageKey(storyId: string): string {
	return `sliders-translation-history-${storyId}`;
}

export function loadHistory(storyId: string): TranslationHistory {
	try {
		const found = JSON.parse(
			window.localStorage.getItem(storageKey(storyId)) ?? '{}'
		);

		return found && typeof found === 'object' && !Array.isArray(found)
			? found
			: {};
	} catch {
		return {};
	}
}

export function versionCount(history: TranslationHistory): number {
	return Object.values(history)
		.flatMap(lines => Object.values(lines))
		.reduce((sum, versions) => sum + versions.length, 0);
}

/** Drop the oldest half, wherever it is. */
function thinned(history: TranslationHistory): TranslationHistory {
	const ages = Object.values(history)
		.flatMap(lines => Object.values(lines))
		.flatMap(versions => versions.map(({at}) => at))
		.sort((a, b) => a - b);
	const limit = ages[Math.floor(ages.length / 2)];
	const out: TranslationHistory = {};

	for (const [lang, lines] of Object.entries(history)) {
		for (const [key, versions] of Object.entries(lines)) {
			const kept = versions.filter(({at}) => at > limit);

			if (kept.length > 0) {
				(out[lang] ??= {})[key] = kept;
			}
		}
	}

	return out;
}

/** Keep `text` as an earlier version of this line. Returns the history as it is now. */
export function keepVersion(
	storyId: string,
	lang: string,
	key: string,
	text: string,
	at = Date.now()
): TranslationHistory {
	// Read again: another window may have written since.
	let history = loadHistory(storyId);
	const before = history[lang]?.[key] ?? [];

	if (text.trim() === '' || before[0]?.text === text) {
		return history;
	}

	history = {
		...history,
		[lang]: {
			...history[lang],
			[key]: [{at, text}, ...before].slice(0, VERSIONS_PER_LINE)
		}
	};

	let json = JSON.stringify(history);

	while (json.length > HISTORY_CHARS) {
		history = thinned(history);
		json = JSON.stringify(history);
	}

	for (let attempt = 0; attempt < 3; attempt++) {
		try {
			window.localStorage.setItem(storageKey(storyId), JSON.stringify(history));
			return history;
		} catch {
			history = thinned(history);
		}
	}

	return loadHistory(storyId);
}

export function cleanseHistory(storyId: string): void {
	try {
		window.localStorage.removeItem(storageKey(storyId));
	} catch {
		// Storage switched off: there was nothing kept either.
	}
}
