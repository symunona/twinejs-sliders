import * as React from 'react';
import {useTranslation} from 'react-i18next';
import type {PublicPage} from '../../store/persistence/server/public-cover';
import {formatRelativeTime} from '../../util/relative-time';
import './story-card-published.css';

/** Says the story has a public page, and since when if the page knows. */
export const StoryCardPublished: React.FC<{page: PublicPage}> = ({page}) => {
	const {t} = useTranslation();

	return (
		<div className="story-card-published" data-testid="story-card-published">
			{page.publishedAt
				? t('components.storyCard.publishedAt', {
						time: formatRelativeTime(page.publishedAt)
					})
				: t('components.storyCard.published')}
		</div>
	);
};
