// SemVer 2.0.0, with the product year in the first field.
const versionPattern =
	/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

/** @param {string} version */
export function parseVersion(version) {
	return typeof version === 'string' ? versionPattern.exec(version) : null;
}

/** @param {string} version */
export function displayVersion(version) {
	const parts = parseVersion(version);
	if (!parts || parts[4] || parts[5]) return version;
	return version.replace(/(?:\.0){1,2}$/, '');
}

/** @param {string} a @param {string} b */
function compareIdentifier(a, b) {
	const numericA = /^\d+$/.test(a);
	const numericB = /^\d+$/.test(b);
	if (numericA !== numericB) return numericA ? -1 : 1;
	if (numericA && a.length !== b.length) return a.length - b.length;
	return a < b ? -1 : a > b ? 1 : 0;
}

/** Invalid or unknown versions must never enable an update.
 * @param {string} left @param {string} right */
export function compareVersions(left, right) {
	const a = parseVersion(left);
	const b = parseVersion(right);
	if (!a || !b) return NaN;
	for (let i = 1; i <= 3; i++) {
		if (a[i] !== b[i]) return compareIdentifier(a[i], b[i]);
	}
	if (!a[4] || !b[4]) return Number(!a[4]) - Number(!b[4]);
	const x = a[4].split('.');
	const y = b[4].split('.');
	for (let i = 0; i < Math.min(x.length, y.length); i++) {
		if (x[i] !== y[i]) return compareIdentifier(x[i], y[i]);
	}
	return x.length - y.length;
}
