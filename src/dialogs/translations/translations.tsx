/**
 * Translations of a story, side by side (docs/sliders/20-i18n.md).
 *
 * A translation is a `lang` record of the asset library, so a save is a library save:
 * merged per line, kept through a reload, retried when the server is away. Yellow = the
 * server has not confirmed it. Passages are written only to add a language or give new
 * lines their ids, never to save a translation.
 */

import type {LangLine} from '@sliders/scene-types';
import {storyLanguages} from '@sliders/scene-schema';
import {IconDots, IconLanguage, IconPlus} from '@tabler/icons';
import * as React from 'react';
import {useTranslation} from 'react-i18next';
import {DialogCard} from '../../components/container/dialog-card';
import {IconButton} from '../../components/control/icon-button';
import {MenuButton} from '../../components/control/menu-button';
import {TextSelect} from '../../components/control/text-select';
import {
	useLibraryEngine,
	useLibraryStatus
} from '../../store/asset-library/library-provider';
import {PassageDocsContext} from '../../store/passage-docs/passage-docs-context';
import {useServerSyncContext} from '../../store/persistence/server/use-server-sync';
import {usePrefsContext} from '../../store/prefs';
import {Passage, storyWithId, useStoriesContext} from '../../store/stories';
import {writeStoryLanguages} from '../../util/story-languages';
import {
	hasLink,
	langAssetOf,
	linesOf,
	stampPassages,
	StoryLine,
	unstampedLines
} from '../../util/story-lines';
import {AiPrefsLink} from '../ai-prefs-link';
import {DialogComponentProps} from '../dialogs.types';
import {batchesOf, languageName, translateBatch} from './auto-translate';
import {
	cleanseHistory,
	keepVersion,
	loadHistory,
	versionCount
} from './history';
import {TranslationRow} from './translation-row';
import {
	lineNow,
	lineUnsaved,
	useLangRecord,
	writeLines
} from './use-translation';
import './translations.css';

type Filter = 'all' | 'missing' | 'review';

/** Offered by "Add a language". Korean first: that is what the decks need. */
const LANGUAGES =
	'ko ar cs da de el en es fi fr he hi hu id it ja nl no pl pt ro ru sk sv th tr uk vi zh'.split(
		' '
	);

const ADD = '+';

const parsed = new WeakMap<Passage, {lines: StoryLine[]; unstamped: number}>();

function readPassage(passage: Passage) {
	let found = parsed.get(passage);

	if (!found) {
		found = {lines: linesOf([passage]), unstamped: unstampedLines(passage)};
		parsed.set(passage, found);
	}

	return found;
}

function needsReview(line: StoryLine, saved: LangLine | undefined) {
	return (
		!!saved?.text &&
		(!!saved.review || (saved.src !== undefined && saved.src !== line.text))
	);
}

export interface TranslationsDialogProps extends DialogComponentProps {
	/** Language picked, kept here so the window finds it again when it moves. */
	lang?: string;
	storyId: string;
}

export const TranslationsDialog: React.FC<TranslationsDialogProps> = props => {
	const {lang: pickedLang, onChangeProps, storyId, ...other} = props;
	const {t} = useTranslation();

	return (
		<DialogCard
			{...other}
			className="translations-dialog"
			headerLabel={t('dialogs.translations.title')}
			maximizable
		>
			<TranslationsContents
				lang={pickedLang}
				onChangeLang={lang => onChangeProps({lang, storyId})}
				storyId={storyId}
			/>
		</DialogCard>
	);
};

