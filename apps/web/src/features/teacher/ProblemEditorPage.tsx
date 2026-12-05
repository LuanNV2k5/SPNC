import { LoaderCircle } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../components/ui/tabs";
import { tt } from "../../i18n/vi";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { ProblemForm } from "./ProblemForm";
import { PublicationsPanel } from "./PublicationsPanel";
import { TestCasesPanel } from "./TestCasesPanel";
import { createProblem, deleteProblem, getProblem, problemKeys, updateProblem } from "./problemApi";
import { draftFromProblem, emptyProblemDraft, problemBody, type ProblemDraft } from "./problemDraft";

export function ProblemEditorPage() {
  const { problemId } = useParams();
  const editing = Boolean(problemId);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const query = useQuery({ queryKey: problemKeys.detail(problemId ?? "new"), queryFn: () => getProblem(problemId!), enabled: editing });
  const save = useMutation({
    mutationFn: (draft: ProblemDraft) => editing ? updateProblem(problemId!, problemBody(draft)) : createProblem(problemBody(draft)),
    onSuccess: (problem) => {
      void qc.invalidateQueries({ queryKey: ["t", "problems"] });
      void qc.invalidateQueries({ queryKey: problemKeys.detail(problem.id) });
      if (!editing) navigate(`/teacher/problems/${problem.id}`, { replace: true });
    },
  });
  const remove = useMutation({
    mutationFn: () => deleteProblem(problemId!),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["t", "problems"] }); navigate("/teacher/problems", { replace: true }); },
  });

  if (editing && query.isPending) return <div className="flex justify-center py-20" role="status" aria-label="Đang tải đề bài"><LoaderCircle className="animate-spin text-blue-600" /></div>;
  if (editing && !query.data) return <ErrorAlert error={query.error} />;
  const problem = query.data;
  const initial = problem ? draftFromProblem(problem) : emptyProblemDraft();

  return (
    <div className="space-y-6">
      <div>
        <Button asChild variant="ghost" size="sm" className="mb-4"><Link to="/teacher/problems">{tt.problems.back}</Link></Button>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-3"><h2 className="text-2xl font-bold tracking-tight">{problem ? problem.title : tt.problems.create}</h2>{problem && <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">{tt.problems.visibility[problem.visibility as keyof typeof tt.problems.visibility]}</span>}</div>
            <p className="mt-2 text-slate-500">{problem ? "Hoàn thiện nội dung, bộ kiểm thử và phân phối bài tập từ một nơi." : "Tạo khung đề bài trước; testcase và phát hành sẽ mở sau khi lưu."}</p>
          </div>
        {problem && <Button variant="destructive" disabled={remove.isPending} onClick={() => window.confirm(tt.problems.deleteConfirm) && remove.mutate()}>{tt.problems.actions.delete}</Button>}
        </div>
      </div>
      <ErrorAlert error={save.error ?? remove.error} />
      {problem ? (
        <Tabs defaultValue="content">
          <TabsList><TabsTrigger value="content">{tt.problems.tabs.content}</TabsTrigger><TabsTrigger value="tests">{tt.problems.tabs.tests}</TabsTrigger><TabsTrigger value="publications">{tt.problems.tabs.publications}</TabsTrigger></TabsList>
          <TabsContent value="content" forceMount className="data-[state=inactive]:hidden"><ProblemForm key={problem.updated_at} initial={initial} submitLabel={tt.problems.actions.save} pending={save.isPending} onSubmit={(draft) => save.mutate(draft)} /></TabsContent>
          <TabsContent value="tests" forceMount className="data-[state=inactive]:hidden"><Card><CardContent className="pt-6"><TestCasesPanel problemId={problem.id} /></CardContent></Card></TabsContent>
          <TabsContent value="publications" forceMount className="data-[state=inactive]:hidden"><Card><CardContent className="pt-6"><PublicationsPanel problem={problem} /></CardContent></Card></TabsContent>
        </Tabs>
      ) : (
        <ProblemForm initial={initial} submitLabel={tt.problems.create} pending={save.isPending} onSubmit={(draft) => save.mutate(draft)} />
      )}
    </div>
  );
}
