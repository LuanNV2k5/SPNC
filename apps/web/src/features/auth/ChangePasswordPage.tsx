import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { api, call } from "../../api/client";
import { ApiError } from "../../api/errors";
import { t } from "../../i18n/vi";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { useAuth } from "./AuthContext";

export function ChangePasswordPage() {
  const { status, user, login } = useAuth();
  const navigate = useNavigate();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  if (status === "anonymous" || !user) return <Navigate to="/login" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (next !== confirm) {
      setError(new ApiError(null, "VALIDATION_ERROR", t.changePassword.mismatch, ""));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await call(api.POST("/api/v1/auth/change-password", { body: { current_password: current, new_password: next } }));
      // The server revoked every refresh session (docs/46 F4): log in again with the new password
      await login(user.username, next);
      navigate("/", { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-svh items-center justify-center bg-background px-4 py-10">
      <Card className="w-full max-w-md shadow-lg">
        <CardHeader><p className="text-xs font-bold uppercase tracking-widest text-blue-600">Bảo mật tài khoản</p><CardTitle>{t.changePassword.title}</CardTitle></CardHeader>
        <CardContent>
        <form onSubmit={submit} className="space-y-5">
            {user.force_password_change && <p className="text-sm text-slate-600">{t.changePassword.intro}</p>}
            <div className="space-y-2"><label htmlFor="current-password" className="text-sm font-semibold">{t.changePassword.current}</label><Input id="current-password" type="password" value={current} onChange={(e) => setCurrent(e.currentTarget.value)} required autoComplete="current-password" name="current_password" /></div>
            <div className="space-y-2"><label htmlFor="new-password" className="text-sm font-semibold">{t.changePassword.next}</label><Input id="new-password" type="password" value={next} onChange={(e) => setNext(e.currentTarget.value)} required autoComplete="new-password" name="new_password" /></div>
            <div className="space-y-2"><label htmlFor="confirm-password" className="text-sm font-semibold">{t.changePassword.confirm}</label><Input id="confirm-password" type="password" value={confirm} onChange={(e) => setConfirm(e.currentTarget.value)} required autoComplete="new-password" name="confirm_password" /></div>
            <ErrorAlert error={error} />
            <Button type="submit" disabled={busy} size="lg" className="w-full">
              {t.changePassword.submit}
            </Button>
            {!user.force_password_change && <Button asChild variant="ghost" className="w-full"><Link to="/">Quay lại trang chính</Link></Button>}
        </form>
        </CardContent>
      </Card>
    </main>
  );
}
