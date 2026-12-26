import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { currentUser, squadsOf } from "./auth";

export async function pageSession() {
  const user = await currentUser((await cookies()).toString());
  if (!user) redirect("/login");
  return { user, squads: await squadsOf(user.id) };
}
