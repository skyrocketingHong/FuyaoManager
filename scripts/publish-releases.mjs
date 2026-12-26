// Only the final CI job has contents:write. Do not install dependencies or
// execute code from either downloaded artifact in this job.
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { digest, managerUI, publishedUI } from './manager-ui-release.mjs';

const { GITHUB_REPOSITORY: repo, GITHUB_SHA: sha, GITHUB_REF: ref, GITHUB_EVENT_NAME: event,
	GITHUB_RUN_ID: run, GITHUB_RUN_ATTEMPT: attempt, GH_TOKEN: token } = process.env;
if (!['push', 'workflow_dispatch'].includes(event) || !['refs/heads/main', 'refs/heads/dev'].includes(ref) ||
	!repo || !token || !/^[a-f0-9]{40}$/.test(sha) || !/^[1-9]\d*$/.test(run) || !/^[1-9]\d*$/.test(attempt)) {
	throw new Error('Expected a main or dev CI build');
}

const branch = ref.slice('refs/heads/'.length);
const app = '.fuyao/ci-package';
const ui = 'packages/manager-ui/dist';
const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'));
const display = execFileSync(process.execPath, ['scripts/set-version.mjs', 'check'], { encoding: 'utf8' }).trim();
const { version, buildNumber } = await readJson('frontend/package.json');
const release = await readJson(`${app}/release.json`);
if (release.repository !== repo || release.commit !== sha || release.branch !== branch ||
	String(release.runId) !== run || String(release.attempt) !== attempt ||
	release.version !== version || release.buildNumber !== buildNumber) {
	throw new Error('Application provenance mismatch. Re-run all jobs for a new attempt.');
}

async function verify(directory, archive) {
	const hash = digest(await readFile(`${directory}/${archive}`));
	if (await readFile(`${directory}/SHA256SUMS`, 'utf8') !== `${hash}  ${archive}\n`) {
		throw new Error(`SHA-256 mismatch for ${archive}`);
	}
	return hash;
}

function publish(tag, title, notes, files, flags = []) {
	// gh release create would otherwise accept an existing tag pointing elsewhere.
	const refs = execFileSync('gh', ['api', `repos/${repo}/git/matching-refs/tags/${tag}`], { encoding: 'utf8' });
	if (JSON.parse(refs).some((item) => item.ref === `refs/tags/${tag}`)) {
		throw new Error(`Refusing to reuse existing tag ${tag}`);
	}
	execFileSync('gh', ['release', 'create', tag, ...files, '--repo', repo, '--target', sha,
		'--latest=false', ...flags, '--title', title, '--notes', notes], { stdio: 'inherit' });
}

const linux = 'fuyao-manager-linux-amd64.tar.gz';
await verify(app, linux);
const { version: uiVersion } = await readJson('packages/manager-ui/package.json');
const { tag, archive } = managerUI(uiVersion);
const source = `[${sha.slice(0, 8)}](https://github.com/${repo}/commit/${sha})`;

if (branch === 'main') {
	const hash = await verify(ui, archive);
	const existing = await publishedUI(uiVersion, repo, token);
	if (!existing) {
		publish(tag, `manager-ui ${uiVersion}`, [
			`React 19 + Ant Design 6 · ${source}`,
			`Verify \`${archive}\` with \`SHA256SUMS\` before installing. Requires Node.js ≥22.13.`,
			`安装前请用 \`SHA256SUMS\` 校验 \`${archive}\`。需要 Node.js 22.13 或更高版本。`
		].join('\n\n'), [`${ui}/${archive}`, `${ui}/SHA256SUMS`]);
	} else if (existing.sha256 !== hash) {
		throw new Error(`${tag} already has different content. Bump the package version.`);
	} else {
		console.log(`${tag} already published with the same digest.`);
	}
}

// The updater parses the complete SemVer from the title and Build from line one.
publish(`build-${run}-${attempt}`, `${version} · ${branch} · ${sha.slice(0, 8)}`, [
	`Build: ${buildNumber}`,
	`FuyaoManager ${display} · ${branch} · Linux amd64 · ${source} · manager-ui ${uiVersion}`,
	'Verify the archive against SHA256SUMS before manual installation.',
	'手动安装前请用 SHA256SUMS 校验应用归档。'
].join('\n\n'), [`${app}/${linux}`, `${app}/release.json`, `${app}/SHA256SUMS`], ['--prerelease']);
