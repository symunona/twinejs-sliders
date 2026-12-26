import * as React from 'react';
import {useTranslation} from 'react-i18next';
import {CheckboxButton} from '../../components/control/checkbox-button';
import {TextInput} from '../../components/control/text-input';
import {ButtonBar} from '../../components/container/button-bar';
import {CardContent} from '../../components/container/card';
import {DialogCard} from '../../components/container/dialog-card';
import {StoryProblems} from '../../components/story/story-problems';
import {useStoryProblems} from '../../components/story/use-story-problems';
import {StoryFormatSelect} from '../../components/story-format/story-format-select';
import {storyWithId, updateStory, useStoriesContext} from '../../store/stories';
import {
	formatWithId,
	formatWithNameAndVersion,
	useStoryFormatsContext
} from '../../store/story-formats';
import {useServerSyncContext} from '../../store/persistence/server';
import {groupName, groupsInUse} from '../../util/story-group';
import {FormatLoader} from '../../store/format-loader';
import {DialogComponentProps} from '../dialogs.types';
import {StoryDetailsDialogStats} from './story-stats';

export interface StoryDetailsDialogProps extends DialogComponentProps {
	storyId: string;
}

export const StoryDetailsDialog: React.FC<StoryDetailsDialogProps> = props => {
	const {storyId, ...other} = props;
	const {dispatch, stories} = useStoriesContext();
	const {formats} = useStoryFormatsContext();
	const story = storyWithId(stories, storyId);
	const problems = useStoryProblems(story);
	const {t} = useTranslation();
	const {index} = useServerSyncContext();
	const group = groupName(story.group);
	const [groupText, setGroupText] = React.useState(group);
	const groups = React.useMemo(
		() => groupsInUse(stories, index),
		[index, stories]
	);

	React.useEffect(() => setGroupText(group), [group]);

	// On leaving the field, not per letter: every letter would be a group of its own.
	function saveGroup() {
		const next = groupName(groupText);

		setGroupText(next);

		if (next !== group) {
			dispatch(updateStory(stories, story, {group: next}));
		}
	}

	function handleFormatChange(event: React.ChangeEvent<HTMLSelectElement>) {
		const newFormat = formatWithId(formats, event.target.value);

		dispatch(
			updateStory(stories, story, {
				storyFormat: newFormat.name,
				storyFormatVersion: newFormat.version
			})
		);
	}

	return (
		<DialogCard
			{...other}
			className="story-details-dialog"
			fixedSize
			headerLabel={story.name}
		>
			<StoryProblems defaultOpen problems={problems} />
			<div className="story-format">
				<FormatLoader block={false} />
				<StoryFormatSelect
					formats={formats}
					onChange={handleFormatChange}
					selectedFormat={formatWithNameAndVersion(
						formats,
						story.storyFormat,
						story.storyFormatVersion
					)}
				>
					{t('common.storyFormat')}
				</StoryFormatSelect>
				<a
					href="https://twinery.org/2storyformats"
					target="_blank"
					rel="noreferrer"
				>
					{t('dialogs.storyDetails.storyFormatExplanation')}
				</a>
			</div>
			<div className="story-group">
				<TextInput
					list={`story-group-list-${storyId}`}
					onBlur={saveGroup}
					onChange={event => setGroupText(event.target.value)}
					onKeyDown={event => {
						if (event.key === 'Enter') {
							saveGroup();
						}
					}}
					value={groupText}
				>
					{t('dialogs.storyDetails.group')}
				</TextInput>
				<datalist id={`story-group-list-${storyId}`}>
					{groups.map(name => (
						<option key={name} value={name} />
					))}
				</datalist>
			</div>
			<ButtonBar>
				<CheckboxButton
					label={t('dialogs.storyDetails.snapToGrid')}
					onChange={value =>
						dispatch(updateStory(stories, story, {snapToGrid: value}))
					}
					value={story.snapToGrid}
				/>
			</ButtonBar>
			<CardContent>
				{!other.collapsed && <StoryDetailsDialogStats story={story} />}
			</CardContent>
		</DialogCard>
	);
};
