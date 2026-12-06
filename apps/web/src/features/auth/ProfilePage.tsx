import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { api, call } from "../../api/client";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { PageHeader } from "../../ui/PageHeader";
import { useAuth } from "./AuthContext";

async function prepareAvatar(file: File): Promise<string> {
  if (!file.type.startsWith("image/") || file.size > 5 * 1024 * 1024) throw new Error("Chọn ảnh có dung lượng tối đa 5 MB.");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Không thể xử lý ảnh trên trình duyệt này.");
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    context.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 256, 256);
    return canvas.toDataURL("image/jpeg", 0.8);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function ProfilePage() {
  const { user, reload } = useAuth();
  const [name, setName] = useState(user?.full_name ?? "");
  const [avatar, setAvatar] = useState<string | null>(user?.avatar_data ?? null);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);

  const chooseImage = async (file: File | null) => {
    if (!file) return;
    setImageBusy(true);
    setError(null);
    try { setAvatar(await prepareAvatar(file)); }
    catch { setError(new Error("Không thể đọc ảnh. Hãy chọn ảnh hợp lệ tối đa 5 MB.")); }
    finally { setImageBusy(false); }
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      await call(api.PATCH("/api/v1/auth/me", { body: { full_name: name.trim(), avatar_data: avatar } }));
      await reload();
      setNotice("Đã lưu hồ sơ.");
    } catch (err) { setError(err); }
    finally { setBusy(false); }
  };
  return <div className="space-y-6">
    <PageHeader eyebrow="Tài khoản của tôi" title="Hồ sơ cá nhân" description="Cập nhật thông tin hiển thị và ảnh đại diện của bạn." />
    <Card className="max-w-[680px]">
    <CardHeader><CardTitle>Hồ sơ cá nhân</CardTitle></CardHeader>
    <CardContent><form onSubmit={(event) => void submit(event)} className="space-y-5">
      <div className="flex items-center gap-4"><span className="grid size-20 overflow-hidden rounded-full bg-blue-100 text-2xl font-bold text-blue-700 place-items-center">{avatar ? <img src={avatar} alt="" className="size-full object-cover" /> : name.trim().charAt(0).toUpperCase()}</span><span className="text-sm text-slate-500">{user?.username}</span></div>
      <div className="space-y-2"><label htmlFor="profile-avatar" className="text-sm font-semibold">Ảnh đại diện</label><Input id="profile-avatar" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => { void chooseImage(event.currentTarget.files?.[0] ?? null); event.currentTarget.value = ""; }} /></div>
      {avatar && <Button type="button" variant="ghost" onClick={() => setAvatar(null)}>Xóa ảnh đại diện</Button>}
      <div className="space-y-2"><label htmlFor="profile-name" className="text-sm font-semibold">Tên hiển thị</label><Input id="profile-name" value={name} onChange={(event) => setName(event.currentTarget.value)} maxLength={255} required /></div>
      <ErrorAlert error={error} />
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</p>}
      <div className="flex flex-wrap gap-3"><Button type="submit" disabled={!name.trim() || busy || imageBusy}>Lưu hồ sơ</Button><Button asChild variant="outline"><Link to="/change-password">Đổi mật khẩu</Link></Button></div>
    </form></CardContent>
    </Card>
  </div>;
}
