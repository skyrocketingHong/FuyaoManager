/** Import only the reviewed rendering modules. No theme checkout is required by Manager builds. */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, basename, dirname } from 'node:path';
const root = resolve(import.meta.dirname, '..');
const source = process.argv[2];
const check = source === '--check';
if (!source) throw new Error('Provide the FuyaoHomepage site directory or --check');
const target = 'frontend/src/lib/themes/glass';
const files = [
	...['glassConfig', 'glassMaterial', 'liquidGlass', 'glassRenderer', 'glassCompositor'].map(
		(name) => 'src/lib/utils/effect/' + name + '.ts'
	),
	'src/lib/styles/glass.css',
	'static/licenses/glasswork.txt'
];
const hashes = {};
for (const file of files) {
	const destination = resolve(
		root,
		file.endsWith('.txt') ? 'frontend/public/licenses' : target,
		basename(file)
	);
	const content = readFileSync(check ? destination : resolve(source, file));
	hashes[file] = createHash('sha256').update(content).digest('hex');
	if (!check) {
		mkdirSync(dirname(destination), { recursive: true });
		writeFileSync(destination, content);
	}
}
const manifest = resolve(root, target, 'source.json');
const json =
	JSON.stringify(
		{
			source: 'skyrocketingHong/FuyaoHomepage/site',
			upstream: 'kubai087/glasswork@4f0b6744b898b3a9b98fbd913ab24fdb83c53162',
			sha256: hashes
		},
		null,
		'\t'
	) + '\n';
if (check) {
	if (readFileSync(manifest, 'utf8') !== json)
		throw new Error('Glass renderer differs from the reviewed snapshot');
} else writeFileSync(manifest, json);
