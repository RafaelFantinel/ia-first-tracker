import { dashboard } from "@/server/dashboard";
import { route } from "@/server/http";
import { parseFilters } from "@/server/schemas";

export const GET = route<{ squadId: string }>(({ user, params, query }) =>
  dashboard(user, params.squadId, parseFilters(query)),
);
