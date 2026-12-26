import { NextResponse } from "next/server";
import { logout } from "@/server/auth";
import { publicRoute } from "@/server/http";

export const POST = publicRoute(async (req) =>
  NextResponse.json({ ok: true }, { headers: { "Set-Cookie": await logout(req.headers.get("cookie")) } }),
);
