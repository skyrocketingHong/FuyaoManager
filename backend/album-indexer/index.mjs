// Uses the EXIF and WebP processing conventions of FuyaoHomepage's
// site/scripts/generate-album-index.ts. The manager owns this content worker.
import { randomUUID } from 'node:crypto';
import { lstat, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import exifr from 'exifr';
import sharp from 'sharp';

const Temporal = globalThis.Temporal ?? (await import('@js-temporal/polyfill')).Temporal;
const photoExtensions = new Set(['.jpeg', '.jpg', '.png', '.webp', '.heic', '.tif', '.tiff']);
const yearFile = /^\d{4}\.json$/;
const variantWidths = [480, 960, 1600];
const cameraNames = new Map([
	['2304FPN6DC', 'Xiaomi 13 Ultra'],
	['24031PN0DC', 'Xiaomi 14 Ultra'],
	['25010PN0DC', 'Xiaomi 15 Ultra'],
	['25010PN3DC', 'Xiaomi 17 Ultra']
]);
const exifFields = {
	altitude: 'GPSAltitude',
	gpsDirection: 'GPSImgDirection',
	make: 'Make',
	lensModel: 'LensModel',
	focalLength: 'FocalLength',
	focalLengthIn35mm: 'FocalLengthIn35mmFilm',
	iso: 'ISO',
	exposureTime: 'ExposureTime',
	exposureCompensation: 'ExposureCompensation',
	exposureProgram: 'ExposureProgram',
	meteringMode: 'MeteringMode',
	whiteBalance: 'WhiteBalance',
	flash: 'Flash',
	colorProfile: 'ProfileDescription'
};
const derivedFields = [
	...Object.keys(exifFields), 'model', 'aperture', 'colorSpace', 'gps', 'coordType',
	'filename', 'path', 'date', 'width', 'height', 'variants'
];

async function statIfPresent(file) {
	try {
		return await lstat(file);
	} catch (error) {
		if (error.code !== 'ENOENT') throw error;
	}
}

async function directory(root, relative = '') {
	const folders = ['', ...relative.split(path.sep).filter(Boolean)];
	let current = root;
	for (const folder of folders) {
		current = path.join(current, folder);
		const info = await statIfPresent(current);
		if (!info) {
			await mkdir(current);
		} else if (!info.isDirectory()) {
			throw new Error('Unexpected album directory entry');
		}
	}
	return current;
}

async function photosIn(root, relative = '') {
	const photos = [];
	const entries = await readdir(path.join(root, relative), { withFileTypes: true });
	for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
		const name = path.join(relative, entry.name);
		if (entry.isDirectory()) photos.push(...await photosIn(root, name));
		else if (entry.isFile() && photoExtensions.has(path.extname(entry.name).toLowerCase())) {
			photos.push(name);
		}
	}
	return photos;
}

async function jsonFile(file) {
	const info = await statIfPresent(file);
	if (!info) return undefined;
	if (!info.isFile()) throw new Error('Unexpected album metadata entry');
	return JSON.parse(await readFile(file, 'utf8'));
}

async function atomicWrite(file, writeTemporaryFile) {
	const temp = path.join(path.dirname(file), `.album-${randomUUID()}`);
	try {
		await writeTemporaryFile(temp);
		await rename(temp, file);
	} finally {
		await rm(temp, { force: true });
	}
}

function writeJSON(file, value) {
	return atomicWrite(file, (temp) => writeFile(temp, JSON.stringify(value, null, 2) + '\n', {
		flag: 'wx', mode: 0o640
	}));
}

function photoDate(exif, previousDate, relative, mtime) {
	const date = exif.DateTimeOriginal ?? exif.CreateDate ?? exif.DateTime ?? previousDate;
	try {
		if (date instanceof Date) return Temporal.Instant.fromEpochMilliseconds(date.getTime());
		if (typeof date === 'string') {
			if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
				return Temporal.PlainDate.from(date).toZonedDateTime('UTC').toInstant();
			}
			try {
				return Temporal.Instant.from(date);
			} catch (error) {
				if (!(error instanceof RangeError)) throw error;
				return Temporal.PlainDateTime.from(date)
					.toZonedDateTime(Temporal.Now.timeZoneId()).toInstant();
			}
		}
		const match = relative.match(/(\d{4})[-/]?(\d{2})[-/]?(\d{2})/);
		if (match) return Temporal.PlainDate.from(`${match[1]}-${match[2]}-${match[3]}`)
			.toZonedDateTime('UTC').toInstant();
	} catch (error) {
		if (!(error instanceof RangeError)) throw error;
	}
	return Temporal.Instant.fromEpochMilliseconds(Math.round(mtime));
}

