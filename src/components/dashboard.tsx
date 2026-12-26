"use client";
import Link from "next/link";
import { useState } from "react";
import {
  type FlowStage, COMPLEXITY_LABEL, DEMAND_LABEL, LEVEL_LABEL, PERIOD_LABEL, REASON_LABEL, SEVERITY_LABEL, STAGE_LABEL,
} from "@/domain/constants";
import type { ComparisonRow, Stat, Summary } from "@/domain/metrics";
import type { CompareData, DashboardData, WeeklyData } from "@/server/dashboard";
import type { Member, Period } from "@/server/squads";
import { useApi, type Json } from "./api";
import { day, decimal, hours, percent, signed } from "./format";
import { useSquad } from "./squad-context";
import { ErrorNote, inputClass, Panel, Tag } from "./ui";

const EMPTY = { from: "", to: "", developerId: "", level: "", demandType: "", complexity: "", skill: "" };
type Filter = typeof EMPTY;
const query = (f: Partial<Filter>) => new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();

const SMALL = "Menos de 5 observações: trate como indício, não como conclusão";
const SmallTag = () => (
  <Tag warn title={SMALL}>
    amostra pequena
  </Tag>
);

export function Dashboard() {
  const { squad } = useSquad();
  const base = `/api/squads/${squad.id}`;
  const [f, setF] = useState<Filter>(EMPTY);
  const [pair, setPair] = useState({ baselineId: "", pilotId: "" });
  const set = (patch: Partial<Filter>) => setF((old) => ({ ...old, ...patch }));

  const q = query(f);
  const { from: _from, to: _to, ...noDates } = f;
  const main = useApi<DashboardData>(`${base}/dashboard?${q}`);
  const cmp = useApi<CompareData>(`${base}/dashboard/compare?${query({ ...noDates, ...pair })}`);
  const week = useApi<{ weeks: WeeklyData }>(`${base}/dashboard/weekly?${q}`);
  const { data: people } = useApi<{ members: Member[] }>(`${base}/members`);
  const { data: saved } = useApi<{ periods: Period[] }>(`${base}/periods`);

  const s = main.data?.summary;
  const periods = saved?.periods ?? [];
  const current = periods.find((p) => p.startsOn === f.from && p.endsOn === f.to);

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold">Dashboard</h1>
        <p className="flex flex-wrap gap-x-3 text-muted">
          Baixar CSV:
          {[
            ["stories", "histórias"],
            ["events", "eventos"],
            ["weekly", "resumo semanal"],
          ].map(([name, label]) => (
            <a key={name} href={`${base}/export/${name}.csv?${q}`} className="text-accent underline" download>
              {label}
            </a>
          ))}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
        <Select
          label="Período"
          value={current?.id ?? ""}
          all={f.from || f.to ? "Personalizado" : "Todo o histórico"}
          options={periods.map((p) => [p.id, p.name])}
          onChange={(id) => {
            const p = periods.find((x) => x.id === id);
            set({ from: p?.startsOn ?? "", to: p?.endsOn ?? "" });
          }}
        />
        {(["from", "to"] as const).map((k) => (
          <label key={k} className="min-w-0 text-xs text-muted">
            {k === "from" ? "De" : "Até"}
            <input type="date" value={f[k]} onChange={(e) => set({ [k]: e.target.value })} className={`${inputClass} text-sm text-ink`} />
          </label>
        ))}
        <Select
          label="Dev"
          value={f.developerId}
          options={(people?.members ?? []).filter((m) => m.role !== "qa").map((m) => [m.userId, m.name])}
          onChange={(developerId) => set({ developerId })}
        />
        <Select label="Nível" value={f.level} options={Object.entries(LEVEL_LABEL)} onChange={(level) => set({ level })} />
        <Select label="Tipo" value={f.demandType} options={Object.entries(DEMAND_LABEL)} onChange={(demandType) => set({ demandType })} />
        <Select label="Complexidade" value={f.complexity} options={Object.entries(COMPLEXITY_LABEL)} onChange={(complexity) => set({ complexity })} />
        <Select
          label="Skill"
          value={f.skill}
          options={[["__none__", "Sem skill"], ...(main.data?.skills ?? []).map((x): [string, string] => [x, x])]}
          onChange={(skill) => set({ skill })}
        />
      </div>
      <p className="text-xs text-muted">
        A história entra no período em que começou o desenvolvimento. As durações são em horas corridas, incluindo noites
        e fins de semana. Os números descrevem o fluxo da squad e não servem para comparar pessoas.
        {q && (
          <button type="button" onClick={() => setF(EMPTY)} className="ml-2 text-accent underline">
            Limpar filtros
          </button>
        )}
      </p>
      <ErrorNote>{main.error || cmp.error || week.error}</ErrorNote>
      {!main.data && !main.error && <p className="text-muted">Carregando…</p>}

      {s && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
            <Tile label="Histórias" value={String(s.counts.stories)}>
              {s.counts.started} iniciadas, {s.counts.approved} aprovadas
              {s.counts.cancelled > 0 && `; ${s.counts.cancelled} canceladas de fora`}
            </Tile>
            <StatTile label="Lead time total (mediana)" stat={s.leadTime} show={hours} mean />
            <StatTile label="Demanda → PR (mediana)" stat={s.devToPr} show={hours} mean />
            <StatTile label="Fila QA (mediana)" stat={s.qaQueue} show={hours} mean hint="Soma das passagens pela fila em cada história" />
            <StatTile label="QA → aprovação (mediana)" stat={s.qaToApproval} show={hours} mean />
            <Tile label="Voltas por história (média)" value={decimal(s.returnsPerStory.mean)} small={s.returnsPerStory.small}>
              mediana {decimal(s.returnsPerStory.value)} · n = {s.returnsPerStory.n} aprovadas
            </Tile>
            <StatTile label="Aprovadas sem volta" stat={s.noReturn} show={percent} />
            <Tile label="Defeitos escapados" value={String(s.defects.total)} small={s.defects.storiesWithDefect.small}>
              {s.defects.bySeverity.filter((d) => d.count).map((d) => `${SEVERITY_LABEL[d.severity].toLowerCase()}: ${d.count}`).join(", ") || "nenhum"}
              {" · "}
              {percent(s.defects.storiesWithDefect.value)} das aprovadas, n = {s.defects.storiesWithDefect.n}
            </Tile>
            <StatTile label="Com evidência de teste" stat={s.testEvidence} show={percent} />
            <StatTile label="Plano revisado pelo tech lead" stat={s.planReviewed} show={percent} />
          </div>

          <Panel
            title="Tempo por etapa"
            note={`Só histórias aprovadas (n = ${s.counts.approved}), somando todas as passagens por cada etapa. Juntas, as etapas formam o lead time total.`}
          >
            <Stages stages={s.stages} />
          </Panel>

          <Panel
            title="Linha de base x piloto"
            note="Usa as datas dos períodos cadastrados e os demais filtros acima. Diferença entre períodos não prova causa: confira se o mix de tipo e complexidade é parecido."
          >
            <Comparison data={cmp.data} periods={periods} pair={pair} setPair={setPair} settingsHref={`/squads/${squad.id}/settings`} />
          </Panel>

          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Panel title="Motivos de volta" note={`n = ${s.returnReasons.total} devoluções`}>
              {s.returnReasons.total === 0 && <p className="text-muted">Nenhuma devolução neste recorte.</p>}
              <ul className="space-y-2">
                {s.returnReasons.items.map((r) => {
                  const share = (r.count / s.returnReasons.total) * 100;
                  return (
                    <li
                      key={r.reason}
                      title={`${REASON_LABEL[r.reason]}: ${r.count} de ${s.returnReasons.total} (${percent(share)})`}
                      className="grid grid-cols-[7rem_1fr_4.5rem] items-center gap-2"
                    >
                      <span>{REASON_LABEL[r.reason]}</span>
                      <span className="block h-4">
                        <span
                          className="block h-full rounded-r bg-mark"
                          style={{ width: `${(r.count / s.returnReasons.items[0]!.count) * 100}%` }}
                        />
                      </span>
                      <span className="text-right tabular-nums">
                        {r.count} <span className="text-muted">({percent(share)})</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </Panel>
            <Panel title="Paradas há mais tempo" note="Situação de agora, até 3 por etapa. O filtro de período não se aplica.">
              {main.data!.stalled.length === 0 && <p className="text-muted">Nenhuma história em andamento.</p>}
              <div className="space-y-3">
                {main.data!.stalled.map((g) => (
                  <div key={g.stage}>
                    <h3 className="text-xs font-medium text-muted">
                      {STAGE_LABEL[g.stage]} ({g.total})
                    </h3>
                    <ul>
                      {g.items.map((i) => (
                        <li key={i.id} className="flex justify-between gap-3 py-0.5">
                          <Link href={`/squads/${squad.id}/stories/${i.id}`} className="truncate hover:underline">
                            {i.title}
                          </Link>
                          <span className="whitespace-nowrap tabular-nums">{hours(i.hours)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </Panel>
          </div>

          <Panel title="Por semana" note="Semana em que o desenvolvimento começou. Entre parênteses, o n de cada valor.">
            <Weekly weeks={week.data?.weeks ?? []} />
          </Panel>
        </>
      )}
    </div>
  );
}

function Select({
  label, value, options, onChange, all = "Todos",
}: {
  label: string;
  value: string;
  options: [string, string][];
  onChange: (v: string) => void;
  all?: string;
}) {
  return (
    <label className="min-w-0 text-xs text-muted">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className={`${inputClass} text-sm text-ink`}>
        <option value="">{all}</option>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

function Tile({ label, value, small, children, hint }: { label: string; value: string; small?: boolean; children: React.ReactNode; hint?: string }) {
  return (
    <div title={hint} className="flex flex-col rounded-lg border border-line bg-card p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      <p className="mt-auto pt-1 text-xs text-muted">{children}</p>
      {small && (
        <p className="mt-1.5">
          <SmallTag />
        </p>
      )}
    </div>
  );
}

function StatTile({ label, stat, show, mean, hint }: { label: string; stat: Stat; show: (v: number | null) => string; mean?: boolean; hint?: string }) {
  return (
    <Tile label={label} value={show(stat.value)} small={stat.small} hint={hint}>
      {mean && stat.n > 0 && `média ${show(stat.mean)} · `}n = {stat.n}
    </Tile>
  );
}

const ROW_LABEL: Record<string, string> = {
  leadTime: "Lead time total (mediana)",
  devToPr: "Demanda → PR (mediana)",
  prWait: "Espera no PR (mediana)",
  qaQueue: "Fila QA (mediana)",
  qaWork: "Em QA, sem o retorno (mediana)",
  rework: "Retrabalho após volta (mediana)",
  qaToApproval: "QA → aprovação (mediana)",
  returnsPerStory: "Voltas por história (média)",
  noReturn: "Aprovadas sem volta",
  storiesWithDefect: "Aprovadas com defeito escapado",
  testEvidence: "Com evidência de teste",
  planReviewed: "Plano revisado pelo tech lead",
};
const SHOW = { hours, percent, count: decimal };

function Comparison({
  data, periods, pair, setPair, settingsHref,
}: {
  data: Json<CompareData> | undefined;
  periods: Json<Period>[];
  pair: { baselineId: string; pilotId: string };
  setPair: (p: { baselineId: string; pilotId: string }) => void;
  settingsHref: string;
}) {
  if (!data) return <p className="text-muted">Carregando…</p>;
  if (!data.rows) {
    return (
      <p>
        Cadastre um período de linha de base e um de piloto em{" "}
        <Link href={settingsHref} className="text-accent underline">
          Squad
        </Link>{" "}
        para comparar.
      </p>
    );
  }
  const head = (kind: "baseline" | "pilot") => {
    const p = data[kind] as Json<Period>;
    const options = periods.filter((x) => x.kind === kind);
    const key = `${kind}Id` as const;
    return (
      <th scope="col" className="px-3 py-2 text-right align-bottom font-medium">
        <span className="block">{PERIOD_LABEL[kind]}</span>
        {options.length > 1 && (
          <select
            aria-label={`Período de ${PERIOD_LABEL[kind].toLowerCase()}`}
            value={pair[key] || p.id}
            onChange={(e) => setPair({ ...pair, [key]: e.target.value })}
            className="rounded border border-line bg-card px-1"
          >
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        )}
        <span className="block text-xs font-normal text-muted">
          {day(p.startsOn)} a {day(p.endsOn)}
        </span>
      </th>
    );
  };
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[40rem]">
        <thead>
          <tr className="border-b border-line">
            <th scope="col" className="py-2 text-left align-bottom font-medium">Métrica</th>
            {head("baseline")}
            {head("pilot")}
            <th scope="col" className="py-2 pl-3 text-right align-bottom font-medium">Variação</th>
          </tr>
        </thead>
        <tbody>
          {data.rows.map((r) => (
            <tr key={r.key} className="border-b border-line last:border-0">
              <th scope="row" className="py-2 text-left font-normal">{ROW_LABEL[r.key]}</th>
              {[r.baseline, r.pilot].map((c, i) => (
                <td key={i} className="px-3 py-2 text-right tabular-nums">
                  {SHOW[r.unit](c.value)} <span className="text-xs text-muted">n = {c.n}</span>
                </td>
              ))}
              <td className="py-2 pl-3 text-right tabular-nums">
                <Delta row={r} /> {r.small && <SmallTag />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const STAGE_HINT: Record<FlowStage, string> = {
  in_dev: "Refinar, investigar e codar",
  pr_open: "Esperando revisão e envio ao QA",
  qa_queue: "Esperando alguém do QA começar",
  in_qa: "QA testando",
  returned: "Dev corrigindo, só em histórias que voltaram",
};

function Stages({ stages }: { stages: Summary["stages"] }) {
  const max = Math.max(...stages.map((x) => x.sharePct ?? 0));
  if (!max) return <p className="text-muted">Nenhuma história aprovada neste recorte.</p>;
  return (
    <ul className="space-y-3">
      {stages.map(({ stage, time, sharePct }) => (
        <li key={stage} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 md:grid-cols-[17rem_1fr_15rem]">
          <span>
            {STAGE_LABEL[stage]} {sharePct === max && <Tag warn>maior parcela</Tag>}
            <span className="block text-xs text-muted">{STAGE_HINT[stage]}</span>
          </span>
          <span className="order-last col-span-2 flex items-center gap-2 md:order-none md:col-span-1">
            <span className="h-4 rounded-r bg-mark" style={{ width: `${((sharePct ?? 0) / max) * 85}%` }} />
            <span className="tabular-nums">{percent(sharePct)}</span>
          </span>
          <span className="text-right tabular-nums">
            mediana {hours(time.value)} <span className="text-xs text-muted">n = {time.n}</span>
            {time.small && (
              <span className="block">
                <SmallTag />
              </span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Delta({ row }: { row: ComparisonRow }) {
  const { baseline: b, pilot: p, deltaPct } = row;
  if (b.value === null || p.value === null) return <span className="text-muted">sem dados</span>;
  const diff = p.value - b.value;
  if (diff === 0) return <span className="text-muted">igual</span>;
  const better = row.lowerIsBetter === null ? null : diff < 0 === row.lowerIsBetter;
  const points = row.unit === "percent" ? `${signed(diff)} p.p.` : null;
  const relative = deltaPct === null ? null : `${signed(deltaPct)}%`;
  return (
    <span className={better === null ? "" : better ? "text-good" : "text-bad"}>
      {relative ?? points ?? signed(diff, 2)}
      {relative && points && <span className="text-xs"> ({points})</span>}{" "}
      {better !== null && (better ? "melhor" : "pior")}
    </span>
  );
}

function Weekly({ weeks }: { weeks: Json<WeeklyData> }) {
  if (!weeks.length) return <p className="text-muted">Nenhuma história neste recorte.</p>;
  const cell = (stat: Stat, show: (v: number | null) => string, value = stat.value) => (
    <td className="px-3 py-1.5 text-right tabular-nums">
      {show(value)} <span className="text-xs text-muted">({stat.n})</span>
    </td>
  );
  const heads = ["Histórias", "Aprovadas", "Lead time", "Demanda → PR", "Fila QA", "Voltas (média)", "Sem volta", "Evidência", "Defeitos"];
  return (
    <div className="max-h-[32rem] overflow-auto">
      <table className="w-full min-w-[58rem]">
        <thead className="sticky top-0 bg-card">
          <tr>
            <th scope="col" className="py-1.5 text-left font-medium">Início</th>
            {heads.map((h) => (
              <th key={h} scope="col" className="px-3 py-1.5 text-right font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...weeks].reverse().map((w) => (
            <tr key={w.week} className="border-t border-line">
              <th scope="row" className="py-1.5 text-left font-normal tabular-nums">{day(w.week)}</th>
              <td className="px-3 text-right tabular-nums">{w.counts.stories}</td>
              <td className="px-3 text-right tabular-nums">{w.counts.approved}</td>
              {cell(w.leadTime, hours)}
              {cell(w.devToPr, hours)}
              {cell(w.qaQueue, hours)}
              {cell(w.returnsPerStory, decimal, w.returnsPerStory.mean)}
              {cell(w.noReturn, percent)}
              {cell(w.testEvidence, percent)}
              <td className="px-3 text-right tabular-nums">{w.defects.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
