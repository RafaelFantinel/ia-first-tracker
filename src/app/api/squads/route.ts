import { squadsOf } from "@/server/auth";
import { body, route } from "@/server/http";
import { squadBody } from "@/server/schemas";
import { createSquad } from "@/server/squads";

export const GET = route(async ({ user }) => ({ squads: await squadsOf(user.id) }));
export const POST = route(async ({ req, user }) => createSquad(user, (await body(req, squadBody)).name), 201);
