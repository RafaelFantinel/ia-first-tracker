import { route } from "@/server/http";
import { cancelInvite } from "@/server/invites";

export const DELETE = route<{ squadId: string; inviteId: string }>(({ user, params }) =>
  cancelInvite(user, params.squadId, params.inviteId),
);