function captureFields(exif, image) {
	const fields = {};
	for (const [key, tag] of Object.entries(exifFields)) {
		const value = exif[tag];
				const text = key === 'make' || key === 'lensModel' || key === 'colorProfile';
		if (text ? typeof value === 'string' && value !== '' : Number.isFinite(value)) fields[key] = value;
	}
	for (const key of ['altitude', 'gpsDirection']) {
		if (Number.isFinite(fields[key])) fields[key] = Math.round(fields[key] * 100) / 100;
	}
	const { latitude, longitude } = exif;
	if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
		fields.gps = { latitude, longitude };
		fields.coordType = 'wgs84';
	}
	if (exif.Model) fields.model = cameraNames.get(exif.Model) ?? exif.Model;
	if (exif.FNumber || exif.ApertureValue) fields.aperture = exif.FNumber || exif.ApertureValue;
	if (exif.ColorSpaceData || exif.ColorSpace) fields.colorSpace = exif.ColorSpaceData || exif.ColorSpace;
	return { ...fields, width: image.width, height: image.height };
}

async function thumbnails(root, relative, input, image, mtime) {
	const { width, height } = image.autoOrient ?? image;
	const sizes = variantWidths.filter((value) => value <= width);
	if (!sizes.length) sizes.push(width);
	const parent = path.dirname(relative);
	const outputDir = await directory(root, parent === '.' ? '' : parent);
	const variants = [];
	for (const size of sizes) {
		const filename = `${path.basename(relative, path.extname(relative))}-${size}.webp`;
		const output = path.join(outputDir, filename);
		const existing = await statIfPresent(output);
		if (existing && !existing.isFile()) throw new Error('Unexpected album thumbnail entry');
		if (!existing || existing.mtimeMs < mtime) {
			await atomicWrite(output, (temp) => sharp(input).rotate()
				.resize({ width: size, withoutEnlargement: true }).webp({ quality: 82 }).toFile(temp));
		}
		const variant = await sharp(output).metadata();
		variants.push({ path: path.relative(root, output).split(path.sep).join('/'),
			width: variant.width, height: variant.height, type: 'image/webp' });
	}
	return variants;
}

function orderPhotos(scanned, previous) {
	const pending = new Map(scanned.map((photo) => [photo.path, photo]));
	const ordered = [];
	for (const { path: previousPath } of previous) {
		const photo = pending.get(previousPath);
		if (photo) {
			ordered.push(photo);
			pending.delete(previousPath);
		}
	}
	return ordered.concat([...pending.values()].sort((a, b) => b.date.localeCompare(a.date)));
}

