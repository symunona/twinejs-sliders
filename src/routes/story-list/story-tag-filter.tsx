import {IconChevronDown, IconX} from '@tabler/icons';
import classNames from 'classnames';
import * as React from 'react';
import {useTranslation} from 'react-i18next';
import {IconButton} from '../../components/control/icon-button';
import {MenuButton} from '../../components/control/menu-button';
import {usePrefsContext} from '../../store/prefs';
import {TagCount, tagFilterOptions} from '../../util/tag-filter';
import './story-tag-filter.css';

/** Plain tags shown as chips. The rest go into a menu. */
const CHIPS = 12;

export interface StoryTagFilterProps {
	/** The tags of every story the list could show, one array per story. */
	tagLists: string[][];
}

/** Tag chips above the story cards. Same filter as View > Show Tags. */
export const StoryTagFilter: React.FC<StoryTagFilterProps> = ({tagLists}) => {
	const {dispatch, prefs} = usePrefsContext();
	const {t} = useTranslation();
	const filter = prefs.storyListTagFilter;
	const {namespaces, plain} = React.useMemo(
		() => tagFilterOptions(tagLists, filter),
		[filter, tagLists]
	);

	if (plain.length === 0 && namespaces.length === 0) {
		return null;
	}

	function setFilter(value: string[]) {
		dispatch({name: 'storyListTagFilter', type: 'update', value});
	}

	function toggle(tag: string) {
		setFilter(
			filter.includes(tag)
				? filter.filter(other => other !== tag)
				: [...filter, tag]
		);
	}

	function menu(label: string, tags: TagCount[]) {
		const picked = tags.filter(({tag}) => filter.includes(tag)).length;

		return (
			<span
				className={classNames('story-tag-filter-menu', {selected: picked > 0})}
				key={label}
			>
				<MenuButton
					icon={<IconChevronDown />}
					iconPosition="end"
					items={tags.map(({count, tag}) => ({
						checkable: true,
						checked: filter.includes(tag),
						label: `${tag} (${count})`,
						onClick: () => toggle(tag)
					}))}
					label={picked > 0 ? `${label} (${picked})` : label}
					placement="bottom-start"
				/>
			</span>
		);
	}

	// A picked tag never hides in the menu.
	const chips = plain.filter(
		({tag}, index) => index < CHIPS || filter.includes(tag)
	);
	const rest = plain.filter(item => !chips.includes(item));

	return (
		<div
			aria-label={t('routes.storyList.tagFilter.label')}
			className="story-tag-filter"
			data-testid="story-tag-filter"
			role="group"
		>
			{chips.map(({count, tag}) => (
				<button
					aria-pressed={filter.includes(tag)}
					className={classNames(
						'story-tag-filter-chip',
						`color-${prefs.storyTagColors[tag]}`
					)}
					key={tag}
					onClick={() => toggle(tag)}
					type="button"
				>
					<span className="story-tag-filter-name">{tag}</span>
					<span className="story-tag-filter-count">{count}</span>
				</button>
			))}
			{rest.length > 0 &&
				menu(t('routes.storyList.tagFilter.more', {count: rest.length}), rest)}
			{namespaces.map(({name, tags}) => menu(name, tags))}
			{filter.length > 0 && (
				<IconButton
					icon={<IconX />}
					label={t('routes.storyList.tagFilter.clear')}
					onClick={() => setFilter([])}
				/>
			)}
		</div>
	);
};
