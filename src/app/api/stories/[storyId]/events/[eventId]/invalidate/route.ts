import { body, route } from "@/server/http";
import { invalidateBody } from "@/server/schemas";
import { invalidateEvent } from "@/server/stories";

export const POST = route<{ storyId: string; eventId: string }>(async ({ req, user, params }) =>
  invalidateEvent(user, params.storyId, params.eventId, (await body(req, invalidateBody)).reason),
);
