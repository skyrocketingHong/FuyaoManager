#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkgDir = join(root, 'packages/fuyao-web-ui');
const frontendDir = join(root, 'frontend');

function parseArgs(argv) {
	const options = { check: false, bump: false, platform: undefined };
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		if (arg === '--check') options.check = true;
		else if (arg === '--bump') options.bump = true;
		else if (arg === '--platform') {
			const value = argv[++i];
			if (!value) throw new Error('--platform requires a robot-platform checkout path');
			options.platform = resolve(value);
		} else throw new Error(`Unknown argument: ${arg}`);
	}
	return options;
}

async function readJson(path) {
	return JSON.parse(await readFile(path, 'utf8'));
}

async function writeJson(path, data) {
	const indent = (await readFile(path, 'utf8')).includes('\t') ? '\t' : '  ';
	await writeFile(path, JSON.stringify(data, null, indent) + '\n');
}

function run(command, args, options = {}) {
	execFileSync(command, args, { stdio: 'inherit', ...options });
}

function sortKeys(record) {
	return Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.localeCompare(b)));
}

function sha256(bytes) {
	return createHash('sha256').update(bytes).digest('hex');
}

async function directoryHashes(dir) {
	const out = new Map();
	async function walk(current) {
		for (const entry of await readdir(current, { withFileTypes: true })) {
			const full = join(current, entry.name);
			if (entry.isDirectory()) await walk(full);
			else out.set(relative(dir, full), sha256(await readFile(full)));
		}
	}
	await walk(dir);
	return out;
}

async function compareArchives(leftTgz, rightTgz) {
	const a = await mkdtemp(join(tmpdir(), 'fwyu-check-a-'));
	const b = await mkdtemp(join(tmpdir(), 'fwyu-check-b-'));
	try {
		run('tar', ['-xzf', leftTgz, '-C', a]);
		run('tar', ['-xzf', rightTgz, '-C', b]);
		const ha = await directoryHashes(join(a, 'package'));
		const hb = await directoryHashes(join(b, 'package'));
		const keys = new Set([...ha.keys(), ...hb.keys()]);
		const diffs = [...keys].filter((key) => ha.get(key) !== hb.get(key));
		if (diffs.length) throw new Error(`Vendored fuyao-web-ui tarball differs from package build (${diffs.length} files): ${diffs.slice(0, 5).join(', ')}`);
	} finally {
		await rm(a, { recursive: true, force: true });
		await rm(b, { recursive: true, force: true });
	}
}

function targetSpec(version, platformTarget) {
	return platformTarget ? `file:../vendor/fuyao-web-ui-${version}.tgz` : `file:vendor/fuyao-web-ui-${version}.tgz`;
}

async function pruneOldArchives(vendorDir, keepName) {
	for (const entry of await readdir(vendorDir)) {
		if (/^fuyao-web-ui-\d+\.\d+\.\d+\.tgz$/.test(entry) && entry !== keepName) {
			await rm(join(vendorDir, entry), { force: true });
		}
	}
}

async function main() {
	const options = parseArgs(process.argv.slice(2));
	const pkgJsonPath = join(pkgDir, 'package.json');
	const pkgJson = await readJson(pkgJsonPath);

	if (options.check) {
		if (options.bump || options.platform) throw new Error('--check cannot be combined with --bump or --platform');
		const spec = `file:vendor/fuyao-web-ui-${pkgJson.version}.tgz`;
		const frontendPkg = await readJson(join(frontendDir, 'package.json'));
		if (frontendPkg.dependencies?.['fuyao-web-ui'] !== spec) {
			throw new Error(`frontend/package.json must declare "${spec}", got ${frontendPkg.dependencies?.['fuyao-web-ui']}`);
		}
		const vendorTgz = join(frontendDir, 'vendor', `fuyao-web-ui-${pkgJson.version}.tgz`);
		const info = await stat(vendorTgz);
		if (!info.isFile() || info.size === 0) throw new Error(`Missing vendor archive: ${vendorTgz}`);
		run('npm', ['run', 'pack'], { cwd: pkgDir });
		await compareArchives(vendorTgz, join(pkgDir, 'dist', `fuyao-web-ui-${pkgJson.version}.tgz`));
		console.log(`fuyao-web-ui ${pkgJson.version} vendor archive matches package build.`);
		return;
	}

	if (options.bump) {
		const [major, minor, patch] = pkgJson.version.split('.').map(Number);
		pkgJson.version = `${major}.${minor}.${patch + 1}`;
		await writeJson(pkgJsonPath, pkgJson);
	}

	run('npm', ['run', 'pack'], { cwd: pkgDir });
	const version = pkgJson.version;
	const archiveName = `fuyao-web-ui-${version}.tgz`;
	const builtTgz = join(pkgDir, 'dist', archiveName);

	const frontendVendor = join(frontendDir, 'vendor');
	const frontendTgz = join(frontendVendor, archiveName);
	await mkdir(frontendVendor, { recursive: true });
	await cp(builtTgz, frontendTgz);

	const frontendPkgPath = join(frontendDir, 'package.json');
	const frontendPkg = await readJson(frontendPkgPath);
	frontendPkg.dependencies = sortKeys({ ...frontendPkg.dependencies, 'fuyao-web-ui': targetSpec(version, false) });
	await writeJson(frontendPkgPath, frontendPkg);
	await pruneOldArchives(frontendVendor, archiveName);
	console.log(`Updated ${relative(root, frontendPkgPath)} -> ${frontendPkg.dependencies['fuyao-web-ui']}`);

	if (options.platform) {
		const platformVendor = join(options.platform, 'vendor');
		const platformFrontendPkgPath = join(options.platform, 'frontend/package.json');
		await stat(platformFrontendPkgPath);
		await mkdir(platformVendor, { recursive: true });
		await cp(builtTgz, join(platformVendor, archiveName));
		const platformFrontendPkg = await readJson(platformFrontendPkgPath);
		platformFrontendPkg.dependencies = sortKeys({ ...platformFrontendPkg.dependencies, 'fuyao-web-ui': targetSpec(version, true) });
		await writeJson(platformFrontendPkgPath, platformFrontendPkg);
		await pruneOldArchives(platformVendor, archiveName);
		console.log(`Updated ${platformFrontendPkgPath} -> ${platformFrontendPkg.dependencies['fuyao-web-ui']}`);
	}
	console.log(`Synced ${archiveName} (sha256 ${sha256(await readFile(builtTgz))}).`);
}

main().catch((error) => {
	console.error(error instanceof Error ? error.message : error);
	process.exitCode = 1;
});
