import { exportEvents } from "@/server/csv";
import { route } from "@/server/http";
import { parseFilters } from "@/server/schemas";

export const GET = route<{ squadId: string }>(({ user, params, query }) =>
  exportEvents(user, params.squadId, parseFilters(query)),
);
