import fs from 'fs';
import path from 'path';
import { RollUpConfig } from '../types';
import { handleExports } from './handle-exports';
import { Helper } from '@ka-libs/utils';

export async function handlePackage(pkgPath: string, config: RollUpConfig, exportFiles: { name: string; locate: string }[]) {
	if (!fs.existsSync(pkgPath)) return;
	const { input, dist } = config;
	const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
	pkg.exports = {};

	const rootDir = path.dirname(config.dist);
	function mergeExports(
		route: string,
		method: 'types' | 'import' | 'require',
		relativePath: string,
		cb?: (relativePath: string) => {} | void,
	) {
		const filePath = path.resolve(rootDir, relativePath);
		if (!fs.existsSync(filePath)) return false;
		if (!route.startsWith('.')) {
			route = './' + route;
		}
		pkg.exports = {
			...pkg.exports,
			[route]: {
				...pkg.exports[route],
				[method]: relativePath,
			},
		};

		if (typeof cb === 'function') {
			cb(relativePath);
		}
		return true;
	}

	if (/\.ts$/.test(input)) {
		mergeExports('.', 'types', './dist/types/index.d.ts', (relativePath) => {
			pkg.types = relativePath;
		});
	} else {
		delete pkg.types;
	}

	if (config.formats.includes('esm')) {
		mergeExports('.', 'import', './dist/esm/index.js', (relativePath) => {
			pkg.module = relativePath;
		});
	} else {
		delete pkg.module;
	}
	if (config.formats.includes('cjs')) {
		mergeExports('.', 'require', './dist/cjs/index.cjs', (relativePath) => {
			pkg.main = relativePath;
		});
	} else {
		delete pkg.main;
	}

	if (!config.formats.includes('esm')) return;
	if (!config.exports) return;

	exportFiles.forEach((file) => {
		const name = Helper.toKebabCase(file.name);

		mergeExports(name, 'import', `./dist/esm/${file.locate.replace(/^\.\//, '')}.js`);
		if (!mergeExports(name, 'types', `./dist/types/${file.name}.d.ts`)) {
			mergeExports(name, 'types', `./dist/types/${path.basename(file.locate, '.js')}.d.ts`);
		};
	});

	pkg.publishConfig = {
		access: 'public',
	};

	fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2), 'utf-8');
}
