import { route } from "@/server/http";
import { removeDemo, seedDemo } from "@/server/seed";

/** Cria ou restaura a demonstração de quem chama. */
export const POST = route(({ user }) => seedDemo({ ownerId: user.id }), 201);
export const DELETE = route(async ({ user }) => ({ removed: (await removeDemo(user.id)).length }));
