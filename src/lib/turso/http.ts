import 'server-only';
import type { Statement } from 'better-sqlite3';
import { localDb } from '@/lib/sqlite';

/**
 * Ejecutor SQL del sistema. Toda la persistencia se resuelve contra la base
 * SQLite local; las credenciales remotas ya no se utilizan.
 */
export type SqlValue = string | number | boolean | null | Uint8Array;

export interface TursoResult {
  columns: string[];
  rows: unknown[][];
  rowsAffected: number;
  lastInsertRowid: string | null;
}

function normalizeArgs(args: SqlValue[]): unknown[] {
  return args.map(value => {
    if (value === undefined) return null;
    if (typeof value === 'boolean') return value ? 1 : 0;
    if (value instanceof Uint8Array) return Buffer.from(value);
    return value;
  });
}

function runStatement(statement: Statement, args: SqlValue[]): TursoResult {
  const params = normalizeArgs(args);
  if (statement.reader) {
    const columns = statement.columns().map(column => column.name);
    const rows = statement.raw(true).all(...params) as unknown[][];
    return { columns, rows, rowsAffected: 0, lastInsertRowid: null };
  }
  const info = statement.run(...params);
  return {
    columns: [],
    rows: [],
    rowsAffected: Number(info.changes ?? 0),
    lastInsertRowid: info.lastInsertRowid == null ? null : String(info.lastInsertRowid),
  };
}

export async function tursoExecute(
  _databaseUrl: string,
  _authToken: string,
  sql: string,
  args: SqlValue[] = []
): Promise<TursoResult> {
  return runStatement(localDb.prepare(sql), args);
}

export interface TursoBatchStatement { sql: string; args?: SqlValue[]; }

/** Ejecuta un grupo de sentencias en una única transacción SQLite; se revierte completa si falla un paso. */
export async function tursoBatch(_databaseUrl: string, _authToken: string, statements: TursoBatchStatement[]): Promise<void> {
  if (!statements.length || statements.length > 600) throw new Error('Lote SQL inválido: máximo 600 sentencias por transacción.');
  const prepared = statements.map(statement => ({ statement: localDb.prepare(statement.sql), args: statement.args || [] }));
  const apply = localDb.transaction(() => {
    for (const step of prepared) runStatement(step.statement, step.args);
  });
  apply();
}