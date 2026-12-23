import {BUBBLE_ENTERS} from '@sliders/scene-types';

/**
 * The `enter:` list for a `TextSelect`: an empty option that writes nothing, then every
 * entrance. `appear` and `none` say what they do: the two words alone do not tell them apart.
 */
export function bubbleEnterOptions(options: {
	emptyLabel: string;
	emptyValue: string;
	t: (key: string) => string;
}): {label: string; value: string}[] {
	const {emptyLabel, emptyValue, t} = options;

	return [
		{label: emptyLabel, value: emptyValue},
		...BUBBLE_ENTERS.map(enter => ({
			label:
				enter === 'appear' || enter === 'none'
					? t(`components.bubbleEnter.${enter}`)
					: enter,
			value: enter
		}))
	];
}