const TranslationsContents: React.FC<{
	lang?: string;
	onChangeLang: (lang: string) => void;
	storyId: string;
}> = props => {
	const {onChangeLang, storyId} = props;
	const {t} = useTranslation();
	const {dispatch, stories} = useStoriesContext();
	const {prefs} = usePrefsContext();
	const {lock} = useServerSyncContext();
	const docs = React.useContext(PassageDocsContext);
	const engine = useLibraryEngine();
	const status = useLibraryStatus();
	const story = storyWithId(stories, storyId);
	const storyRef = React.useRef(story);

	storyRef.current = story;

	// ---- what there is to translate -----------------------------------------

	const lines = React.useMemo(
		() => story.passages.flatMap(passage => readPassage(passage).lines),
		[story.passages]
	);
	const unstamped = React.useMemo(
		() =>
			story.passages.reduce(
				(sum, passage) => sum + readPassage(passage).unstamped,
				0
			),
		[story.passages]
	);

	// ---- languages ----------------------------------------------------------

	const names = storyLanguages(story.passages);
	const resolver = engine?.resolver(storyId);
	const assets = names.flatMap(name => {
		const asset = resolver?.asset(name);

		return asset?.kind === 'lang' && asset.lang ? [asset] : [];
	});
	const asset = assets.find(one => one.lang === props.lang) ?? assets[0];
	const lang = asset?.lang;
	const main = asset?.main ?? 'en';
	const state = useLangRecord(engine, asset?.id);
	const record = state?.local.deleted ? undefined : asset && state?.local;
	const saved = (record as typeof asset)?.lines ?? {};
	const others = asset
		? (engine?.usage(asset.id) ?? [])
				.filter(id => id !== storyId)
				.map(id => stories.find(one => one.id === id)?.name ?? id)
		: [];

	// ---- saving -------------------------------------------------------------

	const [error, setError] = React.useState<string>();
	const [history, setHistory] = React.useState(() => loadHistory(storyId));
	const target = React.useRef({assetId: asset?.id, engine, lang});

	target.current = {assetId: asset?.id, engine, lang};

	const mounted = React.useRef(true);

	React.useEffect(
		() => () => {
			mounted.current = false;
		},
		[]
	);

	const keep = React.useCallback(
		(key: string, text: string) => {
			const next = keepVersion(storyId, target.current.lang!, key, text);

			if (mounted.current) {
				setHistory(next);
			}
		},
		[storyId]
	);

	const write = React.useCallback(
		(patch: Record<string, LangLine | undefined>): boolean => {
			const {assetId, engine} = target.current;

			try {
				writeLines(engine!, assetId!, patch);
				return true;
			} catch (problem) {
				if (mounted.current) {
					setError((problem as Error).message);
				}

				return false;
			}
		},
		[]
	);

	const commit = React.useCallback(
		(line: StoryLine, text: string, own: string | undefined) => {
			const {assetId, engine} = target.current;
			const before =
				engine && assetId ? lineNow(engine, assetId, line.key)?.text : undefined;

			if (
				!write({
					[line.key]: text.trim() === '' ? undefined : {src: line.text, text}
				})
			) {
				return false;
			}

			if (before && before !== own) {
				keep(line.key, before);
			}

			return true;
		},
		[keep, write]
	);

	const reviewed = React.useCallback(
		(line: StoryLine) => {
			const {assetId, engine} = target.current;
			const now = engine && assetId && lineNow(engine, assetId, line.key);

			if (now) {
				write({[line.key]: {src: line.text, text: now.text}});
			}
		},
		[write]
	);

	const flushers = React.useRef(new Set<() => void>());
	const registerFlush = React.useCallback((flush: () => void) => {
		flushers.current.add(flush);
		return () => {
			flushers.current.delete(flush);
		};
	}, []);
	const flushAll = React.useCallback(
		() => flushers.current.forEach(flush => flush()),
		[]
	);

	React.useEffect(() => {
		window.addEventListener('pagehide', flushAll);
		return () => window.removeEventListener('pagehide', flushAll);
	}, [flushAll]);

	const unsavedKeys = new Set(
		status.online
			? lines.map(line => line.key).filter(key => lineUnsaved(state, key))
			: []
	);

	// ---- somebody else wrote the same line ----------------------------------

	const conflict = state?.conflict;
	const clashing = (conflict?.kind === 'fields' ? conflict.fields : [])
		.filter(field => field.startsWith('lines.'))
		.map(field => field.slice('lines.'.length));
	const theirLines =
		(conflict?.current as typeof asset | null | undefined)?.lines ?? {};

	function settle(choice: 'mine' | 'theirs') {
		flushAll();

		// The wording that loses stays reachable.
		for (const key of clashing) {
			const lost = (choice === 'mine' ? theirLines : saved)[key]?.text;

			if (lost) {
				keep(key, lost);
			}
		}

		engine!.resolve(asset!.id, choice, 'asset');
	}

	// ---- adding a language, ids for new lines --------------------------------

	const [adding, setAdding] = React.useState<string>();
	const [busy, setBusy] = React.useState(false);

	/** Ids on every line, plus `name` on the languages line. Nothing else moves. */
	function writePassages(name?: string) {
		const now = storyRef.current;
		const passageUpdates: Record<string, Partial<Passage>> = {};

		stampPassages(now.passages).forEach((passage, index) => {
			const text =
				name !== undefined && passage.id === now.startPassage
					? writeStoryLanguages(passage.text, [
							...new Set([...storyLanguages(now.passages), name])
					  ])
					: passage.text;

			if (text !== now.passages[index].text) {
				const by = lock(storyId, passage.id);

				if (by && !by.shared) {
					throw new Error(
						t('dialogs.translations.locked', {
							name: by.by.name,
							passage: passage.name
						})
					);
				}

				passageUpdates[passage.id] = {text};
			}
		});

		if (Object.keys(passageUpdates).length > 0) {
			// Not undoable: undo would take the ids away from under the translations.
			dispatch({passageUpdates, storyId, type: 'updatePassages'});
		}
	}

	/** Typed passage text not in the story yet goes there first, or it would win later. */
	async function passagesSettled() {
		docs?.flushAll();
		await new Promise(resolve => setTimeout(resolve, 0));
	}

	async function run(task: () => Promise<void> | void) {
		setBusy(true);
		setError(undefined);

		try {
			await passagesSettled();
			await task();
		} catch (problem) {
			setError((problem as Error).message);
		} finally {
			if (mounted.current) {
				setBusy(false);
			}
		}
	}

	function addLanguage(code: string) {
		return run(async () => {
			const now = storyRef.current;

			if (!now.passages.some(({id}) => id === now.startPassage)) {
				throw new Error(t('dialogs.translations.noStart'));
			}

			let added = langAssetOf(engine!, now, code);

			if (!added) {
				const {own} =
					engine!.binding(storyId) ??
					engine!.createStory(storyId, {name: now.name});

				// A record needs bytes. These say what it is to whoever downloads them.
				added = (
					await engine!.addAsset(
						new TextEncoder().encode(`Sliders translation: ${code}\n`),
						'text/plain',
						{
							allowDuplicate: true,
							collection: own,
							kind: 'lang',
							lang: code,
							lines: {},
							main,
							name: code
						}
					)
				).asset!;
			}

			writePassages(added.name);
			setAdding(undefined);
			onChangeLang(code);
		});
	}

	// ---- auto translate -----------------------------------------------------

	const missing = lines.filter(
		line => !saved[line.key]?.text && !hasLink(line.text)
	);
	const [progress, setProgress] = React.useState<{done: number; total: number}>();
	const [report, setReport] = React.useState<string>();
	const [keyTrouble, setKeyTrouble] = React.useState(false);
	const abort = React.useRef<AbortController>();

	React.useEffect(() => () => abort.current?.abort(), []);

	/** Only where there is still nothing: a line somebody filled meanwhile is theirs. */
	function fill(found: Iterable<[StoryLine, string]>): number {
		const patch: Record<string, LangLine> = {};
		const {assetId, engine} = target.current;

		for (const [line, text] of found) {
			if (!lineNow(engine!, assetId!, line.key)?.text) {
				patch[line.key] = {review: true, src: line.text, text};
			}
		}

		return Object.keys(patch).length > 0 && write(patch)
			? Object.keys(patch).length
			: 0;
	}

	async function autoTranslate() {
		flushAll();
		setError(undefined);
		setReport(undefined);
		setKeyTrouble(false);

		const now = () =>
			target.current.engine!.get(target.current.assetId!, 'asset')?.lines ?? {};
		const isMissing = (line: StoryLine) =>
			!now()[line.key]?.text && !hasLink(line.text);

		// The same words, translated once already.
		const known = new Map(
			lines
				.filter(line => now()[line.key]?.text)
				.map(line => [line.text, now()[line.key].text])
		);

		let filled = fill(
			lines
				.filter(line => isMissing(line) && known.has(line.text))
				.map(line => [line, known.get(line.text)!])
		);
		const wanted = lines.filter(isMissing);

		if (wanted.length > 0 && !prefs.geminiApiKey.trim()) {
			setError(t('dialogs.translations.noKey'));
			setKeyTrouble(true);
			return;
		}

		const byKey = new Map(lines.map(line => [line.key, line]));
		const controller = new AbortController();
		const assetId = target.current.assetId;
		const total = wanted.length;
		let asked = 0;

		abort.current = controller;
		setProgress({done: 0, total});

		try {
			for (const {wanted: group} of batchesOf(
				lines.map(line => ({...line, src: line.text, text: undefined})),
				new Set(wanted.map(line => line.key))
			)) {
				// Read again each time: finished batches are examples for the next.
				const [batch] = batchesOf(
					lines.map(line => ({
						...line,
						src: line.text,
						text: now()[line.key]?.text
					})),
					new Set(group.map(line => line.key))
				);
				const answer = await translateBatch({
					batch,
					key: prefs.geminiApiKey,
					lang: lang!,
					main,
					notes: (record as {notes?: string} | undefined)?.notes,
					signal: controller.signal
				});

				if (controller.signal.aborted || target.current.assetId !== assetId) {
					break;
				}

				filled += fill(
					[...answer].map(([key, text]) => [byKey.get(key)!, text])
				);
				asked += group.length;
				setProgress({done: asked, total});
			}
		} catch (problem) {
			if (!controller.signal.aborted) {
				setError(
					t('dialogs.translations.refused', {
						message: (problem as Error).message
					})
				);
				setKeyTrouble(true);
			}
		}

		if (mounted.current) {
			setProgress(undefined);
			setReport(
				t('dialogs.translations.filled', {
					count: filled,
					left: lines.filter(isMissing).length
				})
			);
		}
	}

	// ---- the table ----------------------------------------------------------

	const [filter, setFilter] = React.useState<Filter>('all');
	const matches = (line: StoryLine) =>
		filter === 'all' ||
		(filter === 'missing'
			? !saved[line.key]?.text
			: needsReview(line, saved[line.key]));
	// A row stays while its filter does: finishing a line must not take it away mid-word.
	const shown = React.useRef({keys: new Set<string>(), what: ''});

	if (shown.current.what !== `${filter} ${asset?.id}`) {
		shown.current = {keys: new Set(), what: `${filter} ${asset?.id}`};
	}

	const rows = lines.filter(
		line => matches(line) || shown.current.keys.has(line.key)
	);

	rows.forEach(line => shown.current.keys.add(line.key));

	const done = lines.filter(line => saved[line.key]?.text).length;
	const review = lines.filter(line => needsReview(line, saved[line.key])).length;
	const versions = versionCount(history);
	const [cleansing, setCleansing] = React.useState(false);

	const free = LANGUAGES.filter(
		code => !assets.some(one => one.lang === code) && code !== main
	);
	const addForm = (
		<div className="translations-add">
			<TextSelect
				onChange={event => setAdding(event.target.value)}
				options={free.map(code => ({
					label: `${languageName(code)} (${code})`,
					value: code
				}))}
				value={adding ?? free[0]}
			>
				{t('dialogs.translations.addLanguage')}
			</TextSelect>
			<IconButton
				disabled={busy || !engine}
				icon={<IconPlus />}
				label={t('common.add')}
				onClick={() => addLanguage(adding ?? free[0])}
				variant="create"
			/>
			{asset && (
				<IconButton
					icon={null}
					label={t('common.cancel')}
					onClick={() => setAdding(undefined)}
				/>
			)}
		</div>
	);
	const problems = (
		<>
			{error && (
				<p className="translations-banner" role="alert">
					{error} {keyTrouble && <AiPrefsLink />}
				</p>
			)}
			{names.length > assets.length && (
				<p className="translations-banner">
					{t('dialogs.translations.notHere', {
						names: names
							.filter(name => !assets.some(one => one.name === name))
							.join(', ')
					})}
				</p>
			)}
		</>
	);

	if (!asset) {
		return (
			<div className="translations translations-empty">
				{problems}
				{lines.length + unstamped === 0 ? (
					<p>{t('dialogs.translations.noLines')}</p>
				) : (
					names.length === 0 && (
						<>
							<p>{t('dialogs.translations.none')}</p>
							{addForm}
						</>
					)
				)}
			</div>
		);
	}

	return (
		<div className="translations">
			<div className="translations-bar">
				<TextSelect
					onChange={event => setFilter(event.target.value as Filter)}
					options={[
						{
							label: t('dialogs.translations.all', {count: lines.length}),
							value: 'all'
						},
						{
							label: t('dialogs.translations.review', {count: review}),
							value: 'review'
						},
						{
							label: t('dialogs.translations.missing', {
								count: lines.length - done
							}),
							value: 'missing'
						}
					]}
					value={filter}
				>
					{t('dialogs.translations.show')}
				</TextSelect>
				{progress ? (
					<>
						<progress
							aria-label={t('dialogs.translations.autoTranslate')}
							max={progress.total}
							value={progress.done}
						/>
						<span>
							{progress.done} / {progress.total}
						</span>
						<IconButton
							icon={null}
							label={t('common.cancel')}
							onClick={() => abort.current?.abort()}
						/>
					</>
				) : (
					<IconButton
						disabled={missing.length === 0}
						icon={<IconLanguage />}
						label={t('dialogs.translations.autoTranslate')}
						onClick={autoTranslate}
						// None on a disabled button: it never hears the pointer leave.
						tooltipLabel={
							missing.length > 0
								? t('dialogs.translations.autoTranslateHint', {
										count: missing.length
								  })
								: undefined
						}
					/>
				)}
				<span className="translations-status" role="status">
					{unsavedKeys.size > 0
						? t(
								status.offline
									? 'dialogs.translations.offline'
									: 'dialogs.translations.saving',
								{count: unsavedKeys.size}
						  )
						: t(
								status.online
									? 'dialogs.translations.saved'
									: 'dialogs.translations.savedHere'
						  )}
				</span>
				<MenuButton
					icon={<IconDots />}
					iconOnly
					items={[
						{
							disabled: versions === 0,
							label: t('dialogs.translations.cleanse'),
							onClick: () => setCleansing(true),
							variant: 'danger'
						}
					]}
					label={t('dialogs.translations.more')}
				/>
			</div>
			{problems}
			{report && <p className="translations-banner quiet">{report}</p>}
			{conflict && (
				<div className="translations-banner" role="alert">
					<span>
						{conflict.kind === 'fields'
							? t('dialogs.translations.conflict', {count: clashing.length})
							: t('dialogs.translations.stuck', {
									message: conflict.detail ?? conflict.kind
							  })}
					</span>
					<IconButton
						icon={null}
						label={t(
							conflict.kind === 'fields'
								? 'dialogs.translations.keepMine'
								: 'dialogs.translations.retry'
						)}
						onClick={() => settle('mine')}
					/>
					{conflict.kind === 'fields' && (
						<IconButton
							icon={null}
							label={t('dialogs.translations.takeTheirs')}
							onClick={() => settle('theirs')}
						/>
					)}
				</div>
			)}
			{cleansing && (
				<div className="translations-banner" role="alert">
					<span>{t('dialogs.translations.cleanseAsk', {count: versions})}</span>
					<IconButton
						icon={null}
						label={t('common.delete')}
						onClick={() => {
							cleanseHistory(storyId);
							setHistory({});
							setCleansing(false);
						}}
						variant="danger"
					/>
					<IconButton
						icon={null}
						label={t('common.cancel')}
						onClick={() => setCleansing(false)}
					/>
				</div>
			)}
			{unstamped > 0 && (
				<div className="translations-banner">
					<span>{t('dialogs.translations.unstamped', {count: unstamped})}</span>
					<IconButton
						disabled={busy}
						icon={null}
						label={t('dialogs.translations.stamp')}
						onClick={() => run(() => writePassages())}
					/>
				</div>
			)}
			{others.length > 0 && (
				<p className="translations-banner">
					{t('dialogs.translations.shared', {names: others.join(', ')})}
				</p>
			)}
			{adding !== undefined && addForm}
			<div className="translations-scroll">
				<table>
					<thead>
						<tr>
							<th scope="col">{t('dialogs.translations.where')}</th>
							<th scope="col">{languageName(main)}</th>
							<th scope="col">
								<select
									aria-label={t('dialogs.translations.language')}
									disabled={!!progress}
									onChange={({target: {value}}) => {
										if (value === ADD) {
											setAdding(free[0]);
										} else {
											flushAll();
											setReport(undefined);
											onChangeLang(value);
										}
									}}
									value={lang}
								>
									{assets.map(one => (
										<option key={one.id} value={one.lang}>
											{languageName(one.lang!)} ({one.lang})
										</option>
									))}
									<option value={ADD}>
										{t('dialogs.translations.addLanguage')}…
									</option>
								</select>{' '}
								{done}/{lines.length}
							</th>
							<th>
								<span className="translations-hidden">
									{t('dialogs.translations.actions')}
								</span>
							</th>
						</tr>
					</thead>
					<tbody>
						{rows.map((line, index) => (
							<TranslationRow
								key={`${asset.id} ${line.key} ${
									rows.findIndex(one => one.key === line.key) === index
										? ''
										: index
								}`}
								lang={lang!}
								line={line}
								onCommit={commit}
								onReviewed={reviewed}
								registerFlush={registerFlush}
								saved={saved[line.key]}
								theirs={
									clashing.includes(line.key)
										? theirLines[line.key]?.text ?? ''
										: undefined
								}
								unsaved={unsavedKeys.has(line.key)}
								versions={history[lang!]?.[line.key]}
							/>
						))}
					</tbody>
				</table>
				{rows.length === 0 && (
					<p className="translations-nothing">
						{t('dialogs.translations.nothing')}
					</p>
				)}
			</div>
			<p className="translations-foot">{t('dialogs.translations.publish')}</p>
		</div>
	);
};
