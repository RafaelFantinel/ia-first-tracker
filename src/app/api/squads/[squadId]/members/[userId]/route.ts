import { route } from "@/server/http";
import { removeMember } from "@/server/squads";

export const DELETE = route<{ squadId: string; userId: string }>(({ user, params }) =>
  removeMember(user, params.squadId, params.userId),
);
