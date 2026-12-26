import { body, route } from "@/server/http";
import { memberBody } from "@/server/schemas";
import { addMember, members } from "@/server/squads";

type P = { squadId: string };
export const GET = route<P>(async ({ user, params }) => ({ members: await members(user, params.squadId) }));
export const POST = route<P>(
  async ({ req, user, params }) => addMember(user, params.squadId, await body(req, memberBody)),
  201,
);
