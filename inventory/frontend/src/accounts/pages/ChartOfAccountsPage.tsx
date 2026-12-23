import { useMemo, useState } from "react";
import { BookText, Lock, Plus } from "lucide-react";
import { useAccounting } from "@/accounts/components/accounting-context";
import { useConfirm } from "@/accounts/components/confirm";
import { Toast } from "@/components/toast";
import { money, today } from "@/accounts/lib/accounting";
import { useAuth } from "@/accounts/lib/auth";
import { useTrialBalance } from "@/accounts/lib/queries/accounting";
import { useAdminLedgers, useSaveLedger, type AdminLedger, type LedgerInput } from "@/accounts/lib/queries/admin";
import { DialogFooter, Empty, Field, Header, Modal, Section, Table, button, input, rowActionError, secondary } from "@/accounts/components/page-kit";

const NATURES = ["asset", "liability", "equity", "income", "expense"] as const;
const CLASSIFICATIONS = ["current", "non_current", "not_applicable"] as const;
type Form = { id?: string; code: string; name: string; nature: string; currentClassification: string; scheduleIIIMap: string; billWise: boolean; openingBalanceEligible: boolean; system: boolean };
const blank: Form = { code: "", name: "", nature: "expense", currentClassification: "not_applicable", scheduleIIIMap: "", billWise: false, openingBalanceEligible: false, system: false };

export default function ChartOfAccountsPage() {
  const { companyId } = useAccounting();
  const { user } = useAuth();
  const canEdit = user?.role === "administrator" || user?.role === "accountant";
  const { data: ledgers, isLoading } = useAdminLedgers(companyId);
  const { data: tb } = useTrialBalance(companyId, today());
  const save = useSaveLedger(companyId);
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState("");
  const [rowError, setRowError] = useState("");
  const [confirm, confirmDialog] = useConfirm();

  const balance = useMemo(() => new Map(tb?.rows.map((r) => [r.ledgerId, Number(r.balance)])), [tb]);
  const maps = useMemo(() => [...new Set(ledgers?.map((l) => l.scheduleIIIMap).filter(Boolean))].sort(), [ledgers]);
  const natural = (l: AdminLedger) => (balance.get(l.id) ?? 0) * (l.nature === "asset" || l.nature === "expense" ? 1 : -1);
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f!, ...patch }));

  const submit = () => {
    if (!form) return;
    if (!form.code.trim() || !form.name.trim()) { setError("Code and name are required."); return; }
    const input: LedgerInput = { code: form.code, name: form.name, nature: form.nature, currentClassification: form.currentClassification, scheduleIIIMap: form.scheduleIIIMap, billWise: form.billWise, openingBalanceEligible: form.openingBalanceEligible };
    setError("");
    save.mutate({ id: form.id, input }, { onSuccess: () => setForm(null), onError: (e) => setError(e instanceof Error ? e.message : "Could not save the ledger") });
  };
  const toggle = (l: AdminLedger) => confirm({
    title: l.active ? "Deactivate this ledger?" : "Reactivate this ledger?",
    message: l.active ? `${l.name} can no longer be used in new entries. Existing entries are kept.` : `${l.name} can be used in new entries again.`,
    confirmLabel: l.active ? "Deactivate" : "Reactivate",
    onConfirm: () => save.mutate({ id: l.id, input: { active: !l.active } }, { onError: rowActionError(setRowError, "Could not update the ledger") }),
  });

  return (
    <div className="space-y-6">
      {rowError && <Toast message={rowError} type="error" onClose={() => setRowError("")} />}
      {confirmDialog}
      <Header title="Chart of Accounts" description="Ledgers for this company, grouped by nature, with current balances."
        action={canEdit && <button className={button} onClick={() => { setError(""); setForm(blank); }}><Plus className="w-4" />New Ledger</button>} />
      {isLoading && <Empty text="Loading ledgers…" />}
      {NATURES.map((nature) => {
        const rows = ledgers?.filter((l) => l.nature === nature) ?? [];
        return !!rows.length && (
          <Section key={nature} title={nature[0].toUpperCase() + nature.slice(1)} description={`${rows.length} ledger${rows.length === 1 ? "" : "s"}`}>
            <Table headers={["Code", "Name", "Classification", "Schedule III", "Active", "Balance", ...(canEdit ? ["Actions"] : [])]}>
              {rows.map((l) => (
                <tr key={l.id} className={l.active ? "" : "text-gray-400"}>
                  <td className="nowrap">{l.code}</td>
                  <td>{l.name}{l.system && <span title="Used by automatic posting: cannot be renamed, deactivated or change nature" className="ml-2 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 ring-1 ring-inset ring-amber-200"><Lock className="h-3 w-3" />System</span>}</td>
                  <td className="capitalize">{l.currentClassification.replace("_", " ")}</td>
                  <td>{l.scheduleIIIMap ?? "—"}</td>
                  <td>{l.active ? "Yes" : "No"}</td>
                  <td className="num">{money(natural(l))}</td>
                  {canEdit && (
                    <td className="acts">
                      <button className={secondary} onClick={() => { setError(""); setForm({ ...l, scheduleIIIMap: l.scheduleIIIMap ?? "" }); }}>Edit</button>
                      {!(l.system && l.active) && <button className={secondary} onClick={() => toggle(l)}>{l.active ? "Deactivate" : "Reactivate"}</button>}
                    </td>
                  )}
                </tr>
              ))}
            </Table>
          </Section>
        );
      })}
      {!isLoading && !ledgers?.length && <Empty text="No ledgers for this company yet." />}
      {form && (
        <Modal title={form.id ? "Edit Ledger" : "New Ledger"} description="Codes and names must be unique within the company." documentNumber={form.code || "NEW"} icon={<BookText className="h-5 w-5" />} onClose={() => setForm(null)}
          footer={<DialogFooter message={form.system ? "System ledger: name and nature are locked." : "Changes are recorded in the activity log."} error={error} busy={save.isPending} secondaryLabel="Cancel" primaryLabel="Save ledger" onSecondary={() => setForm(null)} onPrimary={submit} />}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Code"><input className={input} value={form.code} onChange={(e) => set({ code: e.target.value })} /></Field>
            <Field label="Name"><input className={input} disabled={form.system} value={form.name} onChange={(e) => set({ name: e.target.value })} /></Field>
            <Field label="Nature">
              <select className={input} disabled={form.system} value={form.nature} onChange={(e) => set({ nature: e.target.value })}>{NATURES.map((n) => <option key={n} value={n}>{n}</option>)}</select>
            </Field>
            <Field label="Classification">
              <select className={input} value={form.currentClassification} onChange={(e) => set({ currentClassification: e.target.value })}>{CLASSIFICATIONS.map((c) => <option key={c} value={c}>{c.replace("_", " ")}</option>)}</select>
            </Field>
            <Field label="Schedule III map (pick one or type your own)">
              <input className={input} list="schedule-maps" value={form.scheduleIIIMap} onChange={(e) => set({ scheduleIIIMap: e.target.value })} />
              <datalist id="schedule-maps">{maps.map((m) => <option key={m} value={m!} />)}</datalist>
            </Field>
            <div className="flex flex-col justify-end gap-2 pb-2 text-sm font-semibold text-gray-700">
              <label className="flex items-center gap-2"><input type="checkbox" checked={form.billWise} onChange={(e) => set({ billWise: e.target.checked })} />Bill-wise tracking</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={form.openingBalanceEligible} onChange={(e) => set({ openingBalanceEligible: e.target.checked })} />Eligible for opening balances</label>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
