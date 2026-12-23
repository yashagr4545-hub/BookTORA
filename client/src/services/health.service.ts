import { apiGet } from './api';

export interface HealthData {
  status: 'ok' | 'unavailable' | string;
  db: string;
  environment?: string;
  timestamp?: string;
  uptime?: number;
}

/** GET /api/health — real API and database availability. */
export async function getHealth(): Promise<HealthData> {
  const envelope = await apiGet<HealthData>('/health');
  return envelope.data;
}
