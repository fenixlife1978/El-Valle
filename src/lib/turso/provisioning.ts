import 'server-only';
import { createHash } from 'node:crypto';
import { tursoExecute } from '@/lib/turso/http';

function databaseName(condoId: string, displayName: string): string {
  const slug = displayName.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'condominio';
  const suffix = createHash('sha256').update(condoId).digest('hex').slice(0, 12);
  return `condo-${slug}-${suffix}`.slice(0, 64);
}

/**
 * Registra un condominio en el registro local de SQLite.
 * Todos los condominios comparten la base local, aislados por el prefijo
 * `condominios/<condoId>/...` de cada colección.
 * Solo servidor: debe invocarse desde un flujo que ya verificó identidad y autorización.
 */
export async function provisionCondoDatabase(input: { condoId: string; displayName: string }): Promise<{ condoId: string; databaseName: string }> {
  const condoId = input.condoId.trim();
  const displayName = input.displayName.trim();
  if (!condoId || condoId.length > 128) throw new Error('Identificador de condominio inválido.');
  if (!displayName || displayName.length > 120) throw new Error('Nombre de condominio inválido.');

  const existing = await tursoExecute('local-sqlite', 'local-sqlite',
    'SELECT status FROM condo_registry WHERE condo_id = ? LIMIT 1', [condoId]);
  if (existing.rows.length) throw new Error('Este condominio ya tiene un registro de base de datos; no se creará otra base automáticamente.');

  const name = databaseName(condoId, displayName);
  await tursoExecute('local-sqlite', 'local-sqlite',
    `INSERT INTO condo_registry (condo_id, display_name, database_url, database_token, status)
     VALUES (?, ?, 'local-sqlite', 'local-sqlite', 'active')`,
    [condoId, displayName]);

  return { condoId, databaseName: name };
}