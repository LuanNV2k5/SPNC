import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { difficultyLabel, languageLabel, tt } from "../../i18n/vi";
import { type Language, type ProblemDraft, type Visibility, validateProblemDraft } from "./problemDraft";

interface Props {
  initial: ProblemDraft;
  submitLabel: string;
  pending: boolean;
  onSubmit: (draft: ProblemDraft) => void;
}

const inputClass = "min-h-24 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/10";
const selectClass = "h-11 w-full rounded-xl border border-input bg-background px-3 text-sm";

function Field({ id, label, error, description, children }: { id: string; label: string; error?: string; description?: string; children: ReactNode }) {
  return <div className="space-y-2"><label htmlFor={id} className="block text-sm font-semibold">{label}</label>{description && <p className="text-sm text-slate-500">{description}</p>}{children}{error && <p className="text-sm text-red-600" role="alert">{error}</p>}</div>;
}

export function ProblemForm({ initial, submitLabel, pending, onSubmit }: Props) {
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = <K extends keyof ProblemDraft>(key: K, value: ProblemDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const next = validateProblemDraft(draft);
    setErrors(next);
    if (Object.keys(next).length === 0) onSubmit(draft);
  };
  const toggleLanguage = (language: Language, checked: boolean) => set("languages", checked ? [...draft.languages, language] : draft.languages.filter((item) => item !== language));
  return <form onSubmit={submit} className="space-y-5">
    <div className="grid items-start gap-6 lg:grid-cols-[2fr_1fr]">
      <Card><CardHeader><CardTitle>Nội dung bài tập</CardTitle><CardDescription>Viết rõ yêu cầu và định dạng để học sinh có thể bắt đầu mà không cần giải thích thêm.</CardDescription></CardHeader>
        <CardContent className="space-y-5">
          <Field id="problem-title" label={tt.problems.fields.title} error={errors.title}><Input id="problem-title" name="problem_title" value={draft.title} onChange={(e) => set("title", e.currentTarget.value)} aria-invalid={!!errors.title} required /></Field>
          <Field id="problem-description" label={tt.problems.fields.description} error={errors.description}><textarea id="problem-description" name="problem_description" className={inputClass} rows={7} value={draft.description} onChange={(e) => set("description", e.currentTarget.value)} aria-invalid={!!errors.description} required /></Field>
          <h3 className="border-b border-slate-200 pb-2 text-sm font-semibold text-slate-600">Đặc tả dữ liệu</h3>
          <Field id="problem-input" label={tt.problems.fields.inputFormat} description="Mỗi dòng chứa gì, thứ tự các giá trị ra sao?"><textarea id="problem-input" className={inputClass} rows={3} value={draft.inputFormat} onChange={(e) => set("inputFormat", e.currentTarget.value)} /></Field>
          <Field id="problem-output" label={tt.problems.fields.outputFormat} description="Kết quả cần in và quy tắc định dạng."><textarea id="problem-output" className={inputClass} rows={3} value={draft.outputFormat} onChange={(e) => set("outputFormat", e.currentTarget.value)} /></Field>
          <label htmlFor="problem-require-io-explanation" className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <input id="problem-require-io-explanation" type="checkbox" className="mt-1 size-4 accent-blue-600" checked={draft.requireIoExplanation} onChange={(e) => set("requireIoExplanation", e.currentTarget.checked)} />
            <span><span className="block text-sm font-semibold">Yêu cầu học sinh mô tả đầu vào và đầu ra</span><span className="mt-1 block text-sm text-slate-500">Khi bật, học sinh phải điền cả hai phần trước khi mở trình soạn mã. Nội dung chỉ được ghi nhận, không chấm đúng sai.</span></span>
          </label>
          <Field id="problem-constraints" label={tt.problems.fields.constraints} description="Giới hạn của dữ liệu để định hướng thuật toán."><textarea id="problem-constraints" className={inputClass} rows={3} value={draft.constraints} onChange={(e) => set("constraints", e.currentTarget.value)} /></Field>
        </CardContent>
      </Card>
      <div className="space-y-5"><Card><CardHeader><CardTitle>Thiết lập chấm bài</CardTitle><CardDescription>Cấu hình cách đề xuất hiện và giới hạn thực thi.</CardDescription></CardHeader>
        <CardContent className="space-y-5">
          <Field id="problem-difficulty" label={tt.problems.fields.difficulty}><select id="problem-difficulty" className={selectClass} value={draft.difficulty} onChange={(e) => set("difficulty", e.currentTarget.value as ProblemDraft["difficulty"])}><option value="">Chưa chọn</option>{Object.entries(difficultyLabel).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></Field>
          <Field id="problem-visibility" label={tt.problems.fields.visibility}><select id="problem-visibility" className={selectClass} value={draft.visibility} onChange={(e) => set("visibility", e.currentTarget.value as Visibility)}>{Object.entries(tt.problems.visibility).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></Field>
          <div className="grid grid-cols-2 gap-4"><Field id="time-limit" label={tt.problems.fields.timeLimit} error={errors.timeLimitMs}><Input id="time-limit" type="number" min={1} value={draft.timeLimitMs} onChange={(e) => set("timeLimitMs", Number(e.currentTarget.value) || 0)} aria-invalid={!!errors.timeLimitMs} /></Field><Field id="memory-limit" label={tt.problems.fields.memoryLimit} error={errors.memoryLimitMb}><Input id="memory-limit" type="number" min={1} value={draft.memoryLimitMb} onChange={(e) => set("memoryLimitMb", Number(e.currentTarget.value) || 0)} aria-invalid={!!errors.memoryLimitMb} /></Field></div>
          <fieldset><legend className="mb-2 text-sm font-semibold">{tt.problems.fields.languages}</legend><div className="flex flex-wrap gap-4">{(["CPP17", "PYTHON3"] as const).map((language) => <label className="flex items-center gap-2 text-sm" key={language}><input type="checkbox" className="size-4 accent-blue-600" checked={draft.languages.includes(language)} onChange={(e) => toggleLanguage(language, e.currentTarget.checked)} />{languageLabel[language]}</label>)}</div>{errors.languages && <p className="mt-1 text-sm text-red-600" role="alert">{errors.languages}</p>}</fieldset>
        </CardContent>
      </Card><div className="rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-900"><strong>Gợi ý trước khi lưu</strong><p className="mt-1">Bạn có thể để đề ở chế độ Riêng tư trong lúc hoàn thiện testcase.</p></div></div>
    </div>
    <div className="sticky-save flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-slate-500">Kiểm tra các trường bắt buộc trước khi tiếp tục.</p><Button type="submit" disabled={pending} data-testid="save-problem" size="lg">{submitLabel}</Button></div>
  </form>;
}
