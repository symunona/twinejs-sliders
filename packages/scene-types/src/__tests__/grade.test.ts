import {
	buildMapLuts,
	gradeColor,
	type GradeMap,
	GRADE_KEYS,
	GRADE_RANGES,
	clampGradeValue,
	gradeDelta,
	mergeGrade,
	normalizeGrade,
	sameGrade
} from '../grade';

describe('grade helpers', () => {
	it('has a range for every key', () => {
		expect(Object.keys(GRADE_RANGES).sort()).toEqual([...GRADE_KEYS].sort());
	});

	it('normalizes: drops keys at rest, orders by slider, empty is undefined', () => {
		expect(normalizeGrade({gamma: 1, hue: 5, warmth: 0, brightness: 3})).toEqual({
			brightness: 3,
			hue: 5
		});
		expect(Object.keys(normalizeGrade({hue: 5, brightness: 3})!)).toEqual([
			'brightness',
			'hue'
		]);
		expect(normalizeGrade({gamma: 1})).toBeUndefined();
		expect(normalizeGrade(null)).toBeUndefined();
	});

	it('merges per key, a key at rest resetting it', () => {
		expect(mergeGrade({warmth: 30, brightness: -15}, {warmth: 60, hue: -10})).toEqual(
			{brightness: -15, hue: -10, warmth: 60}
		);
		expect(mergeGrade({warmth: 30}, {warmth: 0})).toBeUndefined();
	});

	it('compares absent and at rest as the same picture', () => {
		expect(sameGrade(undefined, {gamma: 1, warmth: 0})).toBe(true);
		expect(sameGrade({warmth: 1}, {warmth: 2})).toBe(false);
	});

	it('clamps into the range, NaN to rest', () => {
		expect(clampGradeValue('warmth', 150)).toBe(100);
		expect(clampGradeValue('gamma', 0)).toBe(0.1);
		expect(clampGradeValue('gamma', NaN)).toBe(1);
	});

	it('deltas: what a beat must say to get from base to next', () => {
		expect(
			gradeDelta({warmth: 30, brightness: -15}, {warmth: 60, brightness: -15, hue: -10})
		).toEqual({hue: -10, warmth: 60});
		// Back to rest is said out loud, because a beat inherits what it leaves out.
		expect(gradeDelta({warmth: 30}, undefined)).toEqual({warmth: 0});
		expect(gradeDelta({warmth: 30}, {warmth: 30})).toBeUndefined();
		expect(mergeGrade({warmth: 30}, gradeDelta({warmth: 30}, {hue: 4}))).toEqual({
			hue: 4
		});
	});
});

describe('grade map', () => {
	const map: GradeMap = [
		[0, '#000000'],
		[0.7, '#1965df'],
		[1, '#ffffff']
	];

	it('gives each lightness its colour, straight lines between, ends held', () => {
		const {r, g, b} = buildMapLuts(map);

		expect([r[0], g[0], b[0]]).toEqual([0, 0, 0]);
		expect([r[255], g[255], b[255]]).toEqual([255, 255, 255]);
		// 0.5 of 0.7 of the way to the blue.
		expect([r[89], g[89], b[89]]).toEqual([12, 50, 111]);

		const held = buildMapLuts([
			[0.2, '#ff0000'],
			[0.8, '#0000ff']
		]);

		expect([held.r[0], held.b[0], held.r[255], held.b[255]]).toEqual([255, 0, 0, 255]);
	});

	it('is replaced whole, dropped by null, and left alone by a slider', () => {
		const base = {map, warmth: 30};

		expect(mergeGrade(base, {warmth: 0})).toEqual({map});
		expect(mergeGrade(base, {map: [[0, '#ffffff']]})).toEqual({map: [[0, '#ffffff']], warmth: 30});
		expect(mergeGrade(base, {map: null})).toEqual({warmth: 30});
		expect(sameGrade(base, {map: map.map(stop => [...stop]) as GradeMap, warmth: 30})).toBe(true);
		expect(sameGrade(base, {warmth: 30})).toBe(false);
		expect(gradeDelta(base, {warmth: 30})).toEqual({map: null});
		expect(gradeDelta({warmth: 30}, base)).toEqual({map});
	});

	it('takes hex colours only', () => {
		expect(gradeColor('#1AF')).toBe('#11aaff');
		expect(gradeColor('#1965DF')).toBe('#1965df');
		expect(gradeColor('red')).toBeUndefined();
	});
});
