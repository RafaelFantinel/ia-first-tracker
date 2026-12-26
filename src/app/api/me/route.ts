import { squadsOf } from "@/server/auth";
import { route } from "@/server/http";

export const GET = route(async ({ user }) => ({ user, squads: await squadsOf(user.id) }));
