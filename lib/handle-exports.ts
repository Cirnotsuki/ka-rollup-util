import fs from 'node:fs';
import path from 'node:path';
import { mkdirp } from 'mkdirp';
import { Helper } from '@ka-libs/utils';

class ModuleInfo {
	name: string = '';
	source: string = '';
	namespace: string = '';
	filePath: string = '';
	mode: 'export' | 'import' = 'export';
	type: 'function' | 'const' | 'class' | 'type' | 'interface' | 'object' | 'named' | 'all' | string = 'object';
	default: boolean = false;
	text: string = '';

	clone(namespace?: string) {
		const cloneInfo = new ModuleInfo();
		Object.entries(this as ModuleInfo).forEach(([key, val]) => {
			(cloneInfo as any)[key] = val;
		});

		cloneInfo.setNamespace(namespace);
		return cloneInfo;
	}

	setNamespace(namespace?: string) {
		if (namespace) {
			this.namespace = namespace;
			const [name, alias] = namespace.split(' as ');
			this.name = alias || name;
			this.source = name;
			if (this.type === 'object') {
				this.type = 'named';
			}
			if (this.source === '*') {
				this.type = 'all';
			}
		}
	}

	setType(type?: string) {
		if (type) {
			this.type = type;
		}
	}
}

function formatLine(line: string) {
	if (typeof line !== 'string') return { line: '', filePath: '' };
	const filePath = line.match(/from\s?(['"].+?['"])/)?.[1] || '';

	return {
		filePath: filePath ? JSON.parse(filePath) : '',
		line: line.trim().replace(filePath, '').replace(/;$/, '').replace(/(\W)/g, ' $1 ').replace(/\s+/g, ' ').trim(),
	};
}

function handleInfo(_line: string, info: ModuleInfo) {
	const line = _line
		.replace(/^(function|const|class|type|interface)\s/, function (type) {
			info.setType(type.trim());
			return '';
		})
		.trim()
		.replace(/^\* as \w+/, function (namespace) {
			info.setNamespace(namespace.trim());
			return '';
		})
		.replace(/^\w+/, function (namespace) {
			info.setNamespace(namespace.trim());
			return '';
		})
		.trim();

	if (line.startsWith('{') && info.mode === 'export' && info.default === false) {
		return line
			.replace(/\{(.+)\}.*/, '$1')
			.trim()
			.split(',')
			.map((namespace) => info.clone(namespace.trim()));
	}

	return [info];
}

function handleImport(_line: string, filePath: string, text: string) {
	let line = _line.trim();

	const info = new ModuleInfo();
	info.mode = 'import';
	info.filePath = filePath;
	info.text = text.trim();

	line = line.replace(/^import/, '').trim();

	return handleInfo(line, info);
}

function handleExport(_line: string, filePath: string, text: string) {
	let line = _line.trim();

	const info = new ModuleInfo();
	info.mode = 'export';
	info.filePath = filePath;
	info.text = text.trim();

	if (line.startsWith('export default')) {
		info.default = true;
	}

	line = line.replace(/^export( default)?/, '').trim();
	if (line.startsWith('(')) {
		info.type = 'function';
		return [info];
	}

	return handleInfo(line, info);
}
function moduleAnalysis(i: number, lines: string[], jumpTo: (to: number) => void) {
	const brackets = [];
	let _line = lines[i];
	do {
		for (const c of lines[i]) {
			if (c === '{') {
				brackets.push(c);
			} else if (c === '}') {
				brackets.pop();
			}
		}
		if (brackets.length > 0) {
			_line += lines[++i];
		}
	} while (brackets.length > 0 && i < lines.length - 1);
	if (typeof jumpTo === 'function') {
		jumpTo(i);
	}
	const { line, filePath } = formatLine(_line);
	if (!line) return null;

	if (line.startsWith('export')) {
		return handleExport(line, filePath, _line);
	}

	if (line.startsWith('import')) {
		return handleImport(line, filePath, _line);
	}

	return null;
}

function getRelativePath(from: string, to: string) {
	const relativePath = path.relative(from, to).replace(/\\/g, '/');
	if (relativePath.startsWith('.')) return relativePath;
	return './' + relativePath;
}

function getJSFileLines(filePath: string) {
	const file = fs.readFileSync(filePath, 'utf-8');
	return file.replace(/;/g, ';\n').replace(/\n+/g, '\n').split('\n');
}
export async function handleExports(fileExports: string) {
	if (!fileExports) return [];
	const lines = getJSFileLines(fileExports);
	const imports: ModuleInfo[] = [];
	const exports: ModuleInfo[] = [];
	for (let i = 0; i < lines.length; i += 1) {
		const infoList = moduleAnalysis(i, lines, (to) => {
			i = to;
		});
		if (!infoList) continue;
		for (const info of infoList) {
			if (info.mode === 'export') {
				exports.push(info);
			}
			if (info.mode === 'import') {
				imports.push(info);
			}
		}
	}
	const dirSrc = path.dirname(fileExports);
	const dirExports = fileExports.replace(path.extname(fileExports), '');
	const nameExports = path.basename(fileExports, path.extname(fileExports));
	mkdirp.sync(dirExports);

	// const fileExportIndex = path.resolve(dirExports, "index.ts");
	fs.writeFileSync(fileExports, '', 'utf-8');

	for (const info of imports) {
		const relativePath = getRelativePath(dirSrc, path.resolve(dirSrc, info.filePath));
		if (info.type === 'all') {
			fs.appendFileSync(fileExports, `import * as ${info.name} from "${relativePath}";`);
			continue;
		}
		if (info.source !== info.name) {
			fs.appendFileSync(fileExports, `import { ${info.source} as ${info.name} } from "${relativePath}"`);
			continue;
		}
		fs.appendFileSync(fileExports, `import { ${info.name} } from "${relativePath}"`);
	}

	const set = new Set<string>();
	const result: string[] = [];
	for (const info of exports) {
		if (!info.filePath && info.type === 'named') {
			while (!info.filePath) {
				const importInfo = imports.find((importInfo) => importInfo.name === info.source);
				if (importInfo) {
					info.filePath = importInfo.filePath;
					info.source = importInfo.source;
					info.type = importInfo.type;
				}
			}
		}

		if (!info.filePath || info.type === 'type') {
			if (set.has(info.text)) continue;
			if (info.type === 'type') {
				fs.appendFileSync(
					fileExports,
					`${info.text.replace(/['"](.+)['"]/, (str) => {
						const relativePath = getRelativePath(dirSrc, path.resolve(dirSrc, JSON.parse(str)));
						return `"${relativePath}"`;
					})}\n`,
				);
			} else {
				fs.appendFileSync(fileExports, `${info.text}\n`);
			}
			set.add(info.text);
			continue;
		}
		const fileName = Helper.toKebabCase(info.name) + path.extname(fileExports);

		const filePath = path.join(dirExports, fileName);
		const relativeToSource = getRelativePath(path.dirname(filePath), path.resolve(dirSrc, info.filePath));

		mkdirp.sync(path.dirname(filePath));

		const contents: string[] = [];
		if (info.type === 'all') {
			contents.push(`export * from "${relativeToSource}";`, `export * as default from "${relativeToSource}";`);
		} else {
			if (info.source !== info.name) {
				contents.push(`export { ${info.source} as ${info.name} } from "${relativeToSource}";`);
			} else {
				contents.push(`export { ${info.source} } from "${relativeToSource}";`);
			}
			contents.push(`export { ${info.source} as default} from "${relativeToSource}";`);
		}
		fs.writeFileSync(filePath, contents.join(''), 'utf-8');

		const fileInclude = `./${nameExports}/${fileName.replace(/\.ts$/, '')}`;

		console.log({ fileInclude });

		fs.appendFileSync(fileExports, `export { default as ${info.name} } from "${fileInclude}";`);

		result.push(path.resolve(dirExports, fileName));
	}
	return result;
}
