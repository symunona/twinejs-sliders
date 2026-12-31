import * as React from 'react';
import {
	onPublicPageChange,
	PublicPage
} from '../../store/persistence/server/public-cover';
import {useNear} from '../../util/use-near';

export type LoadPublicPage = () => Promise<PublicPage | null | undefined>;

/**
 * The public page of the story on a tile, asked for when the tile comes near the view, for
 * another `rev`, and when a page was published here. Undefined: none, or not known yet.
 */
export function usePublicPage(
	ref: React.RefObject<Element>,
	onLoad?: LoadPublicPage,
	rev?: number
): PublicPage | undefined {
	const load = React.useRef(onLoad);
	const near = useNear(ref);
	const canLoad = !!onLoad;
	const [changes, setChanges] = React.useState(0);
	const [page, setPage] = React.useState<PublicPage | null>();

	load.current = onLoad;

	React.useEffect(
		() => onPublicPageChange(() => setChanges(count => count + 1)),
		[]
	);

	React.useEffect(() => {
		if (!near || !canLoad) {
			return;
		}

		let live = true;

		void load.current?.().then(next => {
			// Could not be read: what the tile said still stands.
			if (live && next !== undefined) {
				setPage(next);
			}
		});

		return () => {
			live = false;
		};
	}, [canLoad, changes, near, rev]);

	return (canLoad && page) || undefined;
}
