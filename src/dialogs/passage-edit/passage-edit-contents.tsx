import * as React from 'react';
import {useTranslation} from 'react-i18next';
import useErrorBoundary from 'use-error-boundary';
import {ErrorMessage} from '../../components/error';
import {useServerSyncContext} from '../../store/persistence/server/use-server-sync';
import {
	newPassagePositions,
	passageMatchingName,
	passageWithId,
	storyWithId
} from '../../store/stories';
import {
	formatWithNameAndVersion,
	useStoryFormatsContext
} from '../../store/story-formats';
import {
	useCreateLinkedPassage,
	useUndoableStoriesContext
} from '../../store/undoable-stories';
import type {SceneFix} from '@sliders/scene-types';
import {addPassageEditors, useDialogsContext} from '../context';
import {AssetEditorDialog} from '../asset-editor';
import {useAssetStore} from '../sliders-assets/asset-store-context';
import {
	SlidersCharactersDialog,
	requestCharacterFocus
} from '../sliders-characters';
import {PassageRefSpan} from '../../util/passage-ref-spans';
import {PassageText} from './passage-text';
import {PassageToolbar} from './passage-toolbar';
import {SceneErrors} from './scene-errors/scene-errors';
import {applySceneFix} from './scene-errors/apply-scene-fix';
import {useSceneErrorMarks} from './scene-errors/use-error-marks';
import {useCtrlClickLinks} from './use-ctrl-click-links';
import {
	interceptScenePrefill,
	sceneLinkSeeds
} from './scene-preview/prefill-links';
import {insertSceneAutoAdvance} from './scene-preview/insert-scene-pref';
import {
	defaultSceneBg,
	emptySceneText,
	isEmptySceneCommand
} from './scene-preview/empty-scene';
import {libraryEngine} from '../../store/asset-library/engine-registry';
import {
	ScenePreviewDialog,
	setScenePreviewDismissed
} from '../scene-preview';
import {useSceneParse} from './scene-preview/use-scene-parse';
import {useLastSceneTracker} from './scene-preview/use-last-scene';
import {usePublishScenePreview} from '../../routes/story-edit/scene-preview-source-context';
import {PassageLockBanner} from './passage-lock-banner';
import {StoryFormatToolbar} from './story-format-toolbar';
import './passage-edit-contents.css';
import {usePrefsContext} from '../../store/prefs';
import {usePassageDoc, usePassageDocText} from '../../store/passage-docs';

export interface PassageEditContentsProps {
	disabled?: boolean;
	passageId: string;
	storyId: string;
}

export const PassageEditContents: React.FC<
	PassageEditContentsProps
