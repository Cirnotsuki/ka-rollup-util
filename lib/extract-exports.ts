import fs from 'fs';

export function extractExports(exportFile: string) {
	const file = fs.readFileSync(exportFile, 'utf-8');

	const lines = file.split('\n');

	const result = new Array<{
		name: string;
		locate: string;
	}>();

	for (const _line of lines) {
		const line = _line.trim();

		if (!line) continue;
		if (!line.startsWith('export ')) continue;

		const [_name, locate] = line
			.replace(/export\s?(.+)\s?from\s?['"](.*?)['"];/, '$1,$2')
			.trim()
			.split(',');

		let name = _name.trim();

		if (name.startsWith('{')) {
			name = name.replace(/^\{/, '').replace(/\}$/, '').trim();
		}

		name.split(',').forEach((n) => {
			const [exportName] = n.split('as').reverse();
			result.push({
				name: exportName.trim(),
				locate: locate.trim(),
			});
		});
		// const [name, locate] = { aesDecrypt } from './cripter/aesDecrypt'.split(' from ');
	}
	return result;
}
