import {expect, test} from '@playwright/test';
import {
	closeDialogs,
	createStory,
	openPassage,
	setPassageText,
	setStoryFormat,
	showScenePreview
} from './sliders-helpers';

/**
 * Adding words without styling anything: a new line of a speaker looks like their last one,
 * and text goes on the stage from the same menu, edited in the panel.
 */

const SCENE = `[scene]
beats:
  - dr-ana: {say: "Hello there.", as: comms, bubble: {name: DR. ANA}}
  - box: ""
`;

test('new bubble keeps the speaker look, text lands on the stage', async ({page}) => {
	test.setTimeout(120000);
	await page.setViewportSize({width: 1500, height: 1000});
	await createStory(page, 'Stage Text ' + Date.now());
	await setStoryFormat(page, 'Sliders');
	await closeDialogs(page);
	await openPassage(page, 'Untitled Passage');
	await setPassageText(page, SCENE);
	await showScenePreview(page);

	const text = () =>
		page
			.locator('.CodeMirror')
			.first()
			.evaluate((el: any) => el.CodeMirror.getValue() as string);
	const add = page.getByRole('button', {name: 'Add a beat after this one'});

	await add.click();
	await page.getByRole('menuitem', {name: 'dr-ana'}).or(page.getByRole('button', {name: 'dr-ana', exact: true})).first().click();
	await expect.poll(async () => (await text()).match(/as: comms/g)?.length).toBe(2);
	// The words box is focused already: just type.
	await page.keyboard.type('Second line.');
	await expect(page.locator('.sliders-bubble-tab').first()).toHaveText('DR. ANA');

	await add.click();
	await page.getByText('Text on the stage', {exact: true}).click();
	await expect.poll(text).toContain('say: Text');

	const words = page.getByRole('textbox', {name: 'Words'});

	await words.fill('NO\nENTRY');
	await words.blur();
	await expect.poll(text).toContain('say: "NO\\nENTRY"');
	await expect(page.locator('.sliders-text-plate')).toContainText('ENTRY');
});

test('the counter of a full comms panel stays off the words', async ({page}) => {
	test.setTimeout(120000);
	await page.setViewportSize({width: 1500, height: 1000});
	await createStory(page, 'Comms Counter ' + Date.now());
	await setStoryFormat(page, 'Sliders');
	await closeDialogs(page);
	await openPassage(page, 'Untitled Passage');

	// RR1-E26 slide 5: four full lines, the last one runs to the right edge.
	const words =
		'Despite all that, we need to carry at least 5 of these ENERGY CRYSTALS from the back of the TREESHIP to the charging station as carefully as possible without touching or looking at them directly! Sounds tricky, doesn’t it? Think you’ll manage to think of a solution for this problem?';
	const line = `{say: "${words}", as: comms, bubble: {at: [0.526, 0.813], w: 0.685, enter: appear}}`;

	await setPassageText(page, `[scene]\nbeats:\n  - dr-ana: ${line}\n  - dr-ana: {say: Good luck!, as: comms}\n`);
	await showScenePreview(page);
	await page.getByRole('button', {name: 'Next beat'}).click();

	const counter = page.locator('.sliders-bubble-page').first();

	await expect(counter).toHaveText(/^\d\/2$/);
	await expect
		.poll(() =>
			counter.evaluate(el => {
				const range = document.createRange();

				range.selectNodeContents(el.parentElement!.querySelector('.sliders-bubble-body')!);
				return el.getBoundingClientRect().top - range.getBoundingClientRect().bottom;
			})
		)
		.toBeGreaterThanOrEqual(-1);
});
