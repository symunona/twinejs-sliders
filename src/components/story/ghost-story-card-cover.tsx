import * as React from 'react';
import {useNear} from '../../util/use-near';
import './story-card-picture.css';

export interface GhostStoryCardCoverProps {
	/** Asked when the card comes near the view, and again for another `rev`. */
	onLoad: () => Promise<string | undefined>;
	rev: number;
}

/** The cover of a story that is only on the server. Without one: nothing, no gap. */
export const GhostStoryCardCover: React.FC<GhostStoryCardCoverProps> = ({
	onLoad,
	rev
}) => {
	const ref = React.useRef<HTMLDivElement>(null);
	const load = React.useRef(onLoad);
	const near = useNear(ref);
	const [cover, setCover] = React.useState<string>();
	const [broken, setBroken] = React.useState<string>();
	const showCover = !!cover && cover !== broken;

	load.current = onLoad;

	React.useEffect(() => {
		if (!near) {
			return;
		}

		let live = true;

		void load.current().then(next => live && setCover(next));

		return () => {
			live = false;
		};
	}, [near, rev]);

	return (
		<div
			className={
				showCover ? 'story-card-picture cover' : 'ghost-story-card-no-cover'
			}
			ref={ref}
		>
			{showCover && (
				<img
					alt=""
					data-testid="ghost-story-card-cover"
					decoding="async"
					draggable={false}
					onError={() => setBroken(cover)}
					src={cover}
				/>
			)}
		</div>
	);
};
