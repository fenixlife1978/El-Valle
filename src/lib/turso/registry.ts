import 'server-only';
import { tursoExecute, type SqlValue } from '@/lib/turso/http';

export interface TursoRegistryConfig {
  url: string;
  token: string;
  dedicatedRegistry: boolean;
}

/** El registro central y los datos de todos los condominios viven en la base SQLite local. */
export function getTursoRegistryConfig(): TursoRegistryConfig {
  return { url: 'local-sqlite', token: 'local-sqlite', dedicatedRegistry: false };
}

export interface CondoDatabaseRecord {
  condoId: string; displayName: string; databaseUrl: string; databaseToken: string;
  status: 'provisioning' | 'active' | 'suspended' | 'failed';
  shared?: boolean;
}

/** Las tablas se crean al abrir la conexión local en src/lib/sqlite.ts. */
export async function ensureTursoRegistrySchema(): Promise<void> {
  await tursoExecute('local-sqlite', 'local-sqlite', 'SELECT 1');
}

export async function findCondoDatabase(condoId: string): Promise<CondoDatabaseRecord | null> {
  const id = condoId.trim();
  if (!id || id.length > 128) return null;
  const result = await tursoExecute('local-sqlite', 'local-sqlite',
    'SELECT condo_id, display_name, database_url, database_token, status FROM condo_registry WHERE condo_id = ? LIMIT 1', [id]);
  const row = result.rows[0];
  if (!row) return null;
  const [storedId, displayName, databaseUrl, databaseToken, status] = row as SqlValue[];
  if (status !== 'active') throw new Error('La base de datos de este condominio no está activa.');
  return {
    condoId: String(storedId),
    displayName: String(displayName),
    databaseUrl: typeof databaseUrl === 'string' ? databaseUrl : 'local-sqlite',
    databaseToken: typeof databaseToken === 'string' ? databaseToken : 'local-sqlite',
    status: 'active',
  };
}