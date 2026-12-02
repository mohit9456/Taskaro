import { NextResponse, type NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";

export async function middleware(req: NextRequest) {
  const path = req.nextUrl.pathname;

  // ⛔ Never touch next-auth routes
  if (path.startsWith("/api/auth")) {
    return NextResponse.next();
  }

  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  const isHttps =
    req.nextUrl.protocol === "https:" ||
    req.headers.get("x-forwarded-proto") === "https";

  let token = await getToken({
    req,
    secret,
    secureCookie: isHttps,
  });

  // Fallback check in case proxy protocol header differs from cookie prefix
  if (!token) {
    token = await getToken({
      req,
      secret,
      secureCookie: !isHttps,
    });
  }

  // 🔒 Protect secure APIs
  if (path.startsWith("/api/secure")) {
    if (!token) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const headers = new Headers(req.headers);
    headers.set("x-user-email", token.email || "");
    headers.set("x-user-role", (token.role as string) || "");
    headers.set("x-user-id", (token.id as string) || (token.sub as string) || "");

    return NextResponse.next({
      request: { headers },
    });
  }

  // 🔒 Protect frontend routes
  if (path.startsWith("/dashboard") || path.startsWith("/admin") || path.startsWith("/join")) {
    if (!token) {
      return NextResponse.redirect(
        new URL("/auth/login", req.url)
      );
    }

    // optional: admin-only
    if (path.startsWith("/admin") && token.role !== "admin") {
      return NextResponse.redirect(
        new URL("/dashboard", req.url)
      );
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/join/:path*",
    "/admin/:path*",
    "/api/secure/:path*",
  ],
};

