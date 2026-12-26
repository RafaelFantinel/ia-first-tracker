import { body, route } from "@/server/http";
import { periodBody } from "@/server/schemas";
import { createPeriod, periods } from "@/server/squads";

type P = { squadId: string };
export const GET = route<P>(async ({ user, params }) => ({ periods: await periods(user, params.squadId) }));
export const POST = route<P>(
  async ({ req, user, params }) => createPeriod(user, params.squadId, await body(req, periodBody)),
  201,
);
