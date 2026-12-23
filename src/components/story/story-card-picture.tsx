import classNames from 'classnames';
import * as React from 'react';
import {useStoryCover} from '../../store/asset-library/use-story-cover';
import type {Story} from '../../store/stories';
import './story-card-picture.css';
import {StoryPreview} from './story-preview';

export interface StoryCardPictureProps {
	story: Story;
}

/** A card's picture: the story's cover, or the small generated preview without one. */
export const StoryCardPicture: React.FC<StoryCardPictureProps> = ({story}) => {
	const cover = useStoryCover(story);
	const [broken, setBroken] = React.useState<string>();
	const showCover = !!cover && cover !== broken;

	return (
		<div className={classNames('story-card-picture', {cover: showCover})}>
			{showCover ? (
				<img
					alt=""
					data-testid="story-card-cover"
					decoding="async"
					draggable={false}
					onError={() => setBroken(cover)}
					src={cover}
				/>
			) : (
				<StoryPreview story={story} />
			)}
		</div>
	);
};
