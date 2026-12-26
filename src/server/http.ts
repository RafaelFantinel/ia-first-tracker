import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser, type SessionUser } from "./auth";

const STATUS = {
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VALIDATION_ERROR: 400,
  INVALID_TRANSITION: 409,
  RETURN_REASON_REQUIRED: 422,
  FUTURE_TIMESTAMP: 422,
  TOO_MANY_ATTEMPTS: 429,
  INTERNAL_ERROR: 500,
} as const;
export type ErrorCode = keyof typeof STATUS;

export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details: unknown = null,
  ) {
    super(message);
  }
}

const fail = (e: ApiError) =>
  NextResponse.json({ error: { code: e.code, message: e.message, details: e.details } }, { status: STATUS[e.code] });

function toResponse(e: unknown, req: Request) {
  if (e instanceof ApiError) return fail(e);
  if (e instanceof z.ZodError) {
    const details = e.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
    return fail(new ApiError("VALIDATION_ERROR", "Dados inválidos.", details));
  }
  // Só tipo e código: a mensagem de um erro de banco pode conter valores da consulta.
  const cause = (e as { cause?: { code?: string } })?.cause;
  console.error(`[api] ${req.method} ${new URL(req.url).pathname}`, (e as Error)?.name, cause?.code ?? "");
  return fail(new ApiError("INTERNAL_ERROR", "Erro interno."));
}

type Ctx<P> = { params: Promise<P> };

export function publicRoute(fn: (req: Request) => Promise<Response>) {
  return async (req: Request) => {
    try {
      return await fn(req);
    } catch (e) {
      return toResponse(e, req);
    }
  };
}

/** Toda rota autenticada passa por aqui; a autorização por squad fica nos casos de uso. */
export function route<P extends Record<string, string>>(
  fn: (a: { req: Request; user: SessionUser; params: P; query: URLSearchParams }) => Promise<unknown>,
  status = 200,
) {
  return async (req: Request, ctx: Ctx<P>) => {
    try {
      const user = await currentUser(req.headers.get("cookie"));
      if (!user) throw new ApiError("UNAUTHORIZED", "Faça login para continuar.");
      // Em rota sem segmento dinâmico o Next entrega params indefinido.
      const params = (await ctx.params) ?? ({} as P);
      for (const v of Object.values(params)) {
        if (!z.uuid().safeParse(v).success) throw new ApiError("NOT_FOUND", "Não encontrado.");
      }
      const out = await fn({ req, user, params, query: new URL(req.url).searchParams });
      return out instanceof Response ? out : NextResponse.json(out, { status });
    } catch (e) {
      return toResponse(e, req);
    }
  };
}

/** Preenchido pelo proxy da hospedagem; vazio em uso local. */
export const clientIp = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";

export async function body<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    throw new ApiError("VALIDATION_ERROR", "Corpo da requisição não é um JSON válido.");
  }
  return schema.parse(json);
}
