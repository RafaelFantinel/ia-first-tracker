import { dashboardCompare } from "@/server/dashboard";
import { route } from "@/server/http";
import { parseFilters } from "@/server/schemas";

/** Os períodos comparados definem as datas; `from` e `to` não se aplicam aqui. */
export const GET = route<{ squadId: string }>(({ user, params, query }) =>
  dashboardCompare(user, params.squadId, parseFilters(query), {
    baselineId: query.get("baselineId"),
    pilotId: query.get("pilotId"),
  }),
);
