import { NextResponse } from "next/server";
import { currentUser } from "@/server/auth";
import { body, publicRoute } from "@/server/http";
import { acceptInvite } from "@/server/invites";
import { acceptBody } from "@/server/schemas";

/** Pública: o convite é a autorização. */
export const POST = publicRoute(async (req) => {
  const input = await body(req, acceptBody);
  const { squadId, setCookie } = await acceptInvite(await currentUser(req.headers.get("cookie")), input);
  return NextResponse.json({ squadId }, { headers: setCookie ? { "Set-Cookie": setCookie } : {} });
});
