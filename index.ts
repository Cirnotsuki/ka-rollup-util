import fs from 'node:fs';
import fsPromises from 'node:fs/promises';

import path from 'node:path';
import { rollupBundle } from './lib/rollup-bundle.js';
import { pathToFileURL } from 'node:url';
import { handleExports } from './lib/handle-exports.js';
import { handlePackage } from './lib/handle-package.js';
import { rollupTypes } from './lib/rollup-types.js';
import { extractExports } from './lib/extract-exports.js';

const KaLibs = path.resolve('../');
const targets = process.argv.slice(2); // 去掉前两个系统参数

function dirNotInTarget(dir: string) {
	// 没有指定目标，则默认全部
	if (targets.length === 0) {
		return false;
	}
	return targets.every((target) => !dir.includes(target)); // 指定了目标，则过滤掉不在目标中的
}
(async function () {
	const pkgPath = path.resolve('./package.json');
	const pkg = fs.existsSync(pkgPath) ? JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) : {};

	const dirs = fs.readdirSync(KaLibs);
	const { rollup = {} } = pkg;

	for (const dir of dirs) {
		if (!dir.startsWith('ka-')) continue;
		if (dirNotInTarget(dir)) continue;
		const configPath = path.resolve(KaLibs, dir, 'rollup.config.js');
		if (!fs.existsSync(configPath)) continue;

		const opt: {
			build: boolean;
			buildBundle: boolean;
			buildTypes: boolean;
		} = rollup[dir] || {
			build: true,
			buildBundle: true,
			buildTypes: true,
		};
		pkg.rollup = {
			...pkg.rollup,
			[dir]: opt,
		};

		if (!opt.build) continue;

		const config = (await import(pathToFileURL(configPath).href)).default || {};
		const input = path.resolve(KaLibs, dir, config.input);
		const dist = path.resolve(KaLibs, dir, config.dist);

		const copyInputPath = path.resolve(path.dirname(input) + '-copy', path.basename(input));
		const copyInputDir = path.dirname(copyInputPath);

		try {
			await fsPromises.rm(copyInputDir, {
				recursive: true,
			});
		} catch (error) {}

		await fsPromises.cp(path.dirname(input), copyInputDir, {
			recursive: true,
			force: true,
		});

		config.input = copyInputPath;
		config.dist = dist;
		config.root = path.resolve(KaLibs, dir);
		config.exports = 'exports';

		try {
			fs.rmSync(dist, { recursive: true });
		} finally {
			fs.mkdirSync(dist);
		}

		const fileExports = fs.readdirSync(copyInputDir).find((file) => file === config.exports + '.ts');

		if (opt.buildBundle) {
			await rollupBundle(config);
		}

		if (fileExports) {
			const exportFiles = extractExports(path.resolve(copyInputDir, fileExports));

			console.log('exportFiles => ', exportFiles);

			// const exportFiles = await handleExports(path.resolve(copyInputDir, fileExports));
			if (opt.buildTypes) {
				for (const file of exportFiles) {
					const typeSource = path.resolve(copyInputDir, file.locate + '.ts');
					const typeFile = path.basename(typeSource, '.ts') + '.d.ts';
					const typeDist = path.resolve(dist, 'types', typeFile);

					if (fs.existsSync(typeSource)) {
						console.log(`>> rollup types ${typeFile}`);
						await rollupTypes(typeSource, typeDist);
					}
				}
			}
			await handlePackage(path.resolve(KaLibs, dir, 'package.json'), config, exportFiles);
		}

		try {
			await fsPromises.rm(copyInputDir, { recursive: true });
		} catch (error) {}
	}

	fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2), 'utf-8');
})();
