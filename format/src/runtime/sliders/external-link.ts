/**
 * `link: https://…` — a web page, in a new tab. The story stays where it is.
 *
 * http and https only (`isExternalUrl`): a `javascript:` target is not external, so it
 * ends as "not a passage". The url goes out as the author wrote it, but for one thing: a
 * `lang=` in it follows the reader. The quiz of a story read in Korean opens in Korean.
 */

import {isExternalUrl} from '@sliders/scene-types';
import {language} from './language';

/** `url` with its `lang=` set to the language being read. No `lang=`, or that one already: untouched. */
function inLanguage(url: string): string {
	let parsed: URL;

	try {
		parsed = new URL(url);
	} catch {
		return url;
	}

	const asked = parsed.searchParams.get('lang');

	if (asked === null || asked === language()) {
		return url;
	}

	parsed.searchParams.set('lang', language());
	return parsed.href;
}

/** Opens `to` when it is a web address. False = not one, the caller goes on. */
export function openExternal(to: string): boolean {
	if (!isExternalUrl(to)) {
		return false;
	}

	const a = document.createElement('a');

	a.href = inLanguage(to);
	a.target = '_blank';
	a.rel = 'noopener';
	a.click();

	return true;
}
