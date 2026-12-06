import { LoaderCircle } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../components/ui/tabs";
import { tt } from "../../i18n/vi";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { PageHeader } from "../../ui/PageHeader";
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
      <div className="space-y-3">
        <Button asChild variant="ghost" size="sm"><Link to="/teacher/problems">{tt.problems.back}</Link></Button>
        <PageHeader
          eyebrow={problem ? "Chỉnh sửa đề bài" : "Tạo học liệu mới"}
          title={problem ? problem.title : tt.problems.create}
          description={problem ? "Hoàn thiện nội dung, bộ kiểm thử và phạm vi phát hành tại đây." : "Tạo khung đề bài trước; testcase và phát hành sẽ mở sau khi lưu."}
          action={problem && <div className="flex items-center gap-2"><span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">{tt.problems.visibility[problem.visibility as keyof typeof tt.problems.visibility]}</span><Button variant="destructive" disabled={remove.isPending} onClick={() => window.confirm(tt.problems.deleteConfirm) && remove.mutate()}>{tt.problems.actions.delete}</Button></div>}
        />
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
