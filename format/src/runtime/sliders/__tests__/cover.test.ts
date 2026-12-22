import {FADE_MS, MIN_SHOWN_MS, PAINT_GRACE_MS, coverShown, coverUp, removeCover} from '../cover';

function mount(at?: number): HTMLElement {
	document.body.innerHTML = '<div class="sliders-cover"><img></div>';

	const cover = document.querySelector<HTMLElement>('.sliders-cover')!;

	if (at !== undefined) {
		cover.dataset.at = String(at);
	}

	return cover;
}

function reducedMotion(matches: boolean) {
	window.matchMedia = (() => ({matches})) as unknown as typeof window.matchMedia;
}

async function settled(promise: Promise<void>): Promise<boolean> {
	let done = false;

	void promise.then(() => (done = true));

	for (let i = 0; i < 8; i++) {
		await Promise.resolve();
	}

	return done;
}

beforeEach(() => {
	jest.useFakeTimers();
	jest.spyOn(performance, 'now').mockReturnValue(5000);
	reducedMotion(false);
	document.body.innerHTML = '';
});

afterEach(() => {
	jest.useRealTimers();
	jest.restoreAllMocks();
});

it('waits for nothing without a cover, or one that never painted', async () => {
	expect(await settled(coverShown(0))).toBe(true);
	mount();
	expect(await settled(coverShown(0))).toBe(true);
	removeCover();
	expect(document.querySelector('.sliders-cover')).toBeNull();
});

it('holds a cover painted just now, not one that was up long enough', async () => {
	mount(5000 - MIN_SHOWN_MS);
	expect(await settled(coverShown(0))).toBe(true);

	mount(4900);

	const shown = coverShown(0);

	expect(await settled(shown)).toBe(false);
	jest.advanceTimersByTime(MIN_SHOWN_MS - 100);
	expect(await settled(shown)).toBe(true);
});

it('gives an undecoded cover a short grace from the start of the player', async () => {
	const cover = mount();
	const shown = coverShown(5000);

	expect(await settled(shown)).toBe(false);
	cover.dataset.at = '5000';
	cover.querySelector('img')!.dispatchEvent(new Event('load'));
	expect(await settled(shown)).toBe(false);
	jest.advanceTimersByTime(MIN_SHOWN_MS);
	expect(await settled(shown)).toBe(true);

	mount();

	const never = coverShown(5000);

	expect(await settled(never)).toBe(false);
	jest.advanceTimersByTime(PAINT_GRACE_MS);
	expect(await settled(never)).toBe(true);
});

it('fades a painted cover out, then removes it', () => {
	const cover = mount(1);

	removeCover();
	expect(cover.classList.contains('sliders-cover--out')).toBe(true);
	expect(cover.isConnected).toBe(true);
	jest.advanceTimersByTime(FADE_MS);
	expect(cover.isConnected).toBe(false);
});

it('is up until it is gone', () => {
	expect(coverUp()).toBe(false);
	mount();
	expect(coverUp()).toBe(true);
	removeCover();
	expect(coverUp()).toBe(false);
});

it('cuts under reduced motion', () => {
	const cover = mount(1);

	reducedMotion(true);
	removeCover();
	expect(cover.isConnected).toBe(false);
});
