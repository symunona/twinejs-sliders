import {resolve} from 'path';
import {defineConfig} from 'vite';

/** Builds the test tools (the beat list) into one script. See src/test-tools/index.ts. */
export default defineConfig(async () => ({
	build: {
		emptyOutDir: true,
		lib: {
			entry: 'index.ts',
			formats: ['iife'],
			name: 'slidersTestToolsScript'
		},
		minify: true,
		outDir: '../../build/'
	},
	resolve: {
		alias: [
			{
				find: /^@sliders\/(.*)$/,
				replacement: resolve(process.cwd(), '../packages/$1/src/index.ts')
			}
		]
	},
	root: './src/test-tools'
}));
