import { route } from "@/server/http";
import { deletePeriod } from "@/server/squads";

export const DELETE = route<{ squadId: string; periodId: string }>(({ user, params }) =>
  deletePeriod(user, params.squadId, params.periodId),
);
