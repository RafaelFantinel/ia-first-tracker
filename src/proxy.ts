import { NextResponse, type NextRequest } from "next/server";

/** CSP com nonce por requisição: só executa script que o próprio Next gerou para esta página. */
export function proxy(req: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  // O React só usa eval em desenvolvimento.
  const dev = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev}`,
    // Atributos style (gráficos e arraste) não aceitam nonce.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
  const headers = new Headers(req.headers);
  // O Next lê o nonce daqui para aplicá-lo aos próprios scripts.
  headers.set("Content-Security-Policy", csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("Content-Security-Policy", csp);
  return res;
}

export const config = { matcher: "/((?!api/|_next/static|_next/image|favicon.ico).*)" };
