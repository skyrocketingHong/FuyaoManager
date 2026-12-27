#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promote } from './build-number.mjs';
import { checkManagerUI, digest, managerUI, publishedUI } from './manager-ui-release.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkgDir = join(root, 'packages/manager-ui');

async function readJson(path) {
	return JSON.parse(await readFile(path, 'utf8'));
}

async function writeJson(path, data) {
	const indent = (await readFile(path, 'utf8')).includes('\t') ? '\t' : '  ';
	await writeFile(path, JSON.stringify(data, null, indent) + '\n');
}

// The stand-alone public entry has no bundler or npm resolver. Keep its two
// browser modules at the existing URLs covered by the public Caddy allowlist.
async function syncPublicAurora(check) {
	for (const file of ['aurora-painter.js', 'aurora-playback.js']) {
		const source = await readFile(join(pkgDir, 'dist/motion', file), 'utf8');
		const target = join(root, 'deploy/fuyao-admin/static-page', file);
		const contents = '// Generated from manager-ui by npm run ui:sync.\n' + source;
		if (!check) await writeFile(target, contents);
		else if ((await readFile(target, 'utf8')) !== contents) {
			throw new Error(`Public ${file} differs from manager-ui. Run npm run ui:sync.`);
		}
	}
}

// The external workspace needs a local archive for offline builds. Only import
// the published asset, never a developer's working copy of the package.
async function syncPlatform(platform, version) {
	const { tag, archive } = managerUI(version);
	const path = join(platform, 'frontend/package.json');
	const frontend = await readJson(path);
	if (!frontend.dependencies?.['manager-ui']?.startsWith('file:../vendor/manager-ui-')) {
		throw new Error('Expected a platform checkout using vendor/manager-ui');
	}
	const release = await publishedUI(version);
	if (!release) throw new Error(`No published release for ${tag}`);
	const vendor = join(platform, 'vendor');
	const target = join(vendor, archive);
	const existing = await readFile(target).catch((error) => {
		if (error.code !== 'ENOENT') throw error;
	});
	if (existing) {
		if (digest(existing) !== release.sha256) throw new Error(`Refusing to overwrite ${archive}`);
	} else {
		const response = await fetch(release.url, { signal: AbortSignal.timeout(30000) });
		if (!response.ok) throw new Error(`Cannot download ${archive}: HTTP ${response.status}`);
		const bytes = Buffer.from(await response.arrayBuffer());
		if (digest(bytes) !== release.sha256) throw new Error(`SHA-256 mismatch for ${archive}`);
		await mkdir(vendor, { recursive: true });
		await writeFile(target, bytes, { flag: 'wx' });
	}
	frontend.dependencies['manager-ui'] = `file:../vendor/${archive}`;
	await writeJson(path, frontend);
	console.log(`Verified ${tag} and updated the platform dependency.`);
}

async function main() {
	const args = process.argv.slice(2);
	const pkgPath = join(pkgDir, 'package.json');
	const pkg = await readJson(pkgPath);
	checkManagerUI(pkg);
	if (args.length === 2 && args[0] === '--platform' && args[1] && !args[1].startsWith('-')) {
		return syncPlatform(resolve(args[1]), pkg.version);
	}
	const set = args.length === 2 && args[0] === '--set';
	if (!set && (args.length > 1 || (args.length && !['--check', '--bump'].includes(args[0])))) {
		throw new Error('Use --check, --bump, --set Y.M.P or --platform <checkout> after publishing');
	}
	const check = args[0] === '--check';
	if (set || args[0] === '--bump') {
		const target = set
			? args[1]
			: pkg.version.replace(/\d+$/, (patch) => String(BigInt(patch) + 1n));
		managerUI(target);
		pkg.buildNumber = promote(pkg, target);
		checkManagerUI(pkg);
		await writeJson(pkgPath, pkg);
	}

	const { archive } = checkManagerUI(pkg);
	const spec = `file:../packages/manager-ui/dist/${archive}`;
	const frontendPath = join(root, 'frontend/package.json');
	const frontend = await readJson(frontendPath);
	if (check && frontend.dependencies['manager-ui'] !== spec) {
		throw new Error(`frontend/package.json must declare "${spec}". Run npm run ui:sync.`);
	}
	execFileSync('npm', ['run', 'pack'], { cwd: pkgDir, stdio: 'inherit' });
	await syncPublicAurora(check);
	if (!check) {
		frontend.dependencies['manager-ui'] = spec;
		await writeJson(frontendPath, frontend);
	}
	console.log(`manager-ui ${pkg.version} (${pkg.buildNumber}) ready for frontend installation.`);
}

main().catch((error) => {
	console.error(error instanceof Error ? error.message : error);
	process.exitCode = 1;
});
