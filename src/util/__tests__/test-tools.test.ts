import {insertTestTools} from '../test-tools';

const PAGE = '<head><title>x</title><meta charset="utf-8" /></head><body></body>';

describe('insertTestTools', () => {
	it('leaves a page alone without tools', () => {
		expect(insertTestTools(PAGE, undefined)).toBe(PAGE);
	});

	it('puts the script first, whatever is in it', () => {
		expect(insertTestTools(PAGE, 'a("$&</script>")')).toBe(
			'<head><title>x</title><meta charset="utf-8" />' +
				'<script>a("$&<\\/script>")</script></head><body></body>'
		);
	});
});
