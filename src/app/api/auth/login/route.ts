import { NextResponse } from "next/server";
import { login } from "@/server/auth";
import { body, publicRoute } from "@/server/http";
import { loginBody } from "@/server/schemas";

export const POST = publicRoute(async (req) => {
  const { email, password } = await body(req, loginBody);
  // Preenchido pelo proxy da hospedagem.
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  const { user, setCookie } = await login(email, password, ip);
  return NextResponse.json({ user }, { headers: { "Set-Cookie": setCookie } });
});
