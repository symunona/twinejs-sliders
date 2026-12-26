import classNames from 'classnames';
import * as React from 'react';
import {useTranslation} from 'react-i18next';
import {StoryProblem, storyProblems} from '../../util/story-problems';
import './story-problems.css';

export interface StoryProblemsProps {
	/** Open from the start. */
	defaultOpen?: boolean;
	/** Gets the story's `problems` on the first click, for one that is not here yet. */
	onLoad?: () => Promise<unknown>;
	/** `story.problems`, as it is. */
	problems?: unknown;
}

/** A red (or orange) button that says how many problems, and what they are when clicked. */
export const StoryProblems: React.FC<StoryProblemsProps> = props => {
	const {defaultOpen = false, onLoad} = props;
	const [open, setOpen] = React.useState(defaultOpen);
	const [loaded, setLoaded] = React.useState<StoryProblem[]>();
	const [failed, setFailed] = React.useState(false);
	const mounted = React.useRef(true);
	const {t} = useTranslation();
	const problems = loaded ?? storyProblems(props.problems);

	React.useEffect(() => {
		mounted.current = true;

		return () => {
			mounted.current = false;
		};
	}, []);

	if (problems.length === 0 && !onLoad) {
		return null;
	}

	async function handleClick(event: React.MouseEvent) {
		// Not a press on the card behind it.
		event.stopPropagation();
		setOpen(!open);

		if (open || loaded || !onLoad) {
			return;
		}

		setFailed(false);

		try {
			const got = storyProblems(await onLoad());

			if (mounted.current) {
				setLoaded(got);
			}
		} catch {
			if (mounted.current) {
				setFailed(true);
			}
		}
	}

	return (
		<div className="story-problems">
			<button
				aria-expanded={open}
				className={classNames('story-problems-toggle', {
					red: onLoad || problems[0]?.level === 'red'
				})}
				onClick={handleClick}
				onDoubleClick={event => event.stopPropagation()}
				type="button"
			>
				{problems.length > 0
					? t('components.storyProblems.count', {count: problems.length})
					: t('components.storyProblems.some')}
			</button>
			{open && failed && (
				<p role="alert">{t('components.storyProblems.loadFailed')}</p>
			)}
			{open && loaded?.length === 0 && (
				<p role="status">{t('components.storyProblems.none')}</p>
			)}
			{open && problems.length > 0 && (
				<ul
					className="story-problems-list"
					onClick={event => event.stopPropagation()}
					onDoubleClick={event => event.stopPropagation()}
				>
					{problems.map(({level, text}) => (
						<li className={level} key={text}>
							{text}
						</li>
					))}
				</ul>
			)}
		</div>
	);
};