> = props => {
	const {disabled, passageId, storyId} = props;
	const [storyFormatExtensionsEnabled, setStoryFormatExtensionsEnabled] =
		React.useState(true);
	const [editorCrashed, setEditorCrashed] = React.useState(false);
	const [cmEditor, setCmEditor] = React.useState<CodeMirror.Editor>();
	/**
	 * The passage's Doc, shared with the scene preview. The store's copy of the text is a
	 * debounced second behind on purpose (the registry commits it), which is fine for the
	 * story map and useless here: the parse reads the document the author is looking at.
	 */
	const handle = usePassageDoc(storyId, passageId);
	const liveText = usePassageDocText(handle);
	const {ErrorBoundary, error, reset: resetError} = useErrorBoundary();
	const {prefs} = usePrefsContext();
	const {lock, stealPassage} = useServerSyncContext();
	const {stories} = useUndoableStoriesContext();
	const {dispatch: dialogsDispatch} = useDialogsContext();
	const assetStore = useAssetStore();
	const {formats} = useStoryFormatsContext();
	const passage = passageWithId(stories, storyId, passageId);
	const story = storyWithId(stories, storyId);
	const storyFormat = formatWithNameAndVersion(
		formats,
		story.storyFormat,
		story.storyFormatVersion
	);
	const {t} = useTranslation();
	// The scene text the author is looking at, undebounced (see `liveText` above).
	const sceneText = liveText ?? passage.text;
	/**
	 * One parse for the whole dialog. The error list, the editor's own marks and the scene
	 * preview dialog all read it, and parsing three times would let them disagree about what
	 * the scene currently says.
	 */
	const parse = useSceneParse(
		sceneText,
		story.passages,
		undefined,
		passage.name
	);
	/**
	 * The soft lock (spec 11). `undefined` unless someone else has this passage open, and
	 * always `undefined` with no server or no socket, which is what makes presence a thing
	 * the editor can lose without noticing.
	 */
	const passageLock = lock(storyId, passageId);
	/**
	 * Read-only for two unrelated reasons, and they must not be conflated. `disabled` is
	 * a background card in the dialog stack; the lock is somebody else typing. A locked
	 * top card still holds its `focus` — it is open, just not writable.
	 */
	const readOnly = disabled || (!!passageLock && !passageLock.shared);

	useSceneErrorMarks(handle?.doc, cmEditor, parse.errors);

	// The soft lock is claimed by the registry on the first local write, not here: opening
	// a passage to read it must not lock out someone who wants to work on it.

	// Keeps the story format's "Insert Last Scene" toolbar item pointed at
	// whatever scene this author last worked on.
	useLastSceneTracker(passageId, passage.name, passage.text);

	React.useEffect(() => {
		if (error) {
			if (storyFormatExtensionsEnabled) {
				console.error(
					'Passage editor crashed, trying without format extensions',
					error
				);
				setStoryFormatExtensionsEnabled(false);
			} else {
				setEditorCrashed(true);
			}

			resetError();
		}
	}, [error, resetError, storyFormatExtensionsEnabled]);

	/**
	 * Ctrl/cmd-click on a link, either in a scene bubble in the preview or on the link's own
	 * text in the editor. Opens the passage it points at, the same editor stack a double
	 * click on the story map opens. A link to a passage that does not exist yet does nothing
	 * — this gesture navigates, it does not author.
	 */
	const handleOpenPassage = React.useCallback(
		(name: string) => {
			// `passageMatchingName`, not an exact compare: the reader's click follows
			// `[[start]]` into a passage called `Start`, so the author's must too.
			const target = passageMatchingName(story.passages, name);

			if (target) {
				dialogsDispatch(addPassageEditors(story.id, [target.id]));
			}
		},
		[dialogsDispatch, story]
	);

	/**
	 * Ctrl/cmd-click on a name in a scene: open the editor that owns what it names.
	 *
	 * The sibling of `handleOpenPassage` — same gesture, other half of the scene. A `bg:` or
	 * a prop id lands in the asset editor, a character id or a `pose:` in the character
	 * editor, on that pose.
	 *
	 * `cast:` and `props:` are ONE namespace (see the architecture note), so an entity id is
	 * resolved character-first and then by asset name, the same order `resolveEntity` uses
	 * when it draws the sprite. A `bg:` skips that: a backdrop is always art.
	 *
	 * A name nothing answers to does nothing. The gesture navigates to art that exists; it
	 * does not offer to create it, the same way a link to a missing passage does not.
	 */
	const handleOpenRef = React.useCallback(
		(span: PassageRefSpan) => {
			async function open() {
				if (span.kind !== 'bg') {
					const id = span.kind === 'pose' ? span.owner : span.ref;
					const character = id ? await assetStore.character(id) : undefined;

					if (character) {
						// No props: the reducer dedupes on them, so a second character — or the
						// same one at a different pose — would open a second editor. The target
						// rides on the focus channel instead.
						dialogsDispatch({
							component: SlidersCharactersDialog,
							type: 'addDialog'
						});
						requestCharacterFocus(
							character.id,
							span.kind === 'pose' ? span.ref : undefined
						);

						return;
					}

					// A pose of something that is not a character has no editor to open. Its
					// owner is a prop, and a prop has no poses.
					if (span.kind === 'pose') {
						return;
					}
				}

				// Resolution order, first wins, `coll/name` too -- the same answer the
				// preview draws. Pose images belong to their character, not here.
				const asset = await assetStore.lookup(span.ref);

				if (asset && !asset.ownerCharacter) {
					dialogsDispatch({
						component: AssetEditorDialog,
						// Editing needs the room -- the preview is the point.
						maximized: true,
						props: {assetId: asset.id},
						type: 'addDialog'
					});
				}
			}

			void open();
		},
		[assetStore, dialogsDispatch]
	);

	useCtrlClickLinks(cmEditor, handleOpenPassage, handleOpenRef);

	/**
	 * The fix offered on a link whose target does not exist. Shared with the ghost card on
	 * the story map — see `useCreateLinkedPassage` for why creation is explicit here.
	 * Placement is `newPassagePositions`, the same function the automatic `[[…]]` path
	 * uses, so both put the new card in the same place.
	 */
	const createLinkedPassage = useCreateLinkedPassage(story);
	const handleCreatePassage = React.useCallback(
		(name: string) =>
			createLinkedPassage(name, newPassagePositions(story, passage, 1)[0]),
		[createLinkedPassage, passage, story]
	);

	/** See `applySceneFix`. Focus goes back to the text the author was typing in. */
	const handleApplyFix = React.useCallback(
		(fix: SceneFix) => {
			const doc = handle?.doc;

			if (doc && applySceneFix(doc, fix)) {
				cmEditor?.focus();
			}
		},
		[cmEditor, handle]
	);

	// The scene preview is a dialog of its own now, not a strip inside this one. All this
	// editor does is offer what it is holding; the preview decides whose scene is on
	// screen.
	usePublishScenePreview(
		{
			disabled,
			onOpenPassage: handleOpenPassage,
			parse,
			passageId,
			storyId
		},
		cmEditor
	);

	/**
	 * Scene ▸ Insert Empty Scene: the bare block with a backdrop picked for it (see
	 * `empty-scene.ts`), then the scene editor. Picking may create the DEMO pack, so it is
	 * async; the block lands where the selection was when the item was clicked.
	 */
	function insertEmptyScene(editor: CodeMirror.Editor) {
		const doc = editor.getDoc();
		const from = doc.getCursor('from');
		const to = doc.getCursor('to');
		const selected = doc.getRange(from, to);

		void (async () => {
			let bg: string | undefined;

			try {
				bg = await defaultSceneBg(await libraryEngine(), story);
			} catch (bgError) {
				console.warn('Could not pick a backdrop for the empty scene', bgError);
			}

			const text = emptySceneText(bg);

			if (editor.getDoc() === doc && doc.getRange(from, to) === selected) {
				doc.replaceRange(text, from, to, '+input');
			} else {
				editor.getDoc().replaceSelection(text);
			}

			editor.focus();
			setScenePreviewDismissed(false);
			dialogsDispatch({
				type: 'addDialog',
				component: ScenePreviewDialog,
				props: {storyId}
			});
		})();
	}

	function handleExecCommand(name: string) {
		// A format toolbar command probably will affect the editor content. It
		// appears that react-codemirror2 can't maintain the selection properly in
		// all cases when this happens (particularly when using
		// `replaceSelection('something', 'around')`), so we take a snapshot
		// immediately after the command runs, let react-codemirror2 work, then
		// reapply the selection ASAP.

		if (!cmEditor) {
			throw new Error('No editor set');
		}

		if (isEmptySceneCommand(name)) {
			insertEmptyScene(cmEditor);
			return;
		}

		// "Insert Scene" drops a skeleton whose links: are a worked example. Point that
		// example at the links this passage already has. The rewrite has to wait for the
		// document to catch up, so it rides the same deferral the selection does.
		const prefill = interceptScenePrefill(
			cmEditor,
			sceneLinkSeeds(passage.name, sceneText, story.passages),
			// A template seed and nothing more: it fills in the skeleton's inert
			// `autoAdvance: ~` so a story with one pace does not retype it per scene.
			insertSceneAutoAdvance()
		);

		cmEditor.execCommand(name);

		const selections = cmEditor.listSelections();

		Promise.resolve().then(() => {
			prefill.finish();
			cmEditor.setSelections(selections);
		});
	}

	if (editorCrashed) {
		return (
			<ErrorMessage>{t('dialogs.passageEdit.editorCrashed')}</ErrorMessage>
		);
	}

	return (
		// The `passage-editor` scope is declared by the dialog card around this, not here:
		// a scope on these contents only resolves while focus is inside them, and the
		// editor's own Escape handler moves focus out to the card.
		<div className="passage-edit-contents" aria-hidden={disabled}>
			{prefs.passageEditorToolbars && (
				<>
					<PassageToolbar
						disabled={readOnly}
						editor={cmEditor}
						passage={passage}
						story={story}
						useCodeMirror={prefs.useCodeMirror}
					/>
					{prefs.useCodeMirror && storyFormatExtensionsEnabled && (
						<StoryFormatToolbar
							disabled={readOnly}
							editor={cmEditor}
							onExecCommand={handleExecCommand}
							story={story}
							storyFormat={storyFormat}
						/>
					)}
				</>
			)}
			{!disabled && (
				<PassageLockBanner
					lock={passageLock}
					onTakeOver={() => {
						handle?.claim();
						stealPassage(storyId, passageId);
					}}
				/>
			)}
			<ErrorBoundary>
				{handle && (
					<PassageText
						disabled={readOnly}
						handle={handle}
						onEditorChange={setCmEditor}
						passage={passage}
						story={story}
						storyFormat={storyFormat}
						storyFormatExtensionsDisabled={!storyFormatExtensionsEnabled}
					/>
				)}
			</ErrorBoundary>
			{parse.hasScene && (
				<SceneErrors
					errors={parse.errors}
					onApplyFix={readOnly ? undefined : handleApplyFix}
					onCreatePassage={readOnly ? undefined : handleCreatePassage}
					onGoToLine={line => {
						(cmEditor ?? handle?.doc)?.setCursor({ch: 0, line: line - 1});
						cmEditor?.focus();
					}}
				/>
			)}
		</div>
	);
};
