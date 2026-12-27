import * as React from 'react';
import {useNear} from '../../util/use-near';

/** A tile nobody has seen yet. Rows take their real height once drawn. */
const GUESS = 260;

export interface LazyTileProps {
	/** Its name: in the page even while the tile is not, so find-in-page and readers have it. */
	label: string;
	/** Something asked for this very tile: draw it wherever it is. */
	pinned?: boolean;
	/** Called only while the tile is near the view. */
	render: () => React.ReactNode;
}

/**
 * A place in the Library grid. The tile itself is there only near the view: a season's shared
 * collection has a thousand, each with its buttons, menus and a picture that plays.
 */
export const LazyTile: React.FC<LazyTileProps> = props => {
	const {label, pinned, render} = props;
	const ref = React.useRef<HTMLDivElement>(null);
	const height = React.useRef(GUESS);
	const dragging = React.useRef(false);
	const near = useNear(ref, had => {
		const el = ref.current;

		// In use: a tile taken away mid-drag ends the drag, one with an open card loses it.
		if (
			dragging.current ||
			el?.contains(document.activeElement) ||
			el?.querySelector('.card-button-card')
		) {
			return false;
		}

		height.current = had;
		return true;
	});
	const shown = near || !!pinned;

	return (
		<div
			className="sliders-tile-slot"
			onDragEnd={() => (dragging.current = false)}
			onDragStart={() => (dragging.current = true)}
			ref={ref}
			style={shown ? undefined : {height: height.current}}
		>
			{shown ? render() : <span className="sliders-tile-name">{label}</span>}
		</div>
	);
};
