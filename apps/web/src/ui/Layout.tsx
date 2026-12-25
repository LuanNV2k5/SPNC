import {
  BarChart3,
  BookOpen,
  ChevronDown,
  ClipboardCheck,
  Code2,
  GraduationCap,
  LayoutDashboard,
  LibraryBig,
  LoaderCircle,
  LogOut,
  Menu as MenuIcon,
  Settings,
  ShieldCheck,
  UserRound,
  UsersRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation } from "react-router";
import { useAuth } from "../features/auth/AuthContext";
import { ExamFocusGuard } from "../features/studentExam/ExamFocusGuard";
import { PracticeFocusGuard } from "../features/practice/PracticeFocusGuard";
import { StudentHomePage } from "../features/practice/StudentHomePage";
import { t, tt } from "../i18n/vi";

type NavigationItem = { to: string; label: string; icon: LucideIcon };

export function RequireAuth() {
  const { status, user, restore } = useAuth();
  const location = useLocation();
  if (status === "loading") return <div className="flex min-h-svh items-center justify-center" role="status" aria-label="Đang tải"><LoaderCircle className="animate-spin text-blue-600" /></div>;
  if (status === "unavailable") return <main className="flex min-h-svh items-center justify-center p-6"><div className="max-w-md space-y-4 text-center" role="alert"><h1 className="text-xl font-semibold">Chưa thể khôi phục phiên đăng nhập</h1><p className="text-sm text-slate-600">Kết nối hoặc máy chủ đang tạm thời không khả dụng. Vui lòng thử lại.</p><button type="button" className="rounded-lg bg-blue-600 px-4 py-2 text-white" onClick={() => void restore()}>Thử lại</button></div></main>;
  if (status === "anonymous" || !user) return <Navigate to="/login" replace />;
  if (user.force_password_change && location.pathname !== "/change-password") return <Navigate to="/change-password" replace />;
  return <Outlet />;
}

export function RequireStudentRole() {
  const { user } = useAuth();
  if (user?.role !== "STUDENT") return <Navigate to="/" replace />;
  return <Outlet />;
}

function getNavigation(role: string | undefined): NavigationItem[] {
  if (role === "ADMIN") return [{ to: "/admin", label: "Quản trị hệ thống", icon: ShieldCheck }];
  if (role === "TEACHER") {
    return [
      { to: "/teacher/classes", label: tt.nav.classes, icon: UsersRound },
      { to: "/teacher/problems", label: tt.nav.problems, icon: LibraryBig },
      { to: "/teacher/exams", label: "Kỳ thi", icon: ClipboardCheck },
    ];
  }
  return [
    { to: "/", label: "Trang chủ", icon: LayoutDashboard },
    { to: "/practice", label: "Bài tập", icon: BookOpen },
    { to: "/student/exams", label: "Kỳ thi", icon: ClipboardCheck },
    { to: "/classes", label: "Lớp của tôi", icon: GraduationCap },
    { to: "/student/progress", label: "Tiến độ", icon: BarChart3 },
  ];
}

