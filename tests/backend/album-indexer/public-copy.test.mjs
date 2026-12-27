import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const entry = fileURLToPath(new URL('../../../backend/album-indexer/index.mjs', import.meta.url));
const sharp = createRequire(entry)('sharp');
function run(root, flags = [], script = entry) {
	execFileSync(process.execPath, ['--experimental-strip-types', script, ...flags], {
		env: {
			FUYAO_PRIVATE_BUILD_COPY: path.dirname(root),
			PATH: process.env.PATH,
			LANG: 'C',
			TZ: 'UTC',
			FUYAO_ALBUM_PHOTOS_DIR: path.join(root, 'photos'),
			FUYAO_ALBUM_THUMBNAILS_DIR: path.join(root, 'thumbnails'),
			FUYAO_ALBUM_METADATA_DIR: path.join(root, 'metadata')
		}
	});
}

test('publish only the selected information, preserve originals and use the same UTC photo link', async (t) => {
	const temp = await mkdtemp(path.join(os.tmpdir(), 'gallery-'));
	t.after(() => rm(temp, { recursive: true, force: true }));
	const source = path.join(temp, 'library'),
		frozen = path.join(temp, 'copy', 'albums');
	const dir = path.join(source, 'photos', '2026', '01', '02');
	await mkdir(dir, { recursive: true });
	const bytes = await sharp({ create: { width: 16, height: 10, channels: 3, background: 'navy' } })
		.withExif({
			IFD0: { Artist: 'PRIVATE', ImageDescription: 'PRIVATE' },
			IFD2: {
				GPSLatitudeRef: 'N',
				GPSLatitude: '39/1 0/1 0/1',
				GPSLongitudeRef: 'E',
				GPSLongitude: '116/1 0/1 0/1'
			}
		})
		.withXmp('<x:xmpmeta xmlns:x="adobe:ns:meta/">PRIVATE</x:xmpmeta>')
		.jpeg()
		.toBuffer();
	for (const id of ['fy_clean', 'fy_location', 'fy_precise', 'fy_hidden'])
		await writeFile(path.join(dir, id + '.jpeg'), bytes);
	run(source);
	const year = path.join('metadata', '2026.json');
	const doc = JSON.parse(await readFile(path.join(source, year)));
	assert.equal(doc.photos.length, 4);
	for (const p of doc.photos) {
		assert.equal(p.publication, 'clean');
		assert.equal(p.description, undefined);
		p.publication = p.filename.slice(3);
		p.location = 'Place';
		p.date = '2026-01-01T08:00:00.000Z';
		p.gps = { latitude: 39, longitude: 116 };
		p.coordType = 'wgs84';
		p.title = p.publication;
		p.extra = 'PRIVATE';
	}
	doc.cover = 'fy_hidden';
	await writeFile(path.join(source, year), JSON.stringify(doc));
	await cp(source, frozen, { recursive: true });
	run(frozen, ['--public-copy']);
	const output = JSON.parse(await readFile(path.join(frozen, year)));
	assert.equal(output.photos.length, 3);
	assert.equal(output.cover, undefined);
	assert.doesNotMatch(JSON.stringify(output), /PRIVATE|hidden/);
	for (const photo of output.photos) {
		assert.equal(Boolean(photo.gps), photo.filename === 'fy_precise');
		assert.equal(Boolean(photo.location), photo.filename !== 'fy_clean');
		const data = await readFile(path.join(frozen, 'photos', photo.path));
		assert.ok(!data.includes('PRIVATE'));
		const metadata = await sharp(data).metadata();
		assert.equal(metadata.exif, undefined);
		assert.equal(metadata.xmp, undefined);
	}
	const hidden = doc.photos.find((p) => p.publication === 'hidden');
	await assert.rejects(readFile(path.join(frozen, 'photos', hidden.path)), { code: 'ENOENT' });
	await assert.rejects(readFile(path.join(frozen, 'thumbnails', hidden.variants[0].path)), {
		code: 'ENOENT'
	});
	assert.deepEqual(await readFile(path.join(source, 'photos', hidden.path)), bytes);
	if (process.env.FUYAO_TEST_THEME_ROOT) {
		run(
			frozen,
			['--no-rename', '--metadata-only'],
			path.join(process.env.FUYAO_TEST_THEME_ROOT, 'scripts/generate-album-index.ts')
		);
		const published = JSON.parse(await readFile(path.join(frozen, year)));
		assert.equal(published.photos.length, 3);
		assert.ok(published.photos.every((p) => p.date === '2026-01-01T08:00:00.000Z'));
		assert.deepEqual(
			published.photos.filter((p) => p.gps).map((p) => p.filename),
			['fy_precise']
		);
		assert.doesNotMatch(JSON.stringify(published), /PRIVATE|hidden|publicCopy|publication/);
	}
});