async function indexAlbums(photosRoot, thumbsRoot, metadataRoot) {
	const previousDocs = new Map();
	const previousPhotos = new Map();
	for (const file of await readdir(metadataRoot)) {
		if (!yearFile.test(file)) continue;
		const document = await jsonFile(path.join(metadataRoot, file));
		if (!Array.isArray(document?.photos)) throw new Error('Invalid album year metadata');
		previousDocs.set(Number(file.slice(0, 4)), document);
		for (const photo of document.photos) previousPhotos.set(photo.path, photo);
	}

	const groups = new Map();
	const models = new Map();
	let totalPhotos = 0;
	for (const relative of await photosIn(photosRoot)) {
		const input = path.join(photosRoot, relative);
		const publicPath = relative.split(path.sep).join('/');
		const previous = previousPhotos.get(publicPath);
		const info = await lstat(input);
		if (!info.isFile()) throw new Error('Unexpected album photo entry');
		const image = await sharp(input).metadata();
		const exif = await exifr.parse(input, {
			gps: true, exif: true, ifd1: true, icc: true,
			translateKeys: true, translateValues: false, reviveValues: true
		}).catch(() => undefined) ?? {};
		const date = photoDate(exif, previous?.date, publicPath, info.mtimeMs);
		const photo = { ...previous };
		if (!photo.publication && path.basename(relative).startsWith('fy_')) photo.publication = 'clean';
		for (const field of derivedFields) delete photo[field];
		Object.assign(photo, captureFields(exif, image), {
			filename: path.basename(relative, path.extname(relative)),
			path: publicPath,
			date: date.toString({ fractionalSecondDigits: 3 }),
			variants: await thumbnails(thumbsRoot, relative, input, image, info.mtimeMs)
		});
		const description = exif.ImageDescription ?? exif.UserComment;
		if (!photo.publication && typeof description === 'string' && description && photo.description === undefined) {
			photo.description = description;
		}
		const year = date.toZonedDateTimeISO('UTC').year;
		if (!groups.has(year)) groups.set(year, []);
		groups.get(year).push(photo);
		if (photo.make) {
			if (!models.has(photo.make)) models.set(photo.make, new Set());
			if (photo.model) models.get(photo.make).add(photo.model);
		}
		totalPhotos++;
	}

	const years = [...groups.keys()].sort((a, b) => b - a);
	for (const [year, photos] of groups) {
		if (new Set(photos.map(({ filename }) => filename)).size !== photos.length) {
			throw new Error('Album year has duplicate photo names');
		}
	}
	for (const year of years) {
		const previous = previousDocs.get(year);
		await writeJSON(path.join(metadataRoot, `${year}.json`), {
			...previous, schemaVersion: 1, year,
			photos: orderPhotos(groups.get(year), previous?.photos ?? [])
		});
	}
	for (const year of previousDocs.keys()) {
		if (!groups.has(year)) await rm(path.join(metadataRoot, `${year}.json`));
	}
	const indexPath = path.join(metadataRoot, 'index.json');
	await writeJSON(indexPath, {
		...await jsonFile(indexPath), schemaVersion: 1,
		generatedAt: Temporal.Now.instant().toString({ fractionalSecondDigits: 3 }),
		totalPhotos, years,
		devices: [...models.entries()].sort(([a], [b]) => a.localeCompare(b))
			.map(([make, values]) => ({ make, models: [...values].sort() }))
	});
}

if (process.argv[2] === '--check') process.exit(0);

try {
	const roots = [
		process.env.FUYAO_ALBUM_PHOTOS_DIR,
		process.env.FUYAO_ALBUM_THUMBNAILS_DIR,
		process.env.FUYAO_ALBUM_METADATA_DIR
	];
	if (roots.some((root) => !root || !path.isAbsolute(root))) {
		throw new Error('Album processing requires three absolute content roots');
	}
	if (
		process.argv[2] === '--public-copy' &&
		(!process.env.FUYAO_PRIVATE_BUILD_COPY ||
			roots.some(
				(root, i) =>
					root !==
					path.join(
						process.env.FUYAO_PRIVATE_BUILD_COPY,
						'albums',
						['photos', 'thumbnails', 'metadata'][i]
					)
			))
	) {
		throw new Error('A private build copy is required');
	}
	const directories = await Promise.all(roots.map((root) => directory(root)));
	if (process.argv[2] === '--public-copy') await publicCopy(...directories);
	else await indexAlbums(...directories);
} catch (error) {
	console.error(error instanceof Error ? error.message : String(error));
	process.exitCode = 1;
}

