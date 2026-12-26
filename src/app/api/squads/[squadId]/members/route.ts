import { route } from "@/server/http";
import { members } from "@/server/squads";

export const GET = route<{ squadId: string }>(async ({ user, params }) => ({
  members: await members(user, params.squadId),
}));
