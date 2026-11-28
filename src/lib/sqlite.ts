import 'server-only';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Base de datos SQLite local (única fuente de datos del sistema).
 * La ruta se puede sobreescribir con LOCAL_SQLITE_PATH; por defecto vive en ./data/efas-local.db
 */
const databaseFile = process.env.LOCAL_SQLITE_PATH?.trim() || path.join(process.cwd(), 'data', 'efas-local.db');

function openDatabase(): Database.Database {
  fs.mkdirSync(path.dirname(databaseFile), { recursive: true });
  const database = new Database(databaseFile);
  database.pragma('journal_mode = WAL');
  database.pragma('foreign_keys = ON');
  database.pragma('busy_timeout = 5000');
  database.exec(`
    CREATE TABLE IF NOT EXISTS auth_users (
      user_id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('super-admin','admin')),
      condo_id TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS condo_registry (
      condo_id TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      database_url TEXT NOT NULL DEFAULT 'local-sqlite',
      database_token TEXT NOT NULL DEFAULT 'local-sqlite',
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('provisioning','active','suspended','failed')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS auth_login_attempts (
      email TEXT PRIMARY KEY,
      attempts INTEGER NOT NULL DEFAULT 0,
      window_started_at INTEGER NOT NULL,
      locked_until INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS app_documents (
      collection_name TEXT NOT NULL,
      document_id TEXT NOT NULL,
      document_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      version INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (collection_name, document_id)
    );

    CREATE TABLE IF NOT EXISTS processed_operations (
      idempotency_key TEXT PRIMARY KEY,
      operation_id TEXT NOT NULL,
      outcome_json TEXT NOT NULL,
      processed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS app_documents_collection_idx ON app_documents(collection_name);
  `);
  return database;
}

// Una sola conexión por proceso, reutilizada incluso entre recargas del servidor en desarrollo.
const globalForSqlite = globalThis as unknown as { __efasLocalDatabase?: Database.Database };
export const localDb: Database.Database = globalForSqlite.__efasLocalDatabase ?? openDatabase();
if (!globalForSqlite.__efasLocalDatabase) globalForSqlite.__efasLocalDatabase = localDb;

export const localDatabasePath = databaseFile;
export type { Database } from 'better-sqlite3';