// Only the frozen build tree reaches this path. A metadata-only change must
// also apply to direct media URLs, not just the JSON read by the gallery.
async function publicCopy(photosRoot, thumbsRoot, metadataRoot) {
	const indexed = new Map();
	const years = [];
	const devices = new Map();
	const documents = [];
	let changed = false;
	for (const name of await readdir(metadataRoot)) {
		if (!yearFile.test(name)) continue;
		const doc = await jsonFile(path.join(metadataRoot, name));
		const entries = [];
		for (const row of doc.photos) {
			const policy =
				row.publication ?? (path.basename(row.path).startsWith('fy_') ? 'clean' : undefined);
			if (indexed.has(row.path)) throw new Error('Duplicate album path');
			indexed.set(row.path, policy);
			if (!policy) {
				entries.push(row);
				continue;
			}
			changed = true;
			if (policy === 'hidden') continue;
			if (!['clean', 'location', 'precise'].includes(policy))
				throw new Error('Invalid photo visibility');
			const allowed = [
				'filename',
				'path',
				'date',
				'width',
				'height',
				'variants',
				'title',
				'description',
				'alt',
				'make',
				'model',
				'lensModel',
				'focalLength',
				'focalLengthIn35mm',
				'aperture',
				'iso',
				'exposureTime',
				'exposureCompensation',
				'exposureProgram',
				'meteringMode',
				'whiteBalance',
				'flash',
				'colorSpace',
				'colorProfile'
			];
			if (policy !== 'clean') allowed.push('location');
			if (policy === 'precise') allowed.push('gps', 'coordType', 'altitude', 'gpsDirection');
			const photo = Object.fromEntries(
				allowed.filter((key) => Object.hasOwn(row, key)).map((key) => [key, row[key]])
			);
			// The theme restores only the approved camera fields, never metadata
			// from another photo with the same basename.
			photo.publicCopy = true;
			entries.push(photo);
		}
		documents.push([name, doc, entries]);
	}
	const variants = new Set();
	let total = 0;
	for (const [name, doc, entries] of documents) {
		for (const photo of entries) {
			for (const variant of photo.variants ?? []) variants.add(variant.path);
			if (photo.make) {
				if (!devices.has(photo.make)) devices.set(photo.make, new Set());
				if (photo.model) devices.get(photo.make).add(photo.model);
			}
			total++;
		}
		if (!changed) continue;
		if (!entries.length) {
			await rm(path.join(metadataRoot, name));
			continue;
		}
		years.push(Number(name.slice(0, 4)));
		const output = { ...doc, photos: entries };
		if (!entries.some((x) => x.filename === doc.cover)) delete output.cover;
		await writeJSON(path.join(metadataRoot, name), output);
	}
	// Walk the actual copy, never write to a path supplied by metadata.
	for (const relative of await photosIn(photosRoot)) {
		const input = path.join(photosRoot, relative);
		const key = relative.split(path.sep).join('/');
		const policy = indexed.get(key);
		if (policy === 'hidden' || (!indexed.has(key) && path.basename(relative).startsWith('fy_'))) {
			await rm(input);
			continue;
		}
		if (!policy) continue;
		const image = sharp(input, { failOn: 'error' });
		const info = await image.metadata();
		if (
			!['jpeg', 'webp', 'png'].includes(info.format) ||
			info.pages > 1 ||
			info.depth !== 'uchar' ||
			info.gainMap
		)
			throw new Error('Convert this photo to a standard still image before publishing');
		// Do not infer absence of location metadata from sharp.metadata().
		// Decoders need not report all APP segments, PNG text or trailing data.
		const render = image.autoOrient().keepIccProfile();
		if (info.format === 'jpeg') render.jpeg({ quality: 98, chromaSubsampling: '4:4:4' });
		if (info.format === 'png') render.png();
		if (info.format === 'webp') render.webp({ lossless: true });
		await atomicWrite(input, async (temp) => {
			await render.toFile(temp);
			const check = await sharp(temp).metadata();
			if (check.exif || check.xmp || check.iptc) throw new Error('Unexpected metadata in public copy');
		});
	}
	if (!changed) return;
	for (const relative of await photosIn(thumbsRoot)) {
		if (!variants.has(relative.split(path.sep).join('/'))) await rm(path.join(thumbsRoot, relative));
	}
	const indexPath = path.join(metadataRoot, 'index.json');
	const index = await jsonFile(indexPath);
	await writeJSON(indexPath, {
		...index,
		years: years.sort((a, b) => b - a),
		totalPhotos: total,
		devices: [...devices].map(([make, models]) => ({ make, models: [...models].sort() }))
	});
}
