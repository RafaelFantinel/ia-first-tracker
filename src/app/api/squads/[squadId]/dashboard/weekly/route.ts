import { dashboardWeekly } from "@/server/dashboard";
import { route } from "@/server/http";
import { parseFilters } from "@/server/schemas";

export const GET = route<{ squadId: string }>(async ({ user, params, query }) => ({
  weeks: await dashboardWeekly(user, params.squadId, parseFilters(query)),
}));
