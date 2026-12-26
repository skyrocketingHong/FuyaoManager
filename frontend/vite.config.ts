import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const packageRoot = path.dirname(fileURLToPath(import.meta.url));

/**
 * The suites live at the repository root (tests/frontend mirrors
 * frontend/src) and run with that root, so their module ids never take the
 * `/@fs/` form. Bare imports from files outside this package resolve from
 * this package's node_modules.
 */
function testImportsOutsidePackage(): Plugin {
	return {
		name: 'fuyao:test-imports-outside-package',
		enforce: 'pre',
		apply: 'serve',
		resolveId(source, importer) {
			if (!importer || !importer.startsWith('/') || importer.startsWith(packageRoot + path.sep)) return null;
			if (source.startsWith('.') || source.startsWith('/') || source.startsWith('\0')) return null;
			return this.resolve(source, path.join(packageRoot, 'package.json'), { skipSelf: true });
		}
	};
}

export default defineConfig({
	plugins: [react(), testImportsOutsidePackage()],
	optimizeDeps: { exclude: ['fuyao-decorations'] },
	cacheDir: path.join(packageRoot, 'node_modules/.vite'),
	server: {
		// Same-origin development topology: the browser only talks to
		// http://localhost:5174, and /api is proxied to the loopback backend.
		// This keeps the WebAuthn origin (http://localhost:5174) and cookies
		// first-party; localhost pages calling 127.0.0.1 directly would be a
		// cross-site context where SameSite cookies are dropped.
		//
		// The port is pinned: the backend's allowed origins and the READMEs
		// reference 5174, and strictPort makes an occupied port fail loudly
		// instead of silently switching to another origin where passkeys and
		// cookies would break. The server binds loopback only.
		host: '127.0.0.1',
		port: 5174,
		strictPort: true,
		proxy: {
			'/api': {
				target: 'http://127.0.0.1:8787',
				changeOrigin: false
			},
			'/decorations/': {
				target: 'http://127.0.0.1:8787',
				changeOrigin: false
			},
			// The Places map picker talks to AMap through the console's own service
			// path; the backend proxies it and adds the stored security code.
			'/_AMapService': {
				target: 'http://127.0.0.1:8787',
				changeOrigin: false
			}
		}
	},
	test: {
		root: path.resolve(packageRoot, '..'),
		// Node by default; mounted-view suites opt into jsdom via their
		// per-file `@vitest-environment jsdom` pragma.
		include: ['tests/frontend/**/*.test.tsx', 'tests/frontend/**/*.test.ts'],
		setupFiles: ['tests/fixtures/setup.ts'],
		environment: 'node',
		server: { deps: { inline: ['manager-ui'] } },
		// Vitest replaces stylesheet imports with empty modules, `?raw`
		// included. The sidebar, status bar, base, page and shared blur stylesheets
		// are read as text by layout guards, so they alone go through the
		// normal pipeline.
		css: { include: [/styles\/(sidebar\/sidebar|statusbar\/statusbar|shell|base|pages|progressive-blur)\.css/] }
	}
});
