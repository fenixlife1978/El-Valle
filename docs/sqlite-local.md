# Persistencia local y control de acceso

EFAS CondoSys trabaja **única y exclusivamente con una base SQLite local**. No se usan bases Turso, Firebase ni ningún servicio de datos remoto.

## Base de datos

- Archivo por defecto: `data/efas-local.db` (ignorado por Git).
- Ruta alternativa: variable `LOCAL_SQLITE_PATH`.
- Conexión: `src/lib/sqlite.ts` (una sola conexión por proceso, WAL activado).
- Ejecutor SQL: `src/lib/turso/http.ts` (conserva la API `tursoExecute` / `tursoBatch`, ahora contra SQLite local).
- Registro de condominios: `src/lib/turso/registry.ts` y `src/lib/turso/provisioning.ts`.

Tablas creadas automáticamente:

| Tabla | Uso |
| --- | --- |
| `auth_users` | Cuentas de acceso (`super-admin`, `admin`). |
| `condo_registry` | Condominios registrados y su estado. |
| `auth_login_attempts` | Bloqueo por intentos fallidos. |
| `app_documents` | Documentos de la aplicación (`collection_name`, `document_id`, JSON, versión). |
| `processed_operations` | Idempotencia de la cola offline. |

Los condominios conviven en el mismo archivo y quedan aislados por el prefijo `condominios/<condoId>/...` de cada colección.

## Variables de entorno

Solo es obligatoria `SESSION_SECRET` (mínimo 32 caracteres) para firmar la cookie de sesión.

```bash
SESSION_SECRET="cadena-aleatoria-de-al-menos-32-caracteres"
# opcional
LOCAL_SQLITE_PATH="/ruta/absoluta/efas-local.db"
```

Variables de bootstrap (solo para crear la primera cuenta y luego deben retirarse):

```bash
EFAS_BOOTSTRAP_ADMIN_EMAIL="admin@ejemplo.com"
EFAS_BOOTSTRAP_ADMIN_PASSWORD="contraseña-de-12-o-mas-caracteres"
EFAS_BOOTSTRAP_TOKEN="token-aleatorio-de-al-menos-32-caracteres"
```

`POST /api/auth/bootstrap` con la cabecera `x-bootstrap-token` crea el primer `super-admin`. Solo funciona si `auth_users` está vacía.

### Sembrar desde la línea de comandos

Como `data/efas-local.db` está ignorado por Git, en una máquina nueva la cuenta inicial se crea con el script versionado `scripts/seed-superadmin.mjs`, sin necesidad de levantar el servidor:

```bash
EFAS_BOOTSTRAP_ADMIN_EMAIL="admin@ejemplo.com" \
EFAS_BOOTSTRAP_ADMIN_PASSWORD="contraseña-de-12-o-mas-caracteres" \
npm run seed:superadmin
```

- Crea el esquema si la base no existe y respeta `LOCAL_SQLITE_PATH`.
- Usa el mismo hash `scrypt-v1` que el login, así que la cuenta sirve de inmediato.
- Si la cuenta ya existe, no hace cambios; si ya hay otras cuentas, se niega a continuar.

## Roles

- `super-admin`: administra el registro de condominios y puede entrar en modo soporte.
- `admin`: opera únicamente el condominio al que pertenece su cuenta.

No existe el rol `owner` para iniciar sesión: los propietarios son registros de datos que el administrador gestiona desde **Personas** (deudas, propiedades, reportes), sin credenciales de acceso.

Toda la API de datos (`/api/data/[...]`, `/api/offline/sync`, `/api/admin/users`, `/api/super-admin/condos`) rechaza cualquier sesión que no sea `super-admin` o `admin`.
