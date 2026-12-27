import * as React from 'react';

/** Kept ready this far outside the scrolled box, px: a row or two of tiles. */
const MARGIN = 500;

const watchers = new WeakMap<Element | Document, IntersectionObserver>();
const listeners = new WeakMap<
	Element,
	(near: boolean, height: number) => void
>();

/** The box `el` scrolls in. A margin only works on that one, not on the window behind it. */
function scrollerOf(el: Element): Element | null {
	for (
		let up = el.parentElement;
		up && up !== document.body;
		up = up.parentElement
	) {
		if (/auto|scroll/.test(getComputedStyle(up).overflowY)) {
			return up;
		}
	}

	return null;
}

/** One observer per scrolled box, however many tiles are in it. */
function watcherOf(root: Element | null): IntersectionObserver {
	const key = root ?? document;
	let watcher = watchers.get(key);

	if (!watcher) {
		watcher = new IntersectionObserver(
			entries =>
				entries.forEach(entry =>
					listeners.get(entry.target)?.(
						entry.isIntersecting,
						entry.boundingClientRect.height
					)
				),
			{root, rootMargin: `${MARGIN}px 0px`}
		);
		watchers.set(key, watcher);
	}

	return watcher;
}

/**
 * Is this element in view, or about to be? For long lists: draw what is near, skip the rest.
 * No IntersectionObserver (jsdom) = everything is near. `onLeave` is told the height it had and
 * can say no by returning `false`: it then stays near until it comes and goes again.
 */
export function useNear(
	ref: React.RefObject<Element>,
	onLeave?: (height: number) => boolean
): boolean {
	const watched = typeof IntersectionObserver !== 'undefined';
	const [near, setNear] = React.useState(!watched);
	const leave = React.useRef(onLeave);

	leave.current = onLeave;

	React.useEffect(() => {
		const el = ref.current;

		if (!watched || !el) {
			return;
		}

		const watcher = watcherOf(scrollerOf(el));

		listeners.set(el, (next, height) => {
			if (next || leave.current?.(height) !== false) {
				setNear(next);
			}
		});
		watcher.observe(el);

		return () => {
			listeners.delete(el);
			watcher.unobserve(el);
		};
	}, [ref, watched]);

	return near;
}
