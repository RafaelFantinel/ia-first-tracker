import { body, route } from "@/server/http";
import { createInvite, invites } from "@/server/invites";
import { inviteBody } from "@/server/schemas";

type P = { squadId: string };
export const GET = route<P>(async ({ user, params }) => ({ invites: await invites(user, params.squadId) }));
export const POST = route<P>(
  async ({ req, user, params }) => createInvite(user, params.squadId, await body(req, inviteBody)),
  201,
);
