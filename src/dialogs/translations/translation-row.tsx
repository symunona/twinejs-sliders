import type {LangLine} from '@sliders/scene-types';
import {IconCheck, IconHistory} from '@tabler/icons';
import classNames from 'classnames';
import truncate from 'lodash/truncate';
import * as React from 'react';
import {useTranslation} from 'react-i18next';
import {IconButton} from '../../components/control/icon-button';
import {MenuButton} from '../../components/control/menu-button';
import {hasLink, StoryLine} from '../../util/story-lines';
import type {OldVersion} from './history';

/** Pause in typing after which a cell is written. */
export const SAVE_DELAY_MS = 800;

const dateFormatter = new Intl.DateTimeFormat([], {
	dateStyle: 'medium',
	timeStyle: 'short'
});

export interface TranslationRowProps {
	disabled?: boolean;
	lang: string;
	line: StoryLine;
	/**
	 * Writes the text. `own` is what this edit wrote last: anything else it replaces is
	 * worth keeping as an earlier version. False = not written, the text stays in the cell.
	 */
	onCommit: (line: StoryLine, text: string, own: string | undefined) => boolean;
	onReviewed: (line: StoryLine) => void;
	/** Hands out "write now", for closing the page. Returns the way to take it back. */
	registerFlush: (flush: () => void) => () => void;
	saved?: LangLine;
	/** Somebody else wrote this in the meantime. */
	theirs?: string;
	unsaved: boolean;
	versions?: OldVersion[];
}

export const TranslationRow: React.FC<TranslationRowProps> = React.memo(
	props => {
		const {
			disabled,
			lang,
			line,
			onReviewed,
			registerFlush,
			saved,
			theirs,
			unsaved,
			versions
		} = props;
		const {t} = useTranslation();
		const [draft, setDraft] = React.useState<string>();
		const live = React.useRef({draft, props});
		const composing = React.useRef(false);
		const mounted = React.useRef(true);
		const own = React.useRef<string>();
		const timer = React.useRef<number>();

		live.current.props = props;

		const change = React.useCallback((text: string | undefined) => {
			live.current.draft = text;

			if (mounted.current) {
				setDraft(text);
			}
		}, []);

		const flush = React.useCallback(() => {
			window.clearTimeout(timer.current);

			const {draft: text, props: now} = live.current;

			if (text === undefined) {
				return;
			}

			if (
				text === (now.saved?.text ?? '') ||
				now.onCommit(now.line, text, own.current)
			) {
				own.current = text;
				change(undefined);
			}
		}, [change]);

		React.useEffect(() => registerFlush(flush), [flush, registerFlush]);
		React.useEffect(
			() => () => {
				mounted.current = false;
				flush();
			},
			[flush]
		);

		function schedule() {
			window.clearTimeout(timer.current);

			// Half a Hangul syllable is not a word yet.
			if (!composing.current) {
				timer.current = window.setTimeout(flush, SAVE_DELAY_MS);
			}
		}

		function restore(text: string) {
			flush();
			own.current = undefined;
			change(text);
			flush();
			own.current = undefined;
		}

		const text = draft ?? saved?.text ?? '';
		const reworded =
			!!saved?.text && saved.src !== undefined && saved.src !== line.text;
		const review = !!saved?.text && (!!saved.review || reworded);

		return (
			<tr
				className={classNames('translation-row', {
					unsaved: draft !== undefined || unsaved
				})}
				data-line={line.key}
			>
				<th scope="row">
					<span className="translation-where">{line.passage}</span>
					{line.who && <span className="translation-who">{line.who}</span>}
					{review && (
						<span className="translation-review">
							{t('dialogs.translations.needsReview')}
						</span>
					)}
				</th>
				<td className="translation-source">
					{line.text}
					{reworded && (
						<p className="translation-note">
							{t('dialogs.translations.reworded', {src: saved!.src})}
						</p>
					)}
				</td>
				<td className="translation-target">
					{/* The hidden copy gives the cell its height, the field fills it. */}
					<div className="translation-field" data-text={text}>
						<textarea
							aria-label={t('dialogs.translations.cellLabel', {
								source: line.text
							})}
							disabled={disabled}
							lang={lang}
							onBlur={() => {
								composing.current = false;
								flush();
								own.current = undefined;
							}}
							onChange={event => {
								change(event.target.value);
								schedule();
							}}
							onCompositionEnd={() => {
								composing.current = false;
								schedule();
							}}
							onCompositionStart={() => {
								composing.current = true;
								window.clearTimeout(timer.current);
							}}
							onKeyDown={event => {
								// Escape ends the syllable, not the edit.
								if (event.nativeEvent.isComposing) {
									event.stopPropagation();
								}
							}}
							rows={1}
							spellCheck
							value={text}
						/>
					</div>
					{theirs !== undefined && (
						<p className="translation-note">
							{t('dialogs.translations.theirs', {text: theirs})}
						</p>
					)}
					{(hasLink(line.text) || hasLink(text)) && (
						<p className="translation-note">{t('dialogs.translations.link')}</p>
					)}
				</td>
				<td className="translation-actions">
					{review && (
						<IconButton
							disabled={disabled}
							icon={<IconCheck />}
							label={t('dialogs.translations.looksRight')}
							onClick={() => {
								flush();
								onReviewed(line);
							}}
							tooltipLabel={t('dialogs.translations.looksRightHint')}
						/>
					)}
					{versions && versions.length > 0 && (
						<MenuButton
							disabled={disabled}
							icon={<IconHistory />}
							iconOnly
							items={versions.map(version => ({
								label: `${dateFormatter.format(version.at)} · ${truncate(version.text, {
									length: 70
								})}`,
								onClick: () => restore(version.text)
							}))}
							label={t('dialogs.translations.versions')}
						/>
					)}
				</td>
			</tr>
		);
	}
);

TranslationRow.displayName = 'TranslationRow';
