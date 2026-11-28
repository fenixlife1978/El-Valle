'use client';

import React, { useEffect } from 'react';
import { useAuth } from "@/hooks/use-auth";
import { useRouter, usePathname, useParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { signOut } from 'firebase/auth';
import { auth } from '@/lib/firebase';

export default function CondoLayout({ children }: { children: React.ReactNode }) {
  const { user, role, loading, activeCondoId } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const params = useParams();

  useEffect(() => {
    // 1. No tomar decisiones si el AuthProvider está en proceso inicial
    if (loading || !params || !pathname) return;

    const condoIdFromUrl = params.condoId as string;

    // 2. Si no hay sesión, al welcome inmediatamente
    if (!user) {
      router.replace('/welcome');
      return;
    }

    // 3. Solo existen accesos super-admin y admin.
    const isSuperAdmin = role === 'super-admin';
    const isAdmin = role === 'admin';

    if (!isSuperAdmin && !isAdmin) {
      console.error("EFAS: Rol sin acceso al condominio.");
      signOut(auth).finally(() => router.replace('/welcome'));
      return;
    }

    // 4. Super Admin puede entrar en modo soporte a cualquier condominio
    if (isSuperAdmin) return;

    // 5. Verificación de congruencia: URL vs Condominio Activo
    if (activeCondoId && activeCondoId !== condoIdFromUrl) {
      console.warn(`EFAS Mismatch: URL=${condoIdFromUrl}, User=${activeCondoId}. Corrigiendo ruta...`);
      router.replace(`/${activeCondoId}/admin/dashboard`);
      return;
    }

    // 6. El administrador solo trabaja en su propio condominio
    if (activeCondoId && pathname.includes(`/${condoIdFromUrl}/owner`)) {
      router.replace(`/${condoIdFromUrl}/admin/dashboard`);
    }
  }, [user, role, loading, pathname, params, router, activeCondoId]);

  // Pantalla de bloqueo mientras se sincroniza TODO (Auth + base local)
  if (loading) {
    return (
      <div className="h-screen flex flex-col items-center justify-center bg-[#1A1D23]">
        <div className="relative mb-4">
          <Loader2 className="animate-spin text-[#F28705] h-12 w-12" />
          <div className="absolute inset-0 bg-[#F28705]/20 blur-xl rounded-full animate-pulse"></div>
        </div>
        <p className="text-[10px] font-black uppercase tracking-[0.4em] text-white/30 animate-pulse">
          Sincronizando Acceso EFAS...
        </p>
      </div>
    );
  }

  if (!pathname || !params) return null;

  return <>{children}</>;
}