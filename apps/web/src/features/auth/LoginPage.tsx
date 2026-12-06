import { ArrowRight, BookOpenCheck, Code2, ShieldCheck, Sparkles } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Navigate } from "react-router";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { t } from "../../i18n/vi";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { useAuth } from "./AuthContext";

const benefits = [
  { icon: Code2, title: "Luyện tập trực quan", body: "Viết, chạy và theo dõi kết quả ngay trong một không gian." },
  { icon: BookOpenCheck, title: "Học tập có định hướng", body: "Bài tập, kỳ thi và tiến độ luôn được sắp xếp rõ ràng." },
  { icon: ShieldCheck, title: "An toàn và tin cậy", body: "Mỗi phiên học được bảo vệ và ghi nhận minh bạch." },
];

export function LoginPage() {
  const { status, login } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  if (status === "authenticated") return <Navigate to="/" replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(username, password);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="grid min-h-svh bg-background lg:grid-cols-[1.08fr_0.92fr]">
      <section className="relative hidden overflow-hidden bg-slate-950 px-12 py-10 text-white lg:flex lg:flex-col">
        <div className="absolute -left-24 top-20 size-72 rounded-full bg-blue-500/20 blur-3xl" />
        <div className="absolute -right-20 bottom-10 size-80 rounded-full bg-indigo-500/20 blur-3xl" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,.025)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.025)_1px,transparent_1px)] bg-[size:36px_36px]" />

        <div className="relative flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-xl bg-gradient-to-br from-blue-400 to-indigo-500 shadow-lg shadow-blue-500/20"><Code2 size={24} /></span>
          <div><strong className="block text-lg tracking-tight">SPNC</strong><span className="text-xs text-slate-400">Nền tảng học lập trình</span></div>
        </div>

        <div className="relative my-auto max-w-xl py-16">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-blue-400/20 bg-blue-400/10 px-3 py-1.5 text-xs font-semibold text-blue-200">
            <Sparkles size={14} /> Học tập thông minh hơn mỗi ngày
          </div>
          <h1 className="max-w-[12ch] text-5xl font-bold leading-[1.08] tracking-[-0.045em] xl:text-6xl">
            Biến từng dòng code thành một bước tiến.
          </h1>
          <p className="mt-6 max-w-lg text-base leading-7 text-slate-300">
            Một không gian tập trung dành cho học sinh, giáo viên và quản trị viên — rõ ràng, nhanh chóng và đáng tin cậy.
          </p>
          <div className="mt-10 grid gap-4 xl:grid-cols-3">
            {benefits.map(({ icon: Icon, title, body }) => (
              <div key={title} className="rounded-2xl border border-white/10 bg-white/[0.045] p-4 backdrop-blur-sm">
                <Icon size={20} className="mb-3 text-blue-300" />
                <strong className="block text-sm">{title}</strong>
                <span className="mt-1.5 block text-xs leading-5 text-slate-400">{body}</span>
              </div>
            ))}
          </div>
        </div>
        <p className="relative text-xs text-slate-500">SPNC · Hệ thống chấm bài và quản lý học tập</p>
      </section>

      <section className="relative flex min-h-svh items-center justify-center px-5 py-10 sm:px-10">
        <div className="absolute left-5 top-5 flex items-center gap-2 lg:hidden">
          <span className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground"><Code2 size={19} /></span>
          <strong>SPNC</strong>
        </div>
        <Card className="w-full max-w-[440px] border-slate-200/80 shadow-[0_24px_80px_rgba(15,23,42,.10)]">
          <CardHeader className="px-7 pt-8 sm:px-8">
            <div className="mb-2 grid size-11 place-items-center rounded-xl bg-blue-50 text-blue-600"><ArrowRight size={21} /></div>
            <CardTitle>{t.login.title}</CardTitle>
            <CardDescription>Chào mừng bạn quay lại. Nhập thông tin tài khoản để tiếp tục.</CardDescription>
          </CardHeader>
          <CardContent className="px-7 pb-8 sm:px-8">
            <form onSubmit={submit} className="space-y-5">
              <div className="space-y-2">
                <label className="text-sm font-semibold text-slate-700" htmlFor="username">{t.login.username}</label>
                <Input id="username" value={username} onChange={(event) => setUsername(event.currentTarget.value)} required autoComplete="username" name="username" placeholder="Nhập tên đăng nhập" autoFocus />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-semibold text-slate-700" htmlFor="password">{t.login.password}</label>
                <Input id="password" type="password" value={password} onChange={(event) => setPassword(event.currentTarget.value)} required autoComplete="current-password" name="password" placeholder="Nhập mật khẩu" />
              </div>
              <ErrorAlert error={error} />
              <Button type="submit" size="lg" className="w-full" disabled={busy}>
                {busy ? "Đang đăng nhập…" : t.login.submit}
                {!busy && <ArrowRight aria-hidden="true" />}
              </Button>
            </form>
          </CardContent>
        </Card>
      </section>
    </main>
  );
}
