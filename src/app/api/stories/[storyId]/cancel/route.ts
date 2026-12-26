import { body, route } from "@/server/http";
import { cancelBody } from "@/server/schemas";
import { addEvent } from "@/server/stories";

export const POST = route<{ storyId: string }>(async ({ req, user, params }) =>
  addEvent(user, params.storyId, { type: "cancelled", ...(await body(req, cancelBody)) }),
);
