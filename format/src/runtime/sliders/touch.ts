/** Fingers only: nothing to press Tab on, so the player shows a button instead. */
export function touchOnly(): boolean {
	return (
		window.matchMedia?.('not all and (any-pointer: fine)').matches ?? false
	);
}
