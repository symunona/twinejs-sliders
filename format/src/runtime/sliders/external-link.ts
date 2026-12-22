/**
 * `link: https://…` — a web page, in a new tab. The story stays where it is.
 *
 * http and https only (`isExternalUrl`): a `javascript:` target is not external, so it
 * ends as "not a passage". The url goes out as the author wrote it.
 */

import {isExternalUrl} from '@sliders/scene-types';

/** Opens `to` when it is a web address. False = not one, the caller goes on. */
export function openExternal(to: string): boolean {
	if (!isExternalUrl(to)) {
		return false;
	}

	const a = document.createElement('a');

	a.href = to;
	a.target = '_blank';
	a.rel = 'noopener';
	a.click();

	return true;
}
