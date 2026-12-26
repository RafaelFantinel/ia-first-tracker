import { body, route } from "@/server/http";
import { storyPatch } from "@/server/schemas";
import { storyDetail, updateStory } from "@/server/stories";

type P = { storyId: string };
export const GET = route<P>(({ user, params }) => storyDetail(user, params.storyId));
export const PATCH = route<P>(async ({ req, user, params }) =>
  updateStory(user, params.storyId, await body(req, storyPatch)),
);
