import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');
const dist = join(root, 'dist');
const require = createRequire(import.meta.url);

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

execFileSync(process.execPath, [require.resolve('typescript/bin/tsc'), '-p', join(root, 'tsconfig.json')], {
	cwd: root,
	stdio: 'inherit'
});

const exists = async (path) => {
	try {
		return (await stat(path)).isFile();
	} catch {
		return false;
	}
};

async function walk(dir) {
	const out = [];
	for (const entry of await readdir(dir, { withFileTypes: true })) {
		const full = join(dir, entry.name);
		if (entry.isDirectory()) out.push(...(await walk(full)));
		else out.push(full);
	}
	return out;
}

async function copyStyles(fromDir) {
	for (const entry of await readdir(fromDir, { withFileTypes: true })) {
		const full = join(fromDir, entry.name);
		if (entry.isDirectory()) await copyStyles(full);
		else if (entry.name.endsWith('.css')) {
			const target = join(dist, relative(src, full));
			await mkdir(dirname(target), { recursive: true });
			await cp(full, target);
		}
	}
}
await copyStyles(src);

const emitted = (await walk(dist)).filter((file) => file.endsWith('.js') || file.endsWith('.d.ts'));
for (const file of emitted) {
	const dir = dirname(file);
	const code = await readFile(file, 'utf8');
	const mappedBySpec = new Map();
	const pattern = /(from\s*["']|import\s*\(\s*["']|import\s*["'])(\.\.?\/[^"']+)(["'])/g;
	for (const match of code.matchAll(pattern)) {
		const [, prefix, spec, quote] = match;
		if (/\.(css|json|js|mjs|svg)$/.test(spec)) continue;
		const clean = spec.replace(/\.tsx?$/, '');
		const jsCandidate = resolve(dir, `${clean}.js`);
		const indexCandidate = resolve(dir, clean, 'index.js');
		const dtsCandidate = resolve(dir, `${clean}.d.ts`);
		const indexDtsCandidate = resolve(dir, clean, 'index.d.ts');
		let mapped = null;
		if (await exists(jsCandidate) || await exists(dtsCandidate)) mapped = `${clean}.js`;
		else if (await exists(indexCandidate) || await exists(indexDtsCandidate)) mapped = `${clean}/index.js`;
		if (!mapped) throw new Error(`Unresolvable relative import "${spec}" in ${relative(dist, file)}`);
			mappedBySpec.set(spec, mapped);
	}
	const next = code.replace(pattern, (_all, prefix, spec, quote) => `${prefix}${mappedBySpec.get(spec) ?? spec}${quote}`);
	if (next !== code) await writeFile(file, next);
}
