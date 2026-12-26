import { describe, expect, it } from "vitest";
import { csvCell, toCsv } from "@/server/csv";
import { hashPassword, verifyPassword } from "@/server/password";
import { parseFilters, storyBody } from "@/server/schemas";

describe("csv", () => {
  it("escapa separadores e neutraliza fórmulas", () => {
    expect(csvCell('a "b", c')).toBe('"a ""b"", c"');
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell(-1.5)).toBe("-1.50");
    expect(toCsv(["a", "b"], [[1, null]])).toBe("\uFEFFa,b\r\n1,\r\n");
  });
});

describe("senha", () => {
  it("confere e gasta tempo equivalente com usuário inexistente", async () => {
    const hash = await hashPassword("segredo-123");
    expect(await verifyPassword("segredo-123", hash)).toBe(true);
    expect(await verifyPassword("errada", hash)).toBe(false);
    const time = async (h?: string) => {
      const t = performance.now();
      await verifyPassword("errada", h);
      return performance.now() - t;
    };
    expect(await time(undefined)).toBeGreaterThan((await time(hash)) / 3);
  });
});

describe("validação", () => {
  const base = { title: "x", developerId: crypto.randomUUID(), demandType: "bug", complexity: "low" };
  it("aceita só links http(s) e trata vazio como ausente", () => {
    expect(storyBody.safeParse({ ...base, prUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(storyBody.safeParse({ ...base, prUrl: "https://git.local/pr/1", externalUrl: "" }).success).toBe(true);
    expect(storyBody.safeParse({ ...base, title: "  " }).success).toBe(false);
  });
  it("filtro inválido é erro, vazio é ausente", () => {
    expect(parseFilters(new URLSearchParams("complexity=&from=2026-01-01"))).toEqual({ from: "2026-01-01" });
    expect(() => parseFilters(new URLSearchParams("complexity=enorme"))).toThrow();
  });
});
