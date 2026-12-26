import { body, route } from "@/server/http";
import { parseFilters, storyBody } from "@/server/schemas";
import { board, createStory } from "@/server/stories";

type P = { squadId: string };
export const GET = route<P>(async ({ user, params, query }) => ({
  stories: await board(user, params.squadId, parseFilters(query)),
}));
export const POST = route<P>(
  async ({ req, user, params }) => createStory(user, params.squadId, await body(req, storyBody)),
  201,
);
