import { NextResponse } from "next/server";
import { changePassword } from "@/server/auth";
import { body, clientIp, route } from "@/server/http";
import { passwordBody } from "@/server/schemas";

export const POST = route(async ({ req, user }) => {
  const { currentPassword, newPassword } = await body(req, passwordBody);
  const setCookie = await changePassword(user, currentPassword, newPassword, clientIp(req));
  return NextResponse.json({ ok: true }, { headers: { "Set-Cookie": setCookie } });
});
