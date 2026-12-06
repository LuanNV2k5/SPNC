import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { tt } from "../../i18n/vi";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { createAnnotation, deleteAnnotation, keys, listAnnotations, updateAnnotation, type Annotation, type Signal } from "./teacherApi";
import { ListPager } from "./ListPager";

function Item({ a, onChanged }: { a: Annotation; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(a.content);
  const save = useMutation({ mutationFn: () => updateAnnotation(a.id, text), onSuccess: () => (setEditing(false), onChanged()) });
  const del = useMutation({ mutationFn: () => deleteAnnotation(a.id), onSuccess: onChanged });
  return (
    <Card data-testid="annotation" className="gap-0 bg-slate-50"><CardContent className="space-y-3 pt-6">
      {editing ? (
        <div className="space-y-2">
          <textarea aria-label="Nội dung ghi chú" className="min-h-20 w-full rounded-xl border border-input bg-white p-3 text-sm" value={text} onChange={(e) => setText(e.currentTarget.value)} rows={2} maxLength={5000} />
          <div className="flex gap-2">
            <Button size="sm" onClick={() => save.mutate()} disabled={save.isPending}>
              {tt.annotations.save}
            </Button>
            <Button size="sm" variant="outline" aria-label="Hủy chỉnh sửa" onClick={() => setEditing(false)}>
              ✕
            </Button>
          </div>
        </div>
      ) : (
        <p className="whitespace-pre-wrap text-sm">
          {a.content}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500">
          {new Date(a.updated_at).toLocaleString("vi-VN")}
          {a.signal_id ? ` · ${tt.annotations.forSignal}` : ""}
        </p>
        {!editing && (
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
              {tt.annotations.edit}
            </Button>
            <Button size="sm" variant="ghost" disabled={del.isPending} onClick={() => window.confirm(tt.annotations.deleteConfirm) && del.mutate()}>
              {tt.annotations.delete}
            </Button>
          </div>
        )}
      </div>
      <ErrorAlert error={save.error ?? del.error} />
    </CardContent></Card>
  );
}

/** The teacher's own notes for a student, optionally for one session (docs/47 D8). */
export function Annotations({ studentId, sessionId, signals = [] }: { studentId: string; sessionId?: string; signals?: Signal[] }) {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const key = [...keys.annotations(studentId), sessionId ?? "all", page];
  const list = useQuery({ queryKey: key, queryFn: () => listAnnotations(studentId, sessionId, page) });
  const [text, setText] = useState("");
  const [signalId, setSignalId] = useState<string | null>(null);
  const refresh = () => void qc.invalidateQueries({ queryKey: keys.annotations(studentId) });
  const add = useMutation({
    mutationFn: () => createAnnotation({ student_id: studentId, session_id: sessionId, signal_id: signalId ?? undefined, content: text }),
    onSuccess: () => {
      setText("");
      setSignalId(null);
      setPage(1);
      refresh();
    },
  });

  return (
    <div className="space-y-3">
      <h3 className="font-semibold">{tt.annotations.title}</h3>
      {sessionId && (
        <div className="space-y-2">
          <textarea aria-label={tt.annotations.placeholder} className="min-h-20 w-full rounded-xl border border-input bg-white p-3 text-sm" placeholder={tt.annotations.placeholder} value={text} onChange={(e) => setText(e.currentTarget.value)} rows={2} maxLength={5000} name="annotation" />
          <div className="flex flex-wrap items-center gap-2">
            {signals.length > 0 && (
              <select aria-label={tt.annotations.forSignal} className="h-9 rounded-lg border border-input bg-white px-3 text-sm" value={signalId ?? ""} onChange={(event) => setSignalId(event.currentTarget.value || null)}><option value="">{tt.annotations.forSignal}</option>{signals.map((s) => <option key={s.id} value={s.id}>{tt.signalType[s.signal_type] ?? s.signal_type} · {new Date(s.detected_at).toLocaleTimeString("vi-VN")}</option>)}</select>
            )}
            <Button size="sm" onClick={() => add.mutate()} disabled={!text.trim() || add.isPending}>
              {tt.annotations.add}
            </Button>
          </div>
          <ErrorAlert error={add.error} />
        </div>
      )}
      <ErrorAlert error={list.error} />
      {list.data && list.data.items.length === 0 && <p className="text-sm text-slate-500">{tt.annotations.empty}</p>}
      {list.data?.items.map((a) => <Item key={a.id} a={a} onChanged={refresh} />)}
      {list.data && <ListPager total={list.data.total} page={page} onChange={setPage} />}
    </div>
  );
}
