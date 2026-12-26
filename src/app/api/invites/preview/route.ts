import { NextResponse } from "next/server";
import { currentUser } from "@/server/auth";
import { body, publicRoute } from "@/server/http";
import { previewInvite } from "@/server/invites";
import { tokenBody } from "@/server/schemas";

/** Pública: quem recebe o convite pode ainda não ter conta. POST para o token não ir na URL. */
export const POST = publicRoute(async (req) => {
  const { token } = await body(req, tokenBody);
  return NextResponse.json(await previewInvite(await currentUser(req.headers.get("cookie")), token));
});
