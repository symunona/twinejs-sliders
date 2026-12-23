import debounce from 'lodash/debounce';
import * as React from 'react';
import {useTranslation} from 'react-i18next';
import './story-search-box.css';

/** Typing pauses this long before the cards are filtered: each pass redraws all of them. */
const DELAY = 120;

export interface StorySearchBoxProps {
	onChange: (value: string) => void;
	/** What the list is filtered by. Setting it to `''` from outside empties the box. */
	value: string;
}

export const StorySearchBox: React.FC<StorySearchBoxProps> = props => {
	const {onChange, value} = props;
	const [text, setText] = React.useState(value);
	const {t} = useTranslation();
	const onChangeRef = React.useRef(onChange);

	onChangeRef.current = onChange;

	const report = React.useMemo(
		() => debounce((next: string) => onChangeRef.current(next), DELAY),
		[]
	);

	React.useEffect(() => () => report.cancel(), [report]);
	React.useEffect(() => {
		if (value === '') {
			report.cancel();
			setText('');
		}
	}, [report, value]);

	function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
		setText(event.target.value);
		report(event.target.value);

		if (event.target.value === '') {
			report.flush();
		}
	}

	return (
		<input
			aria-label={t('routes.storyList.search.label')}
			className="story-search-box"
			onChange={handleChange}
			placeholder={t('routes.storyList.search.placeholder')}
			type="search"
			value={text}
		/>
	);
};
