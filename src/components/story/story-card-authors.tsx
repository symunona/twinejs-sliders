import * as React from 'react';
import {useTranslation} from 'react-i18next';

export interface StoryCardAuthorsProps {
	createdBy?: string;
	lastEditedBy?: string;
}

/** The server writes `unknown` for a client that gave no name. That is not an author. */
function known(name?: string): string | undefined {
	const trimmed = name?.trim();

	return trimmed && trimmed.toLowerCase() !== 'unknown' ? trimmed : undefined;
}

/**
 * Who made the story and who touched it last, for a card's summary. Both names come from
 * the server index, so a story that was never synced draws nothing.
 */
export const StoryCardAuthors: React.FC<StoryCardAuthorsProps> = props => {
	const createdBy = known(props.createdBy);
	const lastEditedBy = known(props.lastEditedBy);
	const {t} = useTranslation();

	return (
		<>
			{createdBy && (
				<span data-testid="story-card-created-by">
					{t('components.storyCard.createdBy', {name: createdBy})}
				</span>
			)}
			{lastEditedBy && (
				<span data-testid="story-card-last-edited-by">
					{t('components.storyCard.lastEditedBy', {name: lastEditedBy})}
				</span>
			)}
		</>
	);
};
