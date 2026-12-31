/**
 * The passages of the story under the beat list: a small picture and the name of each, the
 * one being played lit. A click goes there. Order and indent: `passage-tree.ts`.
 */

import {buildSceneIndex} from '@sliders/scene-index';
import {
	emptyStage,
	isExternalUrl,
	matchPassageName,
	type Stage
} from '@sliders/scene-types';
import {linksOf} from '@sliders/story-map';
import {undrawnLinks} from '../runtime/sliders/sole-way-out';
import type {TestStory} from '../runtime/sliders/test-hook';
import {passageRows, type PassageNode, type PassageRow} from './passage-tree';

/** Drawn a little before it scrolls into view. */
const MARGIN = '150px';
/** `src/util/sliders-manifest.ts`: data, not a passage. */
const MANIFEST_TAG = 'sliders-manifest';

/** What the page says about the story it holds. */
export function readStory(data: Element): {
	rows: PassageRow[];
	/** Passage name -> its scene when all beats are done. */
	pictures: Map<string, Stage>;
} {
	const passages = [...data.querySelectorAll('tw-passagedata')]
		.filter(
			el => !(el.getAttribute('tags') ?? '').split(' ').includes(MANIFEST_TAG)
		)
		.map(el => ({
			name: el.getAttribute('name') ?? '',
			pid: el.getAttribute('pid'),
			text: el.textContent ?? ''
		}));
	const names = passages.map(({name}) => name);
	const {scenes} = buildSceneIndex(passages);
	const passageOf = (target: string) =>
		isExternalUrl(target) ? undefined : matchPassageName(names, target);

	const nodes = passages.map(({name, text}): PassageNode => {
		const exits = linksOf({id: name, name, tags: [], text}).flatMap(
			target => passageOf(target) ?? []
		);
		const entry = scenes.get(name);
		const links = Object.fromEntries(
			Object.entries(entry?.scene.links ?? {}).map(([key, link]) => [key, link.to])
		);
		const on = new Set(
			entry
				? undrawnLinks(links, entry.scene, entry.states).flatMap(
						key => passageOf(links[key]) ?? []
				  )
				: []
		);

		return {exits, name, on: on.size === 1 ? [...on][0] : undefined};
	});
	// "Test from here" starts elsewhere; the story still begins where it begins.
	const pid =
		data.getAttribute('data-sliders-story-start') ??
		data.getAttribute('startnode');

	return {
		pictures: new Map(
			[...scenes].map(([name, {states}]) => [name, states[states.length - 1]])
		),
		rows: passageRows(nodes, passages.find(passage => passage.pid === pid)?.name)
	};
}

/** Only what stands still, and nothing to press: a reader's keys look for links on the page. */
export function stillPicture(stage: Stage): Stage {
	return {
		...emptyStage(),
		bg: stage.bg,
		camera: stage.camera,
		entities: Object.fromEntries(
			Object.entries(stage.entities).map(([id, entity]) => [
				id,
				{
					...entity,
					emit: undefined,
					link: undefined,
					motion: undefined,
					pulse: undefined,
					steps: undefined
				}
			])
		)
	};
}

interface Thumb {
	host: HTMLElement;
	name: string;
	seen: boolean;
	/** Takes the picture down again. */
	drop?: () => void;
}

export class PassageMap {
	readonly root = document.createElement('section');
	private list = document.createElement('ol');
	private rows = new Map<string, HTMLButtonElement>();
	private thumbs = new Map<Element, Thumb>();
	private pictures: Map<string, Stage>;
	private watcher?: IntersectionObserver;

	constructor(private story: TestStory, data: Element) {
		const {pictures, rows} = readStory(data);
		const title = document.createElement('h2');

		this.pictures = pictures;
		title.textContent = `Passages (${rows.length})`;
		this.root.className = 'sliders-map';
		this.root.setAttribute('aria-label', 'Passages');
		this.list.className = 'sliders-map__list';
		this.root.append(title, this.list);

		if (typeof IntersectionObserver !== 'undefined') {
			this.watcher = new IntersectionObserver(
				entries => entries.forEach(entry => this.look(entry)),
				{root: this.list, rootMargin: `${MARGIN} 0px`}
			);
		}

		for (const row of rows) {
			this.list.append(this.row(row));
		}

		window.addEventListener('state-change', event => {
			if ((event as CustomEvent<{name: string}>).detail.name === 'trail') {
				this.light();
			}
		});
	}

	private row({depth, loose, name}: PassageRow): HTMLElement {
		const item = document.createElement('li');
		const button = document.createElement('button');
		const host = document.createElement('span');
		const words = document.createElement('span');

		item.style.setProperty('--depth', String(depth));
		item.toggleAttribute('data-side', depth > 0);
		button.type = 'button';
		button.className = 'sliders-map__passage';
		button.title = loose ? `${name}: no link leads here` : `Go to ${name}`;
		button.toggleAttribute('data-loose', loose === true);
		button.addEventListener('click', () => this.story.go(name));
		host.className = 'sliders-map__picture';
		host.setAttribute('aria-hidden', 'true');
		words.className = 'sliders-map__name';
		words.textContent = name;
		button.append(host, words);
		item.append(button);
		this.rows.set(name, button);

		if (this.pictures.has(name)) {
			this.thumbs.set(host, {host, name, seen: false});
			this.watcher?.observe(host);
		}

		return item;
	}

	/** Pictures only for what is in view: a story can have hundreds, each with its GIFs. */
	private look({isIntersecting, target}: IntersectionObserverEntry): void {
		const thumb = this.thumbs.get(target);

		if (!thumb || thumb.seen === isIntersecting) {
			return;
		}

		thumb.seen = isIntersecting;

		if (isIntersecting) {
			void this.draw(thumb);
		} else {
			thumb.drop?.();
			thumb.drop = undefined;
		}
	}

	private async draw(thumb: Thumb): Promise<void> {
		// Not before the preloader got there by itself: asking for art moves it to the front.
		await this.story.artOf(thumb.name);

		if (thumb.seen && !thumb.drop) {
			thumb.drop = this.story.draw(
				thumb.host,
				stillPicture(this.pictures.get(thumb.name)!)
			);
		}
	}

	/** Light the passage being played and bring it into view. */
	light(): void {
		const row = this.rows.get(this.story.current() ?? '');

		for (const other of this.rows.values()) {
			if (other !== row) {
				other.removeAttribute('aria-current');
			}
		}

		if (!row || row.hasAttribute('aria-current')) {
			return;
		}

		row.setAttribute('aria-current', 'page');

		// By hand: `scrollIntoView` would scroll the page behind as well.
		const view = this.list.getBoundingClientRect();
		const at = row.getBoundingClientRect();

		// One row of what comes before and after stays in view.
		if (at.top - at.height < view.top) {
			this.list.scrollTop += at.top - at.height - view.top;
		} else if (at.bottom + at.height > view.bottom) {
			this.list.scrollTop += at.bottom + at.height - view.bottom;
		}
	}
}
