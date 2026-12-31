/**
 * The story's passages as an indented list: the way through it top to bottom, side ways
 * under the passage they leave from.
 *
 * Pure: names and exits in, rows out. `passage-map.ts` draws them.
 */

export interface PassageNode {
	name: string;
	/** Passages it leads to, as they are called, in the order written. */
	exits: string[];
	/** The exit a click on the stage takes, when it is not a choice. */
	on?: string;
}

export interface PassageRow {
	name: string;
	/** 0 = main way, 1 = a side way off it, and so on. */
	depth: number;
	/** No link leads there. */
	loose?: boolean;
}

/**
 * The main way is walked to its end FIRST, then the side ways are hung on it. So a HELP page
 * that leads back into the story sits under the passage with the HELP button, and the story
 * goes on below it; and a passage many others link to sits under the first of them.
 */
export function passageRows(
	nodes: PassageNode[],
	start: string | undefined
): PassageRow[] {
	const byName = new Map(nodes.map(node => [node.name, node]));
	const placed = new Set<string>();
	const rows: PassageRow[] = [];

	const open = (name: string) =>
		(byName.get(name)?.exits ?? []).filter(
			exit => byName.has(exit) && !placed.has(exit)
		);

	/** How many passages not placed yet lie that way. */
	function reach(from: string): number {
		const seen = new Set([from]);

		// A Set hands out what is added while it is walked.
		for (const name of seen) {
			open(name).forEach(exit => seen.add(exit));
		}

		return seen.size;
	}

	function next(name: string): string | undefined {
		const exits = open(name);
		const on = byName.get(name)?.on;

		if (on !== undefined) {
			// Been there: this way has joined another one. What else it links to is a side way.
			return exits.includes(on) ? on : undefined;
		}

		// A choice: the way with the most story behind it, the first written in a tie.
		let best: string | undefined;
		let most = 0;

		for (const exit of exits) {
			const size = exits.length > 1 ? reach(exit) : 1;

			if (size > most) {
				best = exit;
				most = size;
			}
		}

		return best;
	}

	function walk(from: string, depth: number, loose?: boolean): void {
		const way: string[] = [];

		for (let at: string | undefined = from; at !== undefined; at = next(at)) {
			way.push(at);
			placed.add(at);
		}

		for (const name of way) {
			rows.push(loose ? {depth, loose, name} : {depth, name});

			// One at a time: a side way may take the next one along.
			for (let [side] = open(name); side !== undefined; [side] = open(name)) {
				walk(side, depth + 1, loose);
			}
		}
	}

	if (start !== undefined && byName.has(start)) {
		walk(start, 0);
	}

	// Those nothing leads to first: they may lead to the others.
	const linked = new Set(
		nodes.flatMap(({exits, name}) => exits.filter(exit => exit !== name))
	);

	for (const {name} of [
		...nodes.filter(node => !linked.has(node.name)),
		...nodes
	]) {
		if (!placed.has(name)) {
			walk(name, 0, true);
		}
	}

	return rows;
}
