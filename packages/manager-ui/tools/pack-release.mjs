import { checkManagerUI } from '../../../scripts/manager-ui-release.mjs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const dist = join(root, 'dist');
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const { name } = pkg;
const { archive: archiveName } = checkManagerUI(pkg);

await mkdir(dist, { recursive: true });
const stage = await mkdtemp(join(tmpdir(), 'manager-ui-pack-'));
try {
	const npmCli = process.env.npm_execpath;
	const args = npmCli ? [npmCli, 'pack', '--ignore-scripts', '--pack-destination', stage, '--quiet'] : ['pack', '--ignore-scripts', '--pack-destination', stage, '--quiet'];
	const command = npmCli ? process.execPath : 'npm';
	execFileSync(command, args, { cwd: root, stdio: 'inherit' });
	const built = join(stage, archiveName);
	const info = await stat(built);
	if (!info.isFile() || info.size === 0) throw new Error(`Empty package archive: ${archiveName}`);
	const target = join(dist, archiveName);
	await copyFile(built, target);
	for (const entry of await readdir(dist)) {
		if (entry.startsWith(`${name}-`) && entry.endsWith('.tgz') && entry !== archiveName) {
			await rm(join(dist, entry), { force: true });
		}
	}
	const sha256 = createHash('sha256').update(await readFile(target)).digest('hex');
	await writeFile(join(dist, 'SHA256SUMS'), `${sha256}  ${archiveName}\n`);
	console.log(`Archive: dist/${archiveName}\nSHA-256: ${sha256}`);
} finally {
	await rm(stage, { recursive: true, force: true });
}
