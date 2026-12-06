import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { evidenceFields, signalSummary, tt } from "../../i18n/vi";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { keys, setSignalStatus, type Signal, type SignalStatus } from "./teacherApi";

const show = (v: unknown) => {
  if (v === null || v === undefined) return "—";
  if (Array.isArray(v)) return v.join(", ");
  if (typeof v === "string" && /^\d{4}-\d\d-\d\dT/.test(v)) return new Date(v).toLocaleString("vi-VN");
  if (typeof v === "number") return String(Math.round(v * 100) / 100);
  return String(v);
};

/** One attention signal: neutral summary, canonical evidence, status actions (docs/47 D6). */
export function SignalCard({ classId, signal, onGoTo }: { classId: string; signal: Signal; onGoTo?: (s: Signal) => void }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const change = useMutation({
    mutationFn: (status: SignalStatus) => setSignalStatus(classId, signal.student_id, signal.id, status),
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.all }),
  });
  const ev = signal.evidence as Record<string, unknown>;
  return (
    <Card className={signal.status === "NEW" ? "bg-amber-50/50" : ""} data-testid="signal-card" data-signal-type={signal.signal_type} data-status={signal.status}><CardContent className="space-y-3 pt-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">{tt.signalType[signal.signal_type] ?? signal.signal_type}</span>
            <span className="rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-600">
              {tt.signalStatus[signal.status] ?? signal.status}
            </span>
            <span className="text-xs text-slate-500">
              {new Date(signal.detected_at).toLocaleString("vi-VN")}
            </span>
          </div>
          <p className="mt-2 text-sm">
            {signalSummary(signal.signal_type, ev)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {onGoTo && (
            <Button size="sm" variant="ghost" onClick={() => onGoTo(signal)}>
              {tt.session.goTo}
            </Button>
          )}
          {signal.status === "NEW" ? (
            <>
              <Button size="sm" onClick={() => change.mutate("ACKNOWLEDGED")} disabled={change.isPending}>
                {tt.signalActions.ack}
              </Button>
              <Button size="sm" variant="outline" onClick={() => change.mutate("DISMISSED")} disabled={change.isPending}>
                {tt.signalActions.dismiss}
              </Button>
            </>
          ) : (
            <Button size="sm" variant="outline" onClick={() => change.mutate("NEW")} disabled={change.isPending}>
              {tt.signalActions.reopen}
            </Button>
          )}
        </div>
      </div>
      <table className="text-left text-sm"><tbody>
          {(evidenceFields[signal.signal_type] ?? []).map(([field, caption]) => (
            <tr key={field}>
              <th className="w-44 py-1 pr-3 font-normal text-slate-500">
                {caption}
              </th>
              <td>{show(ev[field])}</td>
            </tr>
          ))}
        </tbody></table>
      <Button size="sm" variant="ghost" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {tt.session.details}
      </Button>
      {open && <div><pre className="overflow-auto rounded-xl bg-slate-100 p-4 text-sm">{JSON.stringify(signal.evidence, null, 2)}</pre>
        <p className="text-xs text-slate-500">
          rule {signal.rule_version ?? "—"}
        </p></div>}
      <ErrorAlert error={change.error} />
    </CardContent></Card>
  );
}
