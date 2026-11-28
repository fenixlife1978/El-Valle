import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { tursoExecute } from '@/lib/turso/http';
import { hashPassword, requireAdminSession } from '@/lib/turso/session';
export const runtime = 'nodejs';
const LOCAL = 'local-sqlite';

export async function POST(request: Request) {
  try {
    const session = await requireAdminSession();
    if (session.role !== 'admin' || !session.condoId) return NextResponse.json({ error: 'Solo un administrador de condominio puede crear cuentas administrativas.' }, { status: 403 });
    const body = await request.json();
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return NextResponse.json({ error: 'Correo inválido.' }, { status: 400 });
    if (password.length < 12 || password.length > 200) return NextResponse.json({ error: 'La contraseña debe tener al menos 12 caracteres.' }, { status: 400 });
    const existing = await tursoExecute(LOCAL, LOCAL, 'SELECT user_id FROM auth_users WHERE email=? LIMIT 1', [email]);
    if (existing.rows.length) return NextResponse.json({ error: 'Ese correo ya está registrado.' }, { status: 409 });
    const userId = randomUUID();
    const passwordHash = await hashPassword(password);
    await tursoExecute(LOCAL, LOCAL,
      "INSERT INTO auth_users(user_id,email,password_hash,role,condo_id,active) VALUES(?,?,?,'admin',?,1)",
      [userId, email, passwordHash, session.condoId]);
    return NextResponse.json({ ok: true, userId, email, role: 'admin', name: typeof body.name === 'string' && body.name.trim() ? body.name.trim() : email }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    return NextResponse.json({ error: message === 'UNAUTHORIZED' ? 'Debes iniciar sesión.' : 'No se pudo crear la cuenta.' }, { status: message === 'UNAUTHORIZED' ? 401 : 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await requireAdminSession();
    if (session.role !== 'admin' || !session.condoId) return NextResponse.json({ error: 'Solo el administrador del condominio puede eliminar cuentas administrativas.' }, { status: 403 });
    const body = await request.json().catch(() => ({}));
    const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
    if (!userId || userId.length > 128) return NextResponse.json({ error: 'Identificador de usuario inválido.' }, { status: 400 });
    if (userId === session.userId) return NextResponse.json({ error: 'No puedes eliminar tu propia cuenta.' }, { status: 403 });
    const account = await tursoExecute(LOCAL, LOCAL, 'SELECT role,condo_id FROM auth_users WHERE user_id=? LIMIT 1', [userId]);
    if (account.rows.length) {
      if (String(account.rows[0][0]) !== 'admin' || String(account.rows[0][1] || '') !== session.condoId) {
        return NextResponse.json({ error: 'La cuenta no pertenece a este condominio o no es una cuenta administrativa.' }, { status: 403 });
      }
      await tursoExecute(LOCAL, LOCAL, 'DELETE FROM auth_users WHERE user_id=? AND condo_id=? AND role=\'admin\'', [userId, session.condoId]);
    }
    // El perfil de la persona (propietario o administrador) vive en la base local y se elimina junto con la cuenta.
    await tursoExecute(LOCAL, LOCAL,
      'DELETE FROM app_documents WHERE document_id=? AND collection_name IN (?,?)',
      [userId, 'condominios/' + session.condoId + '/owners', 'condominios/' + session.condoId + '/propietarios']);
    return NextResponse.json({ ok: true, userId });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    return NextResponse.json({ error: message === 'UNAUTHORIZED' ? 'Debes iniciar sesión.' : 'No se pudo eliminar la cuenta.' }, { status: message === 'UNAUTHORIZED' ? 401 : 500 });
  }
}