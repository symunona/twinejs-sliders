import {IconCheck, IconFolder, IconFolderOff} from '@tabler/icons';
import * as React from 'react';
import {useTranslation} from 'react-i18next';
import {ButtonBar} from '../../../../components/container/button-bar';
import {CardContent} from '../../../../components/container/card';
import {CardButton} from '../../../../components/control/card-button';
import {IconButton} from '../../../../components/control/icon-button';
import {TextInput} from '../../../../components/control/text-input';
import {useCommand} from '../../../../hotkeys';
import {useServerSyncContext} from '../../../../store/persistence/server';
import {Story, updateStory, useStoriesContext} from '../../../../store/stories';
import {groupName, groupsInUse} from '../../../../util/story-group';
import './group-story-button.css';

export interface GroupStoryButtonProps {
	story?: Story;
}

export const GroupStoryButton: React.FC<GroupStoryButtonProps> = ({story}) => {
	const {dispatch, stories} = useStoriesContext();
	const {index} = useServerSyncContext();
	const [open, setOpen] = React.useState(false);
	const [newName, setNewName] = React.useState('');
	const {t} = useTranslation();
	const current = groupName(story?.group);
	const groups = React.useMemo(
		() => (open ? groupsInUse(stories, index) : []),
		[index, open, stories]
	);

	function handleChangeOpen(value: boolean) {
		setNewName(current);
		setOpen(value);
	}

	useCommand({
		enabled: !!story,
		id: 'story.group',
		label: t('hotkeys.commands.story.group'),
		run: () => handleChangeOpen(true),
		scope: 'story-list'
	});

	function setGroup(value: string) {
		const group = groupName(value);

		if (story && group !== current) {
			dispatch(updateStory(stories, story, {group}));
		}

		setOpen(false);
	}

	return (
		<span className="group-story-button">
			<CardButton
				ariaLabel={t('routes.storyList.toolbar.group.button')}
				commandId="story.group"
				disabled={!story}
				icon={<IconFolder />}
				label={t('routes.storyList.toolbar.group.button')}
				onChangeOpen={handleChangeOpen}
				open={open}
			>
				<form
					onSubmit={event => {
						event.preventDefault();
						setGroup(newName);
					}}
				>
					<CardContent>
						<TextInput
							onChange={event => setNewName(event.target.value)}
							orientation="vertical"
							value={newName}
						>
							{t('routes.storyList.toolbar.group.prompt')}
						</TextInput>
						{groups.length > 0 && (
							<div
								aria-label={t('routes.storyList.toolbar.group.existing')}
								className="group-story-button-groups"
								role="group"
							>
								{groups.map(group => (
									<IconButton
										ariaChecked={group === current}
										icon={group === current ? <IconCheck /> : <IconFolder />}
										key={group}
										label={group}
										onClick={() => setGroup(group)}
										role="checkbox"
									/>
								))}
							</div>
						)}
					</CardContent>
					<ButtonBar>
						<IconButton
							buttonType="submit"
							icon={<IconCheck />}
							label={t('common.ok')}
							variant="primary"
						/>
						<IconButton
							disabled={!current}
							icon={<IconFolderOff />}
							label={t('routes.storyList.toolbar.group.clear')}
							onClick={() => setGroup('')}
						/>
					</ButtonBar>
				</form>
			</CardButton>
		</span>
	);
};
