import {deepEqual} from '@sliders/asset-library';
import type {AssetRecord, LibraryEngine, StoredRecord} from '@sliders/asset-library';
import type {LangLine} from '@sliders/scene-types';
import * as React from 'react';

/** Change some lines of a language, by id. `undefined` removes one. Merged per line. */
export function writeLines(
	engine: LibraryEngine,
	assetId: string,
	patch: Record<string, LangLine | undefined>
): void {
	const record = engine.get(assetId, 'asset');

	if (!record || record.deleted) {
		throw new Error('This translation is no longer in the library.');
	}

	const lines = {...record.lines};

	for (const [key, line] of Object.entries(patch)) {
		if (line) {
			lines[key] = line;
		} else {
			delete lines[key];
		}
	}

	engine.updateAsset(assetId, {lines});
}

/** One line as this device has it. */
export function lineNow(
	engine: LibraryEngine,
	assetId: string,
	key: string
): LangLine | undefined {
	return engine.get(assetId, 'asset')?.lines?.[key];
}

/** Written here, but the server has not confirmed it. */
export function lineUnsaved(
	state: StoredRecord | undefined,
	key: string
): boolean {
	return (
		!!state &&
		!deepEqual(
			(state.base as AssetRecord | undefined)?.lines?.[key],
			(state.local as AssetRecord).lines?.[key]
		)
	);
}

/** The language's record, live: own edits, other people's, and what the server confirmed. */
export function useLangRecord(
	engine: LibraryEngine | undefined,
	assetId: string | undefined
): StoredRecord | undefined {
	const [, bump] = React.useReducer((count: number) => count + 1, 0);
	const state =
		engine && assetId ? engine.state(assetId, 'asset') : undefined;
	const last = React.useRef('');

	last.current = JSON.stringify(state);

	React.useEffect(() => {
		if (!engine || !assetId) {
			return;
		}

		const check = () => {
			if (JSON.stringify(engine.state(assetId, 'asset')) !== last.current) {
				bump();
			}
		};
		const offs = [engine.onChange(check), engine.onStatus(check)];

		check();
		return () => offs.forEach(off => off());
	}, [assetId, engine]);

	return state;
}
