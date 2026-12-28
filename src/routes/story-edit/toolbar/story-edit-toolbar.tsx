import * as React from 'react';
import {useTranslation} from 'react-i18next';
import {RouteToolbar} from '../../../components/route-toolbar';
import {TranslationsDialog, useDialogsContext} from '../../../dialogs';
import {
	AppActions,
	BuildActions,
	SyncActions,
	SyncStatus
} from '../../../route-actions';
import {Story} from '../../../store/stories';
import {Point} from '../../../util/geometry';
import {BuildInfo} from './build-info';
import {PassageActions} from './passage/passage-actions';
import {StoryActions} from './story/story-actions';
import {useOpenSlidersAssets} from './story/sliders-assets-button';
import {StoryPresence} from './story-presence';
import {VoiceModeButton} from './voice-mode-button';
import {UndoRedoButtons} from './undo-redo-buttons';
import {ZoomButtons} from './zoom-buttons';

export interface StoryEditToolbarProps {
	getCenter: () => Point;
	onOpenFuzzyFinder: () => void;
	/** Handed to voice mode, whose `goto` has to scroll the map to a passage. */
	setCenter: (point: Point) => void;
	story: Story;
}

export const StoryEditToolbar: React.FC<StoryEditToolbarProps> = props => {
	const {getCenter, onOpenFuzzyFinder, setCenter, story} = props;
	const {t} = useTranslation();
	const openAssets = useOpenSlidersAssets();
	const {dispatch: dialogsDispatch} = useDialogsContext();

	return (
		<RouteToolbar
			leadingControls={<SyncStatus story={story} />}
			pinnedControls={
				<>
					<VoiceModeButton
						getCenter={getCenter}
						setCenter={setCenter}
						story={story}
					/>
					<ZoomButtons story={story} />
					<UndoRedoButtons />
				</>
			}
			statusControls={<StoryPresence storyId={story.id} />}
			trailingControls={<BuildInfo />}
			tabs={{
				[t('common.passage')]: (
					<PassageActions
						getCenter={getCenter}
						onOpenFuzzyFinder={onOpenFuzzyFinder}
						story={story}
					/>
				),
				[t('common.story')]: <StoryActions story={story} />,
				[t('common.build')]: <BuildActions story={story} />,
				[t('common.appName')]: <AppActions />,
				// The hotkey is registered by the Story tab's SlidersAssetsButton.
				[t('routes.storyEdit.toolbar.slidersAssets')]: {
					commandId: 'sliders.assets',
					onClick: openAssets
				},
				[t('dialogs.translations.title')]: {
					onClick: () =>
						dialogsDispatch({
							type: 'addDialog',
							component: TranslationsDialog,
							maximized: true,
							props: {storyId: story.id}
						})
				},
				[t('common.sync')]: <SyncActions story={story} />
			}}
		/>
	);
};
