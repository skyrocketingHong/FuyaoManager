/**
 * WGS-84 ↔ GCJ-02 conversion. A photo's GPS records WGS-84; AMap draws in
 * GCJ-02, so photo positions are converted before they are plotted and
 * listed coordinates stay WGS-84. The offset applies inside mainland China
 * only; elsewhere the two systems coincide and the point is returned as is.
 * Reference: https://github.com/wandergis/coordtransform
 */

const PI = Math.PI;
const A = 6378245.0;
const EE = 0.00669342162296594;

export interface GeoPoint {
	latitude: number;
	longitude: number;
}

function transformLatitude(x: number, y: number): number {
	let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
	ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
	ret += ((20.0 * Math.sin(y * PI) + 40.0 * Math.sin((y / 3.0) * PI)) * 2.0) / 3.0;
	ret += ((160.0 * Math.sin((y / 12.0) * PI) + 320 * Math.sin((y * PI) / 30.0)) * 2.0) / 3.0;
	return ret;
}

function transformLongitude(x: number, y: number): number {
	let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
	ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
	ret += ((20.0 * Math.sin(x * PI) + 40.0 * Math.sin((x / 3.0) * PI)) * 2.0) / 3.0;
	ret += ((150.0 * Math.sin((x / 12.0) * PI) + 300.0 * Math.sin((x / 30.0) * PI)) * 2.0) / 3.0;
	return ret;
}

/** Whether the offset applies at this point: mainland China, excluding Hong Kong, Macao and Taiwan. */
export function inChinaMainland({ latitude, longitude }: GeoPoint): boolean {
	if (longitude < 72.004 || longitude > 137.8347 || latitude < 0.8293 || latitude > 55.8271) return false;
	if (latitude >= 22.15 && latitude <= 22.56 && longitude >= 113.84 && longitude <= 114.4) return false;
	if (latitude >= 22.06 && latitude <= 22.23 && longitude >= 113.53 && longitude <= 113.63) return false;
	if (latitude >= 21.87 && latitude <= 25.34 && longitude >= 119.53 && longitude <= 122.0) return false;
	return true;
}

function offset({ latitude, longitude }: GeoPoint): GeoPoint {
	let dLat = transformLatitude(longitude - 105.0, latitude - 35.0);
	let dLng = transformLongitude(longitude - 105.0, latitude - 35.0);
	const radLat = (latitude / 180.0) * PI;
	let magic = Math.sin(radLat);
	magic = 1 - EE * magic * magic;
	const sqrtMagic = Math.sqrt(magic);
	dLat = (dLat * 180.0) / (((A * (1 - EE)) / (magic * sqrtMagic)) * PI);
	dLng = (dLng * 180.0) / ((A / sqrtMagic) * Math.cos(radLat) * PI);
	return { latitude: latitude + dLat, longitude: longitude + dLng };
}

/** A WGS-84 position as AMap (GCJ-02) sees it. */
export function wgs84ToGcj02(point: GeoPoint): GeoPoint {
	return inChinaMainland(point) ? offset(point) : point;
}

/** A GCJ-02 position as a GPS record (WGS-84) would state it. The offset
 * is evaluated at the GCJ-02 point and refined once at the estimate, which
 * brings the result within a few centimetres of the original. */
export function gcj02ToWgs84(point: GeoPoint): GeoPoint {
	if (!inChinaMainland(point)) return point;
	const shifted = offset(point);
	let estimate = { latitude: point.latitude * 2 - shifted.latitude, longitude: point.longitude * 2 - shifted.longitude };
	const refined = offset(estimate);
	estimate = { latitude: point.latitude - (refined.latitude - estimate.latitude), longitude: point.longitude - (refined.longitude - estimate.longitude) };
	return estimate;
}
