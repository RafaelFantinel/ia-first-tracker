import { body, route } from "@/server/http";
import { eventBody } from "@/server/schemas";
import { addEvent, storyEvents } from "@/server/stories";

type P = { storyId: string };
export const GET = route<P>(async ({ user, params }) => ({ events: await storyEvents(user, params.storyId) }));
export const POST = route<P>(
  async ({ req, user, params }) => addEvent(user, params.storyId, await body(req, eventBody)),
  201,
);
