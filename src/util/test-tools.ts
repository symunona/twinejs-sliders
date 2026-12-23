/**
 * The page with the format's test tools in it: the beat list beside a test play.
 *
 * For a test play only. The tools are a property of the format apart from its `source`, so a
 * played, published or exported story never holds them. The first script on the page: the
 * player looks for them when it starts.
 */
export function insertTestTools(page: string, tools: string | undefined): string {
	if (!tools) {
		return page;
	}

	const script = `<script>${tools.replace(/<\/(script)/gi, '<\\/$1')}</script>`;

	return page.replace(/<meta charset="utf-8"\s*\/?>/i, tag => tag + script);
}
