import bcrypt from "bcryptjs";

const COST = 12;
export const hashPassword = (plain: string) => bcrypt.hash(plain, COST);

// Compara sempre com algum hash, para o tempo de resposta não revelar se o e-mail existe.
const DUMMY = "$2b$12$C6UzMDM.H6dfI/f/IKcEeO7ZbWJ0Yk1Zk6p6mJ0u0J8mJzJ5v7w4K";
export async function verifyPassword(plain: string, hash: string | undefined) {
  const ok = await bcrypt.compare(plain, hash ?? DUMMY);
  return ok && hash !== undefined;
}
