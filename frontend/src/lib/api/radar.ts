import { api } from './client';
import type { components } from './schema';

const radarPath = '/api/v1/admin/services/apple-watch-challenge-radar';

export type RadarStatus = components['schemas']['RadarServiceStatus'];
export type RadarAction = components['schemas']['RadarServiceAction'];
type RadarLogs = components['schemas']['RadarServiceLogs'];
type RadarFiles = components['schemas']['RadarServiceFiles'];
export type RadarLogSource = 'runtime' | 'deployment';

export async function readRadarStatus(signal?: AbortSignal): Promise<RadarStatus> {
	return (await api<RadarStatus>('GET', radarPath, { signal })).data;
}

export async function readRadarLogs(source: RadarLogSource, signal?: AbortSignal): Promise<RadarLogs> {
	const query = new URLSearchParams({ source, tail: '200' });
	return (await api<RadarLogs>('GET', `${radarPath}/logs?${query}`, { signal })).data;
}

export async function readRadarFiles(path: string, signal?: AbortSignal): Promise<RadarFiles> {
	const query = new URLSearchParams({ path });
	return (await api<RadarFiles>('GET', `${radarPath}/files?${query}`, { signal })).data;
}

export async function manageRadar(action: RadarAction): Promise<RadarStatus> {
	return (await api<RadarStatus>('POST', `${radarPath}/actions`, { body: { action } })).data;
}
