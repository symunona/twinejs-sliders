import * as React from 'react';
import {useTranslation} from 'react-i18next';
import {Color} from '../../util/color';
import {sortTagsForDisplay} from '../../util/tag-filter';
import {TagButton} from '../tag';
import './story-card-tags.css';

/** How many tags a card shows before it folds the rest. */
const SHOWN = 4;

export interface StoryCardTagsProps {
	colors: Record<string, Color>;
	onChangeColor: (name: string, color: Color) => void;
	onRemove: (name: string) => void;
	tags: string[];
}

export const StoryCardTags: React.FC<StoryCardTagsProps> = props => {
	const {colors, onChangeColor, onRemove, tags} = props;
	const [open, setOpen] = React.useState(false);
	const {t} = useTranslation();

	if (tags.length === 0) {
		return null;
	}

	const sorted = sortTagsForDisplay(tags);
	// Folding a single tag would trade it for a button of the same size.
	const folds = sorted.length > SHOWN + 1;

	return (
		<div className="story-card-tags">
			{(folds && !open ? sorted.slice(0, SHOWN) : sorted).map(tag => (
				<TagButton
					color={colors[tag]}
					key={tag}
					name={tag}
					onChangeColor={color => onChangeColor(tag, color)}
					onRemove={() => onRemove(tag)}
				/>
			))}
			{folds && (
				<button
					aria-expanded={open}
					className="story-card-tags-more"
					onClick={event => {
						// Not a press on the card behind it.
						event.stopPropagation();
						setOpen(!open);
					}}
					type="button"
				>
					{open
						? t('components.storyCard.fewerTags')
						: t('components.storyCard.moreTags', {
								count: sorted.length - SHOWN
							})}
				</button>
			)}
		</div>
	);
};
