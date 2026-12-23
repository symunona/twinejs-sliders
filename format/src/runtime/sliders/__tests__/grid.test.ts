import {get} from '../../state';
import {gridOn} from '../grid';
import {GRID_EVENT, GRID_KEY, setGridOn} from '../grid-setting';

jest.mock('../../state', () => ({get: jest.fn()}));

const mockGet = get as jest.MockedFunction<typeof get>;

function testing(on: boolean) {
	mockGet.mockImplementation(name =>
		name === 'config.testing' ? on : undefined
	);
}

beforeEach(() => {
	window.localStorage.clear();
	testing(true);
});

describe('gridOn', () => {
	it('is off by default', () => {
		expect(gridOn()).toBe(false);
	});

	it('is remembered from the last test play', () => {
		window.localStorage.setItem(GRID_KEY, 'true');
		expect(gridOn()).toBe(true);
	});

	it('is always off outside a test play', () => {
		window.localStorage.setItem(GRID_KEY, 'true');
		testing(false);
		expect(gridOn()).toBe(false);
	});
});

describe('setGridOn', () => {
	it('stores the choice and tells the stages', () => {
		const heard = jest.fn();

		window.addEventListener(GRID_EVENT, heard);
		setGridOn(true);
		expect(gridOn()).toBe(true);
		expect(heard).toHaveBeenCalledTimes(1);

		setGridOn(false);
		expect(gridOn()).toBe(false);
		expect(window.localStorage.getItem(GRID_KEY)).toBeNull();
		window.removeEventListener(GRID_EVENT, heard);
	});
});
