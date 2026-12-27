"use client";

import React, { useState, useTransition, Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { registrarEventoSesionAction } from "@/actions/auth-audit";
import {
  Lock,
  Mail,
  Eye,
  EyeOff,
  ShieldCheck,
  AlertCircle,
  ArrowRight,
  MessageCircle,
  CheckCircle2,
  ArrowLeft,
} from "lucide-react";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next");
  const nextUrl =
    rawNext && rawNext.startsWith("/admin") && !rawNext.startsWith("//")
      ? rawNext
      : "/admin";
  const errorParam = searchParams.get("error");

  const [modo, setModo] = useState<"login" | "recuperar">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [whatsappSoporte, setWhatsappSoporte] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string | null>(
    errorParam === "unauthorized"
      ? "Tu cuenta no tiene permisos de vendedor/administrador para acceder al panel."
      : errorParam === "reset_invalid"
      ? "El enlace de recuperación expiró o es inválido. Solicita uno nuevo."
      : null
  );
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    const supabase = createClient();
    (supabase as any)
      .from("configuracion_tienda")
      .select("whatsapp_principal, telefono_tienda")
      .eq("id", 1)
      .maybeSingle()
      .then(({ data }: any) => {
        const wa = String(data?.whatsapp_principal || data?.telefono_tienda || "").replace(
          /\D/g,
          ""
        );
        if (wa.length >= 7) setWhatsappSoporte(wa);
      });
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!email.trim() || !password) {
      setErrorMsg("Por favor ingresa tu correo y contraseña.");
      return;
    }

    startTransition(async () => {
      try {
        const supabase = createClient();
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) {
          await registrarEventoSesionAction({
            tipo: "login_fallido",
            email: email.trim(),
            motivo: error.message,
          });
          setErrorMsg(
            error.message.includes("Invalid login credentials")
              ? "Credenciales inválidas. Revisa tu correo y contraseña."
              : error.message
          );
          return;
        }

        const { data: esAdmin, error: roleErr } = await (supabase as any).rpc("is_admin");
        if (roleErr || !esAdmin) {
          await registrarEventoSesionAction({
            tipo: "acceso_denegado",
            email: email.trim(),
            motivo: "Usuario autenticado sin rol en perfiles_admin",
          });
          await supabase.auth.signOut();
          setErrorMsg("Acceso restringido: esta cuenta no tiene rol de vendedor/administrador.");
          return;
        }

        await registrarEventoSesionAction({
          tipo: "login_exitoso",
          email: email.trim(),
        });

        router.push(nextUrl);
        router.refresh();
      } catch (err: unknown) {
        setErrorMsg(err instanceof Error ? err.message : "Error desconocido al iniciar sesión");
      }
    });
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const correo = email.trim();
    if (!correo || !correo.includes("@")) {
      setErrorMsg("Ingresa un correo electrónico válido.");
      return;
    }

    startTransition(async () => {
      try {
        const supabase = createClient();
        const redirectTo = `${window.location.origin}/auth/callback?next=/reset-password`;
        const { error } = await supabase.auth.resetPasswordForEmail(correo, {
          redirectTo,
        });

        if (error) {
          setErrorMsg(error.message);
          return;
        }

        await registrarEventoSesionAction({
          tipo: "password_reset_solicitado",
          email: correo,
          motivo: "Enlace enviado vía Supabase Auth",
        });

        setSuccessMsg(
          "Si el correo está registrado, recibirás un enlace para crear tu nueva contraseña. Revisa también Spam."
        );
      } catch (err: unknown) {
        setErrorMsg(
          err instanceof Error ? err.message : "No se pudo enviar el correo de recuperación."
        );
      }
    });
  };

  const whatsappHref = whatsappSoporte
    ? `https://api.whatsapp.com/send?phone=${whatsappSoporte}&text=${encodeURIComponent(
        `Hola, necesito soporte técnico para acceder al panel administrativo (${email || "sin correo"}).`
      )}`
    : null;

  return (
    <div className="w-full max-w-md bg-neutral-900/90 border border-neutral-800 rounded-2xl p-6 sm:p-7 shadow-2xl backdrop-blur-xl">
      <div className="flex flex-col items-center text-center mb-6">
        <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-500 mb-3">
          <ShieldCheck className="w-8 h-8" />
        </div>
        <h1 className="text-2xl font-bold text-neutral-100 tracking-tight">
          {modo === "login" ? "Acceso Administrativo" : "Recuperar Contraseña"}
        </h1>
        <p className="text-xs sm:text-sm text-neutral-400 mt-1">
          {modo === "login"
            ? "Autenticación segura con Supabase Auth"
            : "Te enviaremos un enlace seguro a tu correo registrado"}
        </p>
      </div>

      {errorMsg && (
        <div className="mb-4 p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 flex items-start gap-2.5 text-red-300 text-xs sm:text-sm">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="mb-4 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-2.5 text-emerald-300 text-xs sm:text-sm">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      {modo === "login" ? (
        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-400 mb-1.5">
              Correo Electrónico
            </label>
            <div className="relative">
              <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu-correo@dominio.com"
                className="w-full pl-10 pr-4 py-3 bg-neutral-950/60 border border-neutral-800 rounded-xl text-neutral-100 placeholder-neutral-600 focus:outline-none focus:ring-2 focus:ring-amber-500/50 focus:border-amber-500 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-400 mb-1.5">
              Contraseña
            </label>
            <div className="relative">
              <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" />
              <input
                type={showPassword ? "text" : "password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full pl-10 pr-10 py-3 bg-neutral-950/60 border border-neutral-800 rounded-xl text-neutral-100 placeholder-neutral-600 focus:outline-none focus:ring-2 focus:ring-amber-500/50 focus:border-amber-500 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-neutral-300"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-neutral-950 font-bold text-sm shadow-lg disabled:opacity-60 flex items-center justify-center gap-2 transition-all"
          >
            {isPending ? (
              <span>Verificando...</span>
            ) : (
              <>
                <span>Iniciar Sesión</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setSuccessMsg(null);
              setModo("recuperar");
            }}
            className="w-full py-2.5 rounded-xl border border-neutral-800 bg-neutral-950/40 hover:border-amber-500/40 text-neutral-300 hover:text-amber-400 font-medium text-xs sm:text-sm transition-colors"
          >
            ¿Olvidaste tu contraseña? Recuperar por correo
          </button>
        </form>
      ) : (
        <form onSubmit={handleResetPassword} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-400 mb-1.5">
              Correo registrado
            </label>
            <div className="relative">
              <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu-correo@dominio.com"
                className="w-full pl-10 pr-4 py-3 bg-neutral-950/60 border border-neutral-800 rounded-xl text-neutral-100 placeholder-neutral-600 focus:outline-none focus:ring-2 focus:ring-amber-500/50 focus:border-amber-500 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold text-sm disabled:opacity-60"
          >
            {isPending ? "Enviando enlace..." : "Enviar enlace de recuperación"}
          </button>

          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setSuccessMsg(null);
              setModo("login");
            }}
            className="w-full py-2.5 rounded-xl border border-neutral-800 text-neutral-400 hover:text-white text-xs flex items-center justify-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Volver al inicio de sesión
          </button>
        </form>
      )}

      {whatsappHref && (
        <div className="mt-4 pt-4 border-t border-neutral-800">
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-2.5 rounded-xl border border-neutral-800 bg-neutral-950/40 hover:border-[#25D366]/40 text-neutral-400 hover:text-[#25D366] text-xs flex items-center justify-center gap-2 transition-colors"
          >
            <MessageCircle className="w-4 h-4" />
            Contactar soporte técnico por WhatsApp
          </a>
        </div>
      )}
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="min-h-[100dvh] bg-neutral-950 flex flex-col items-center justify-center p-4">
      <Suspense
        fallback={
          <div className="w-full max-w-md bg-neutral-900/60 border border-neutral-800 rounded-2xl p-8 text-center text-neutral-400">
            Cargando acceso...
          </div>
        }
      >
        <LoginForm />
      </Suspense>
    </div>
  );
}
