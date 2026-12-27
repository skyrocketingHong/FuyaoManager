import { createHash } from 'node:crypto';
import { buildNumberFor, promote } from './build-number.mjs';
import { compareVersions, parseVersion } from '../frontend/src/lib/updates/version.mjs';

export function managerUI(version) {
	const parts = parseVersion(version);
	if (!parts || parts[4] || parts[5]) throw new Error('Expected a stable manager-ui version Y.M.P');
	return { tag: `manager-ui-v${version}`, archive: `manager-ui-${version}.tgz` };
}

export function checkManagerUI(pkg) {
	if (
		pkg.name !== 'manager-ui' ||
		pkg.betaFrom !== undefined ||
		pkg.buildNumber !== buildNumberFor(pkg)
	)
		throw new Error('Expected a stable manager-ui manifest with a matching build number');
	return managerUI(pkg.version);
}

// Older tags predate the independent counter. Only the first numbered release starts at 1.
export function checkUITransition(previous, current) {
	checkManagerUI(current);
	managerUI(previous.version);
	if (previous.name !== 'manager-ui' || compareVersions(current.version, previous.version) <= 0)
		throw new Error('Expected a new manager-ui release');
	if (
		previous.buildTrain === undefined &&
		previous.build === undefined &&
		previous.buildNumber === undefined
	) {
		if (current.build !== 1 || !/^1[A-Z]+$/.test(current.buildTrain))
			throw new Error('First manager-ui release requires generation 1 and serial 1');
		return;
	}
	checkManagerUI(previous);
	const expected = { ...previous };
	promote(expected, current.version);
	if (expected.buildTrain !== current.buildTrain || current.build < expected.build)
		throw new Error('manager-ui generation or serial does not follow the last release');
}

export function digest(bytes) {
	return createHash('sha256').update(bytes).digest('hex');
}

// An absent release may be created. Never treat an API failure or an incomplete
// release as permission to replace a version.
export async function publishedUI(version, repository = 'skyrocketingHong/FuyaoManager', token) {
	const { tag, archive } = managerUI(version);
	const headers = token ? { Authorization: `Bearer ${token}` } : {};
	const response = await fetch(`https://api.github.com/repos/${repository}/releases/tags/${tag}`, {
		headers,
		signal: AbortSignal.timeout(30000)
	});
	if (response.status === 404) return null;
	if (!response.ok) throw new Error(`Cannot verify ${tag}: GitHub HTTP ${response.status}`);
	const release = await response.json();
	const url = `https://github.com/${repository}/releases/download/${tag}/${archive}`;
	const asset = release.assets.find((item) => item.name === archive);
	const checksums = release.assets.find((item) => item.name === 'SHA256SUMS');
	if (
		release.tag_name !== tag ||
		release.draft ||
		release.prerelease ||
		asset?.browser_download_url !== url ||
		!/^sha256:[0-9a-f]{64}$/.test(asset.digest) ||
		!checksums
	) {
		throw new Error(`Incomplete or invalid ${tag} release`);
	}
	const sha256 = asset.digest.slice('sha256:'.length);
	if (checksums.digest !== `sha256:${digest(`${sha256}  ${archive}\n`)}`) {
		throw new Error(`Invalid SHA256SUMS for ${tag}`);
	}
	return { url, sha256 };
}
