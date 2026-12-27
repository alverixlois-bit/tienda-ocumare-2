import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

function sanitizeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/admin";
  if (raw.startsWith("/admin")) return raw;
  return "/admin";
}

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    return supabaseResponse;
  }

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: Array<{ name: string; value: string; options?: any }>) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  const pathname = request.nextUrl.pathname;

  // Solo consultar Auth y rol en rutas protegidas (/admin) o /login
  if (!pathname.startsWith("/admin") && pathname !== "/login") {
    return supabaseResponse;
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const verificarRolAdmin = async (): Promise<boolean> => {
    if (!user) return false;
    const { data: esAdminRpc, error: rpcErr } = await supabase.rpc("is_admin");
    if (!rpcErr && esAdminRpc === true) return true;

    const { data: perfil } = await supabase
      .from("perfiles_admin")
      .select("grado")
      .eq("id", user.id)
      .maybeSingle();

    return Boolean(perfil && (perfil.grado === 1 || perfil.grado === 2));
  };

  // 1. Proteger /admin exigiendo autenticación + rol válido
  if (pathname.startsWith("/admin")) {
    if (!user) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.searchParams.set("next", pathname);
      return NextResponse.redirect(url);
    }

    const tieneRol = await verificarRolAdmin();
    if (!tieneRol) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.searchParams.set("error", "unauthorized");
      url.searchParams.delete("next");
      return NextResponse.redirect(url);
    }
  }

  // 2. Si ya está autenticado CON rol admin y visita /login, redirigir a /admin
  if (pathname === "/login" && user) {
    const tieneRol = await verificarRolAdmin();
    if (tieneRol) {
      const url = request.nextUrl.clone();
      url.pathname = sanitizeNextPath(request.nextUrl.searchParams.get("next"));
      url.searchParams.delete("next");
      url.searchParams.delete("error");
      return NextResponse.redirect(url);
    }
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
