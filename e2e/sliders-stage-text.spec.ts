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
