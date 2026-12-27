import React from "react";
import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/supabase/auth";

export const metadata = {
  title: "Panel ERP Unificado | Encargos Boutique",
  description: "Control privado de Inventario, Pedidos, CRM, Finanzas y Configuración.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const adminSession = await getAdminSession();
  if (!adminSession) {
    redirect("/login?error=unauthorized");
  }

  return (
    <div className="min-h-screen bg-[#0F172A] text-slate-100 flex flex-col font-sans">
      {children}
    </div>
  );
}
