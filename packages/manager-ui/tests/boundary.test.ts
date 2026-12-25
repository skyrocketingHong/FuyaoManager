import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(process.cwd());

function walk(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const full = join(dir, entry.name);
		return entry.isDirectory() ? walk(full) : [full];
	});
}

describe('package self-containment boundary', () => {
	it('src files never import outside package src or platform paths', () => {
		for (const file of walk(join(root, 'src'))) {
			if (!/\.(ts|tsx|css)$/.test(file)) continue;
			const text = readFileSync(file, 'utf8');
			expect(text, file).not.toMatch(/from\s+["'][^"']*libraries\/(core|platform|sdk)\//);
			for (const match of text.matchAll(/from\s+["'](\.[^"']+)["']/g)) {
				const spec = match[1];
				const target = resolve(dirname(file), spec);
				const base = target.replace(/\.(ts|tsx|js)$/, '');
				expect(existsSync(target) || existsSync(`${base}.ts`) || existsSync(`${base}.tsx`) || existsSync(join(base, 'index.ts'))).toBe(true);
			}
		}
	});

	it('built dist JS, d.ts and CSS resolve every relative target', () => {
		expect(existsSync(join(root, 'dist/index.js'))).toBe(true);
		for (const file of [...walk(join(root, 'dist')).filter((f) => /\.(js|d\.ts|css)$/.test(f) && !f.endsWith('.tgz'))]) {
			const text = readFileSync(file, 'utf8');
			if (file.endsWith('.css')) {
				for (const match of text.matchAll(/@import\s+["']([^"']+)["']/g)) {
					if (match[1].startsWith('.')) expect(existsSync(resolve(dirname(file), match[1])), `${file} -> ${match[1]}`).toBe(true);
				}
				continue;
			}
			for (const match of text.matchAll(/(?:from\s*["']|import\s*\(\s*["']|import\s*["'])(\.\.?\/[^"']+)["']/g)) {
				expect(existsSync(resolve(dirname(file), match[1])), `${file} -> ${match[1]}`).toBe(true);
			}
		}
	});
});
