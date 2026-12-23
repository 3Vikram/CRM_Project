import { useState } from "react";
import { Lock } from "lucide-react";
import { useAccounting } from "@/accounts/components/accounting-context";
import { useConfirm } from "@/accounts/components/confirm";
import { Toast } from "@/components/toast";
import { fmtDate, today } from "@/accounts/lib/accounting";
import { useAuth } from "@/accounts/lib/auth";
import { usePeriodAction, usePeriods } from "@/accounts/lib/queries/admin";
import { DialogFooter, Empty, Field, Header, Modal, Section, Status, Table, button, input, rowActionError, secondary, textarea } from "@/accounts/components/page-kit";

type Dialog = { kind: "lock" } | { kind: "reopen-lock" } | { kind: "reopen-year"; id: string; name: string };
const when = (iso: string | null) => (iso ? fmtDate(iso.slice(0, 10)) : "—");

export default function PeriodsPage() {
  const { companyId } = useAccounting();
  const isAdmin = useAuth().user?.role === "administrator";
  const { data, isLoading } = usePeriods(companyId);
  const act = usePeriodAction(companyId);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [date, setDate] = useState(today());
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [rowError, setRowError] = useState("");
  const [confirm, confirmDialog] = useConfirm();

  const open = (d: Dialog) => { setError(""); setReason(""); setDate(data?.currentLock?.lockedThrough ?? today()); setDialog(d); };
  const submit = () => {
    if (!dialog) return;
    if (!reason.trim()) { setError("A reason is required."); return; }
    const path = dialog.kind === "lock" ? "/periods/lock" : dialog.kind === "reopen-lock" ? "/periods/reopen" : `/financial-years/${dialog.id}/reopen`;
    act.mutate({ path, body: dialog.kind === "lock" ? { lockedThrough: date, reason } : { reason } }, { onSuccess: () => setDialog(null), onError: (e) => setError(e instanceof Error ? e.message : "Could not save") });
  };
  const closeYear = (id: string, name: string) => confirm({
    title: `Close financial year ${name}?`,
    message: "No new entries can be posted into it until it is reopened. Years with draft vouchers, purchase invoices or bank payments cannot be closed.",
    confirmLabel: "Close year", onConfirm: () => act.mutate({ path: `/financial-years/${id}/close` }, { onError: rowActionError(setRowError, "Could not close the year") }),
  });
  const lock = data?.currentLock;

  return (
    <div className="space-y-6">
      {rowError && <Toast message={rowError} type="error" onClose={() => setRowError("")} />}
      {confirmDialog}
      <Header title="Books & Periods" description="Lock books through a date and open or close financial years."
        action={isAdmin && <button className={button} onClick={() => open({ kind: "lock" })}><Lock className="w-4" />Lock books</button>} />
      {isLoading && <Empty text="Loading periods…" />}
      {data && (
        <>
          <Section title="Current lock" description={`Maker-checker approval is ${data.requireMakerChecker ? "required" : "not required"} for this company.`}
            action={isAdmin && lock && <button className={secondary} onClick={() => open({ kind: "reopen-lock" })}>Reopen books</button>}>
            {lock
              ? <p className="text-sm text-gray-700">Books are locked through <b>{fmtDate(lock.lockedThrough)}</b>. <span className="text-gray-500">{lock.reason} · locked {when(lock.lockedAt)}</span></p>
              : <p className="text-sm text-gray-500">Books are open: no period is locked.</p>}
          </Section>
          <Section title="Financial years">
            <Table headers={["Year", "Starts", "Ends", "State", ...(isAdmin ? ["Actions"] : [])]}>
              {data.financialYears.map((y) => (
                <tr key={y.id}>
                  <td>{y.name}</td><td className="nowrap">{fmtDate(y.startsOn)}</td><td className="nowrap">{fmtDate(y.endsOn)}</td>
                  <td><Status value={y.closedAt ? "cancelled" : "posted"} /> <span className="ml-1 text-xs text-gray-500">{y.closedAt ? `Closed ${when(y.closedAt)}` : "Open"}</span></td>
                  {isAdmin && <td className="acts">{y.closedAt
                    ? <button className={secondary} onClick={() => open({ kind: "reopen-year", id: y.id, name: y.name })}>Reopen</button>
                    : <button className={secondary} onClick={() => closeYear(y.id, y.name)}>Close year</button>}</td>}
                </tr>
              ))}
            </Table>
          </Section>
          <Section title="Lock history">
            {data.locks.length ? (
              <Table headers={["Locked through", "Locked", "By", "Reason", "Reopened"]}>
                {data.locks.map((l) => (
                  <tr key={l.id}>
                    <td className="nowrap">{fmtDate(l.lockedThrough)}</td><td className="nowrap">{when(l.lockedAt)}</td><td>{l.lockedBy}</td><td>{l.reason}</td>
                    <td>{l.reopenedAt ? `${when(l.reopenedAt)} by ${l.reopenedBy}: ${l.reopenReason}` : "—"}</td>
                  </tr>
                ))}
              </Table>
            ) : <Empty text="The books have never been locked." />}
          </Section>
        </>
      )}
      {dialog && (
        <Modal onClose={() => setDialog(null)} icon={<Lock className="h-5 w-5" />} documentNumber={dialog.kind === "reopen-year" ? dialog.name : "PERIOD"}
          title={dialog.kind === "lock" ? "Lock books" : dialog.kind === "reopen-lock" ? "Reopen books" : "Reopen financial year"}
          description={dialog.kind === "lock" ? "Nothing dated on or before this date can be posted until the lock is reopened." : "Reopening is recorded in the activity log with your reason."}
          footer={<DialogFooter message="Administrator action, recorded in the activity log." error={error} busy={act.isPending} secondaryLabel="Cancel" primaryLabel={dialog.kind === "lock" ? "Lock books" : "Reopen"} onSecondary={() => setDialog(null)} onPrimary={submit} />}>
          <div className="grid gap-4">
            {dialog.kind === "lock" && <Field label="Lock through"><input type="date" className={input} min={lock?.lockedThrough} value={date} onChange={(e) => setDate(e.target.value)} /></Field>}
            <Field label="Reason"><textarea className={textarea} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          </div>
        </Modal>
      )}
    </div>
  );
}
