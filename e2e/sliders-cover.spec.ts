import {expect, test} from '@playwright/test';
import {closeDialogs, createStory, setStoryFormat} from './sliders-helpers';

test('picks a cover in Defaults, plays under it, clears it', async ({
	context,
	page
}) => {
	await createStory(page, 'Cover Story');
	await setStoryFormat(page, 'Sliders');
	await closeDialogs(page);
	await page.getByRole('tab', {name: 'Story'}).click();
	await page
		.getByLabel('Story')
		.getByRole('button', {name: 'Assets', exact: true})
		.click();
	await page
		.getByRole('dialog', {name: 'Library'})
		.locator('input[type="file"]')
		.setInputFiles('e2e/fixtures/assets/tavern-night.png');
	await expect(
		page.locator('.sliders-tile', {hasText: 'tavern-night'})
	).toBeVisible({timeout: 30000});
	await closeDialogs(page);

	await page.getByRole('button', {name: 'Defaults', exact: true}).click();

	const cover = page.locator('.story-defaults .preview-select-button').first();

	await cover.click();
	await page.getByRole('option', {name: /tavern-night/}).click();
	await expect(cover).toContainText('tavern-night');

	const publish = async () => {
		const [play] = await Promise.all([
			context.waitForEvent('page'),
			page
				.getByRole('tab', {name: 'Build'})
				.click()
				.then(() => page.getByRole('button', {name: 'Play', exact: true}).click())
		]);

		return play;
	};
	const play = await publish();

	// Up at once, painted, above the button; gone with Play.
	await expect(play.locator('.sliders-cover[data-at] img')).toBeVisible({
		timeout: 20000
	});
	await play.getByRole('button', {name: /Play/}).click();
	await expect(play.locator('.sliders-cover')).toHaveCount(0);
	await play.close();

	await cover.click();
	await page.getByRole('option').first().click();
	await expect(cover).not.toContainText('tavern-night');
});