export function AppLayout() {
  const { user, logout, pendingTrace } = useAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const pageShellRef = useRef<HTMLDivElement>(null);
  const links = useMemo(() => getNavigation(user?.role), [user?.role]);
  const currentLabel = links
    .filter((item) => item.to === "/" ? location.pathname === "/" : location.pathname.startsWith(item.to))
    .sort((a, b) => b.to.length - a.to.length)[0]?.label ?? "Không gian làm việc";
  const initials = user?.full_name.split(/\s+/).filter(Boolean).slice(-2).map((part) => part[0]).join("").toUpperCase() || "U";
  const roleLabel = user?.role === "TEACHER" ? "Giáo viên" : user?.role === "ADMIN" ? "Quản trị viên" : "Học sinh";

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setAccountOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, []);

  useEffect(() => {
    const page = pageShellRef.current?.firstElementChild;
    if (!page || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let cancelled = false;
    let revertAnimation: (() => void) | undefined;

    void import("gsap").then(({ gsap }) => {
      if (cancelled || !page.isConnected) return;
      const context = gsap.context(() => {
        gsap.fromTo(
          page,
          { autoAlpha: 0, y: 6 },
          {
            autoAlpha: 1,
            y: 0,
            duration: 0.22,
            ease: "power2.out",
            clearProps: "transform,opacity,visibility",
          },
        );
      }, pageShellRef.current ?? undefined);
      revertAnimation = () => context.revert();
    }).catch(() => {
      // The page stays visible and usable if the optional motion chunk cannot load.
    });

    return () => {
      cancelled = true;
      revertAnimation?.();
    };
  }, [location.pathname]);

  const doLogout = async () => {
    const n = await pendingTrace();
    if (n > 0 && !window.confirm(t.logoutPending(n))) return;
    await logout();
  };

  return (
    <div className={user?.role === "STUDENT" ? "spnc-app-shell spnc-student-shell" : user?.role === "TEACHER" ? "spnc-app-shell spnc-teacher-shell" : "spnc-app-shell"}>
      {mobileOpen && <button className="spnc-sidebar-backdrop" aria-label="Đóng menu điều hướng" onClick={() => setMobileOpen(false)} />}
      {mobileOpen && (
        <section className="spnc-mobile-panel" aria-label="Điều hướng tài khoản">
          <div className="spnc-mobile-panel-head">
            <span className="spnc-avatar">{user?.avatar_data ? <img src={user.avatar_data} alt="" /> : initials}</span>
            <span><strong>{user?.full_name}</strong><small>{roleLabel}</small></span>
            <button type="button" aria-label="Đóng điều hướng" onClick={() => setMobileOpen(false)}><X size={18} /></button>
          </div>
          <Link to="/profile" onClick={() => setMobileOpen(false)}><UserRound size={18} />Hồ sơ cá nhân</Link>
          <Link to="/change-password" onClick={() => setMobileOpen(false)}><Settings size={18} />Đổi mật khẩu</Link>
        </section>
      )}
      <aside className={`spnc-sidebar${mobileOpen ? " is-open" : ""}`}>
        <div className="spnc-sidebar-brand">
          <div className="spnc-brand-icon"><Code2 size={22} strokeWidth={2.3} /></div>
          <div className="spnc-brand-copy"><strong>SPNC</strong><span>Học lập trình thông minh</span></div>
          {mobileOpen && (
            <button className="spnc-mobile-trigger" style={{ marginLeft: "auto", borderColor: "rgba(255,255,255,.14)", background: "rgba(255,255,255,.06)", color: "white" }} aria-label="Đóng menu" onClick={() => setMobileOpen(false)}>
              <X size={19} />
            </button>
          )}
        </div>
        <nav className="spnc-sidebar-nav" aria-label="Chức năng">
          <p className="spnc-nav-label">Không gian {roleLabel.toLowerCase()}</p>
          {links.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === "/"} onClick={() => setMobileOpen(false)} className={({ isActive }) => `spnc-nav-link${isActive ? " active" : ""}`}>
              <Icon aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="spnc-sidebar-foot">
          <div className="spnc-sidebar-note"><strong>Sẵn sàng để tiến bộ?</strong><span>Kiên trì từng bài nhỏ để tạo nên bước tiến lớn.</span></div>
        </div>
      </aside>

      <div className="spnc-main-column">
        <header className="spnc-topbar">
          <button className="spnc-mobile-trigger" aria-label="Mở điều hướng" onClick={() => setMobileOpen(true)}><MenuIcon size={20} /></button>
          <div className="spnc-topbar-title"><p>SPNC · {roleLabel}</p><h1>{currentLabel}</h1></div>
          <details className="spnc-account" open={accountOpen} onToggle={(event) => setAccountOpen(event.currentTarget.open)}>
            <summary aria-label="Menu tài khoản">
              <span className="spnc-avatar">
                {user?.avatar_data ? <img src={user.avatar_data} alt="" /> : initials}
              </span>
              <span className="spnc-account-copy"><strong data-testid="current-user">{user?.full_name}</strong><span>@{user?.username}</span></span>
              <ChevronDown size={15} color="#94a3b8" />
            </summary>
            <div className="spnc-account-menu" role="menu">
              <Link role="menuitem" to="/profile" onClick={() => setAccountOpen(false)}><UserRound size={17} />Hồ sơ cá nhân</Link>
              <Link role="menuitem" to="/change-password" onClick={() => setAccountOpen(false)}><Settings size={17} />Đổi mật khẩu</Link>
              <hr />
              <button type="button" role="menuitem" className="danger" onClick={() => void doLogout()}><LogOut size={17} />{t.nav.logout}</button>
            </div>
          </details>
        </header>
        <ExamFocusGuard /><PracticeFocusGuard /><main className="spnc-content"><div className="page-shell" ref={pageShellRef}><Outlet /></div></main>
      </div>
    </div>
  );
}

export function RoleHome() {
  const { user } = useAuth();
  if (user?.role === "STUDENT") return <StudentHomePage />;
  if (user?.role === "TEACHER") return <Navigate to="/teacher/classes" replace />;
  if (user?.role === "ADMIN") return <Navigate to="/admin" replace />;
  return <Placeholder />;
}

export function Placeholder() {
  return <div className="py-20 text-center"><h2 className="text-xl font-bold">{t.placeholder.title}</h2><p className="mt-2 text-slate-500">{t.placeholder.body}</p></div>;
}
