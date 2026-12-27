import { compareVersions, parseVersion } from '../frontend/src/lib/updates/version.mjs';

function trainFor(train, minor, annual = false) {
	const generation = BigInt(train.replace(/[A-Z]+$/, '')) + BigInt(annual);
	let letters = '';
	for (let i = BigInt(minor) + 1n; i > 0n; i = (i - 1n) / 26n) {
		letters = String.fromCharCode(65 + Number((i - 1n) % 26n)) + letters;
	}
	return generation + letters;
}

export function buildNumberFor({ version, buildTrain, build, betaFrom }) {
	const parts = parseVersion(version);
	if (!parts) throw new Error('Expected a complete SemVer product version');
	if (
		typeof buildTrain !== 'string' ||
		!/^[1-9]\d*[A-Z]+$/.test(buildTrain) ||
		!Number.isSafeInteger(build) ||
		build < 1
	)
		throw new Error('Invalid build train or serial');
	if (
		betaFrom !== undefined &&
		(!Number.isSafeInteger(betaFrom) || betaFrom < 1 || betaFrom > build)
	)
		throw new Error('Invalid release baseline');
	if (buildTrain !== trainFor(buildTrain, parts[2]))
		throw new Error(
			`Build train mismatch for ${version}: expected ${trainFor(buildTrain, parts[2])}`
		);
	return buildTrain + (betaFrom === undefined ? '' : '9') + build;
}

// Promote one manifest in memory. The console and manager-ui own separate counters.
export function promote(manifest, input) {
	buildNumberFor(manifest);
	if (!input || !(compareVersions(input, manifest.version) > 0))
		throw new Error('Expected a newer SemVer product version');
	const [, y, m] = parseVersion(manifest.version);
	const [, targetY, targetM, targetP] = parseVersion(input);
	if (y !== targetY && (targetM !== '0' || targetP !== '0'))
		throw new Error('Annual versions must reset both minor and patch to zero');
	if (m !== targetM && targetP !== '0')
		throw new Error('Minor versions must reset the patch to zero');
	const released = manifest.betaFrom ?? manifest.build;
	if (y !== targetY || m !== targetM) {
		manifest.buildTrain = trainFor(manifest.buildTrain, targetM, y !== targetY);
		manifest.build = manifest.build - released + 1;
	} else {
		manifest.build = Math.max(manifest.build, released + 1);
	}
	delete manifest.betaFrom;
	manifest.version = input;
	return buildNumberFor(manifest);
}
