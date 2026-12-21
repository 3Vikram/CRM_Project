import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useAccounting } from "@/accounts/components/accounting-context";
import { fmtDate } from "@/accounts/lib/accounting";
import { useActivity, type ActivityFilters } from "@/accounts/lib/queries/admin";
import { Empty, Field, Header, Table, input, secondary } from "@/accounts/components/page-kit";
import { useDebounced } from "@/accounts/lib/useDebounced";

const blank: ActivityFilters = { page: 1, entityType: "", action: "", entityId: "", from: "", to: "", actor: "" };
const time = (iso: string) => `${fmtDate(iso.slice(0, 10))} ${new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}`;

export default function ActivityPage() {
  const { companyId } = useAccounting();
  const [f, setF] = useState(blank);
  const typed = useDebounced(f, 300);
  const { data, isLoading, isError, error } = useActivity(companyId, typed);
  const set = (patch: Partial<ActivityFilters>) => setF((cur) => ({ ...cur, page: 1, ...patch }));
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="space-y-6">
      <Header title="Activity Log" description="Who changed what, newest first. Entries cannot be edited or deleted." />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <Field label="Entity type">
          <select className={input} value={f.entityType} onChange={(e) => set({ entityType: e.target.value })}>
            <option value="">All</option>{data?.entityTypes.map((t) => <option key={t} value={t}>{t.replaceAll("_", " ")}</option>)}
          </select>
        </Field>
        <Field label="Action starts with"><input className={input} placeholder="voucher." value={f.action} onChange={(e) => set({ action: e.target.value })} /></Field>
        <Field label="Entity id"><input className={input} value={f.entityId} onChange={(e) => set({ entityId: e.target.value })} /></Field>
        <Field label="Actor (name, email or id)"><input className={input} value={f.actor} onChange={(e) => set({ actor: e.target.value })} /></Field>
        <Field label="From"><input type="date" className={input} value={f.from} onChange={(e) => set({ from: e.target.value })} /></Field>
        <Field label="To"><input type="date" className={input} value={f.to} onChange={(e) => set({ to: e.target.value })} /></Field>
      </div>
      {isLoading && <Empty text="Loading activity…" />}
      {isError && <Empty text={error instanceof Error ? error.message : "Could not load activity"} />}
      {data && !data.items.length && <Empty text="No activity matches these filters." />}
      {!!data?.items.length && (
        <Table headers={["When", "Who", "Action", "Entity", "Details"]}>
          {data.items.map((e) => (
            <tr key={e.id}>
              <td className="nowrap">{time(e.at)}</td>
              <td>{e.actorName ? <><div>{e.actorName}</div><div className="text-xs text-gray-500">{e.actorEmail}</div></> : <span className="font-mono text-xs">{e.actorId}</span>}</td>
              <td className="nowrap">{e.actionLabel}</td>
              <td><div className="capitalize">{e.entityType.replaceAll("_", " ")}</div><div className="font-mono text-xs text-gray-500" title={e.entityId}>{e.entityId.slice(0, 8)}</div></td>
              <td className="text-xs text-gray-600">{e.summary || "—"}</td>
            </tr>
          ))}
        </Table>
      )}
      {data && data.total > 0 && (
        <div className="flex items-center justify-between text-sm text-gray-600">
          <span>{data.total} event{data.total === 1 ? "" : "s"} · page {data.page} of {pages}</span>
          <div className="flex gap-2">
            <button className={secondary} disabled={f.page <= 1} onClick={() => setF({ ...f, page: f.page - 1 })}><ChevronLeft className="w-4" />Newer</button>
            <button className={secondary} disabled={f.page >= pages} onClick={() => setF({ ...f, page: f.page + 1 })}>Older<ChevronRight className="w-4" /></button>
          </div>
        </div>
      )}
    </div>
  );
}
