import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LoaderCircle } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { tt } from "../../i18n/vi";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { createTestCase, deleteTestCase, listTestCases, problemKeys, type TestCase, updateTestCase } from "./problemApi";

interface Draft { input: string; expected: string; sample: boolean; weight: number }
const empty = (): Draft => ({ input: "", expected: "", sample: false, weight: 10 });

function DraftFields({ draft, setDraft, prefix, rows = 2 }: { draft: Draft; setDraft: (draft: Draft) => void; prefix: string; rows?: number }) {
  return <div className="space-y-4">
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2"><label className="text-sm font-semibold" htmlFor={prefix + "-input"}>{tt.problems.testCases.input}</label><textarea id={prefix + "-input"} name="test_input" className="w-full rounded-xl border border-input bg-white p-3 font-mono text-sm" rows={rows} value={draft.input} onChange={(e) => setDraft({ ...draft, input: e.currentTarget.value })} /></div>
      <div className="space-y-2"><label className="text-sm font-semibold" htmlFor={prefix + "-expected"}>{tt.problems.testCases.expected}</label><textarea id={prefix + "-expected"} name="test_expected" className="w-full rounded-xl border border-input bg-white p-3 font-mono text-sm" rows={rows} value={draft.expected} onChange={(e) => setDraft({ ...draft, expected: e.currentTarget.value })} required /></div>
    </div>
    <div className="flex flex-wrap items-end gap-4"><label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-blue-600" checked={draft.sample} onChange={(e) => setDraft({ ...draft, sample: e.currentTarget.checked })} />{tt.problems.testCases.isSample}</label><div className="w-36 space-y-2"><label htmlFor={prefix + "-weight"} className="text-sm font-semibold">{tt.problems.testCases.weight}</label><Input id={prefix + "-weight"} type="number" min={0} value={draft.weight} onChange={(e) => setDraft({ ...draft, weight: Number(e.currentTarget.value) || 0 })} /></div></div>
  </div>;
}

function TestCaseItem({ problemId, item }: { problemId: string; item: TestCase }) {
  const qc = useQueryClient();
  const id = useId();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Draft>({ input: item.input_data, expected: item.expected_output, sample: item.is_sample, weight: item.score_weight });
  const refresh = () => void qc.invalidateQueries({ queryKey: problemKeys.testCases(problemId) });
  const update = useMutation({ mutationFn: () => updateTestCase(problemId, item.id, { input_data: draft.input, expected_output: draft.expected, is_sample: draft.sample, score_weight: draft.weight }), onSuccess: () => { setEditing(false); refresh(); } });
  const remove = useMutation({ mutationFn: () => deleteTestCase(problemId, item.id), onSuccess: refresh });
  return <Card data-testid="test-case-item"><CardContent className="space-y-4 pt-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex flex-wrap items-center gap-2"><strong>#{item.order_index}</strong><span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">{item.is_sample ? tt.problems.testCases.sample : tt.problems.testCases.hidden}</span><span className="text-sm text-slate-500">{tt.problems.testCases.weight}: {item.score_weight}</span></div><div className="flex gap-2"><Button size="sm" variant="ghost" onClick={() => setEditing(!editing)}>{editing ? tt.problems.actions.cancel : tt.problems.actions.edit}</Button><Button size="sm" variant="ghost" disabled={remove.isPending} onClick={() => window.confirm(tt.problems.testCases.deleteConfirm) && remove.mutate()}>{tt.problems.actions.delete}</Button></div></div>
    {editing ? <div className="space-y-4"><DraftFields draft={draft} setDraft={setDraft} prefix={id} /><Button size="sm" disabled={!draft.expected.trim() || update.isPending} onClick={() => update.mutate()}>{tt.problems.actions.save}</Button></div> : <div className="grid gap-4 sm:grid-cols-2"><div><p className="text-xs font-semibold text-slate-500">{tt.problems.testCases.input}</p><pre className="code-preview whitespace-pre-wrap">{item.input_data || "∅"}</pre></div><div><p className="text-xs font-semibold text-slate-500">{tt.problems.testCases.expected}</p><pre className="code-preview whitespace-pre-wrap">{item.expected_output}</pre></div></div>}
    <ErrorAlert error={update.error ?? remove.error} />
  </CardContent></Card>;
}

export function TestCasesPanel({ problemId }: { problemId: string }) {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: problemKeys.testCases(problemId), queryFn: () => listTestCases(problemId) });
  const [draft, setDraft] = useState(empty);
  const create = useMutation({ mutationFn: () => createTestCase(problemId, { input_data: draft.input, expected_output: draft.expected, is_sample: draft.sample, score_weight: draft.weight }), onSuccess: () => { setDraft(empty()); void qc.invalidateQueries({ queryKey: problemKeys.testCases(problemId) }); } });
  const submit = (event: FormEvent) => { event.preventDefault(); if (draft.expected.trim()) create.mutate(); };
  return <div className="space-y-6">
    <div><h3 className="text-lg font-semibold">Bộ kiểm thử</h3><p className="mt-1 text-sm text-slate-500">Thêm ít nhất một testcase ví dụ để học sinh hiểu định dạng, sau đó bổ sung các trường hợp ẩn để chấm bài.</p></div>
    <Card className="bg-slate-50"><CardHeader><CardTitle>{tt.problems.testCases.add}</CardTitle><CardDescription>Dữ liệu được so khớp chính xác khi chấm.</CardDescription></CardHeader><CardContent><form onSubmit={submit} className="space-y-4"><DraftFields draft={draft} setDraft={setDraft} prefix="new-test" rows={4} /><Button type="submit" disabled={create.isPending}>+ {tt.problems.testCases.add}</Button></form><ErrorAlert error={create.error} /></CardContent></Card>
    {query.isPending && <div className="flex justify-center py-12" role="status" aria-label="Đang tải bộ kiểm thử"><LoaderCircle className="animate-spin text-blue-600" /></div>}
    <ErrorAlert error={query.error} />
    {query.data?.items.length === 0 && <div className="py-12 text-center"><p className="font-semibold">{tt.problems.testCases.empty}</p><p className="mt-1 text-sm text-slate-500">Testcase mới sẽ xuất hiện tại đây.</p></div>}
    {!!query.data?.items.length && <div className="flex justify-between"><strong>Danh sách testcase</strong><span className="text-sm text-slate-500">{query.data.items.length} testcase</span></div>}
    {query.data?.items.map((item) => <TestCaseItem key={item.id} problemId={problemId} item={item} />)}
  </div>;
}
