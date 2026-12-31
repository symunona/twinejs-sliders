import * as React from 'react';
import './story-card-picture.css';

/** The cover of a story that is only on the server. Without one: nothing, no gap. */
export const GhostStoryCardCover: React.FC<{url?: string}> = ({url}) => {
	const [broken, setBroken] = React.useState<string>();

	if (!url || url === broken) {
		return null;
	}

	return (
		<div className="story-card-picture cover">
			<img
				alt=""
				data-testid="ghost-story-card-cover"
				decoding="async"
				draggable={false}
				onError={() => setBroken(url)}
				src={url}
			/>
		</div>
	);
};
