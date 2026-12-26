import { NextResponse } from "next/server";
import { login } from "@/server/auth";
import { body, clientIp, publicRoute } from "@/server/http";
import { loginBody } from "@/server/schemas";

export const POST = publicRoute(async (req) => {
  const { email, password } = await body(req, loginBody);
  const { user, setCookie } = await login(email, password, clientIp(req));
  return NextResponse.json({ user }, { headers: { "Set-Cookie": setCookie } });
});
