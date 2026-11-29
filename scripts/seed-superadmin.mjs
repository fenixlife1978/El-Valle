#!/usr/bin/env node
/**
 * Crea la primera cuenta `super-admin` en la base SQLite local.
 *
 * La base (`data/efas-local.db`) está ignorada por Git, así que este script es la
 * forma reproducible de sembrar el acceso inicial en una máquina nueva.
 *
 *   EFAS_BOOTSTRAP_ADMIN_EMAIL="admin@ejemplo.com" \
 *   EFAS_BOOTSTRAP_ADMIN_PASSWORD="contraseña-de-12-o-mas-caracteres" \
 *   npm run seed:superadmin
 *
 * Variables:
 *   EFAS_BOOTSTRAP_ADMIN_EMAIL     (obligatoria)
 *   EFAS_BOOTSTRAP_ADMIN_PASSWORD  (obligatoria, 12–200 caracteres)
 *   LOCAL_SQLITE_PATH              (opcional, por defecto ./data/efas-local.db)
 *
 * Reutiliza el mismo formato de hash que `src/lib/turso/session.ts` (scrypt-v1),
 * por lo que la cuenta puede iniciar sesión en la aplicación sin pasos extra.
 */
import { randomBytes, randomUUID, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';

const scrypt = promisify(scryptCallback);

// Opcional: carga .env.local y .env si dotenv está instalado; el entorno siempre tiene prioridad.
try {
  const { parse } = await import('dotenv');
  for (const file of ['.env.local', '.env']) {
    if (!fs.existsSync(file)) continue;
    const parsed = parse(fs.readFileSync(file));
    for (const [key, value] of Object.entries(parsed)) {
      if (process.env[key] === undefined) process.env[key] = value;
    }
  }
} catch {
  // Sin dotenv: se usan solo las variables del entorno.
}

const databaseFile = process.env.LOCAL_SQLITE_PATH?.trim() || path.join(process.cwd(), 'data', 'efas-local.db');
const email = process.env.EFAS_BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.EFAS_BOOTSTRAP_ADMIN_PASSWORD;

function fail(message) {
  console.error(`✖ ${message}`);
  process.exit(1);
}

async function hashPassword(value) {
  if (value.length < 12 || value.length > 200) {
    fail('EFAS_BOOTSTRAP_ADMIN_PASSWORD debe tener entre 12 y 200 caracteres.');
  }
  const salt = randomBytes(16).toString('base64url');
  const derived = await scrypt(value, salt, 64);
  return `scrypt-v1.${salt}.${derived.toString('base64url')}`;
}

if (!email || !password) {
  fail('Define EFAS_BOOTSTRAP_ADMIN_EMAIL y EFAS_BOOTSTRAP_ADMIN_PASSWORD.');
}
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
  fail('EFAS_BOOTSTRAP_ADMIN_EMAIL no es un correo válido.');
}

const { default: Database } = await import('better-sqlite3');

fs.mkdirSync(path.dirname(databaseFile), { recursive: true });
const db = new Database(databaseFile);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

// Mismo esquema que src/lib/sqlite.ts (idempotente).
db.exec(`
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

try {
  const existing = db.prepare('SELECT email, role FROM auth_users WHERE email = ? LIMIT 1').get(email);
  if (existing) {
    console.log(`• La cuenta ${email} ya existe (rol: ${existing.role}). No se hicieron cambios.`);
    process.exit(0);
  }

  const total = db.prepare('SELECT COUNT(*) AS total FROM auth_users').get().total;
  if (Number(total) > 0) {
    fail('Ya existen cuentas en auth_users. El bootstrap inicial solo crea la primera; usa la API de administración para agregar más.');
  }

  const passwordHash = await hashPassword(password);
  db.prepare(
    "INSERT INTO auth_users (user_id, email, password_hash, role, condo_id, active) VALUES (?, ?, ?, 'super-admin', NULL, 1)"
  ).run(randomUUID(), email, passwordHash);

  console.log(`✔ super-admin creado: ${email}`);
  console.log(`  Base de datos: ${databaseFile}`);
  console.log('  Retira EFAS_BOOTSTRAP_ADMIN_PASSWORD del entorno cuando termines.');
  console.log('  Inicia sesión en /login con ese correo y la contraseña que definiste.');
} catch (error) {
  fail(`No se pudo crear la cuenta: ${error instanceof Error ? error.message : String(error)}`);
} finally {
  db.close();
}
