import { useEffect, useId, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  ChevronDown,
  FileSpreadsheet,
  House,
  Inbox,
  Mail,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Button } from "../ui";
import { useClearance } from "../../state/clearance";
import { useTheme } from "../../hooks/useTheme";
import { term } from "../../data/sample";
import { get, post, setToken } from "../../services/api";
import { CLEARANCES, type StudentRow } from "../../lib/students";
import { initials } from "../../lib/clearance";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  count?: number;
}

export function Logo({ size = 24 }: { size?: number }) {
  return (
    <span
      className="logo"
      style={{ width: size, height: size, borderRadius: size * 0.28 }}
      aria-hidden
    >
      <ShieldCheck size={Math.round(size * 0.6)} strokeWidth={2} />
    </span>
  );
}

/** Documents waiting for a decision, counted again whenever the admin moves to another page. */
function useReviewCount(isAdmin: boolean) {
  const [count, setCount] = useState(0);
  const { pathname } = useLocation();
  useEffect(() => {
    if (!isAdmin) return;
    get<{ students: StudentRow[] }>("/api/students")
      .then(({ students }) =>
        setCount(
          students
            .filter((s) => !s.archived)
            .reduce(
              (n, s) =>
                n +
                CLEARANCES.filter(({ code }) => {
                  const cell = s.clearances[code];
                  return cell.required && cell.status === "in_progress";
                }).length,
              0
            )
        )
      )
      .catch(() => setCount(0));
  }, [isAdmin, pathname]);
  return count;
}

function useNavItems(): NavItem[] {
  const { viewer } = useClearance();
  const reviewCount = useReviewCount(viewer.role !== "ta");
  if (viewer.role === "ta") {
    return viewer.courses.map((course, i) => ({
      to: i === 0 ? "/class" : `/class/${course.id}`,
      label: viewer.courses.length > 1 ? course.name : "My class",
      icon: Users,
    }));
  }
  return [
    { to: "/", label: "Dashboard", icon: House },
    { to: "/review", label: "Review queue", icon: Inbox, count: reviewCount },
    { to: "/students", label: "Students", icon: Users },
    { to: "/roster", label: "Roster", icon: FileSpreadsheet },
    { to: "/templates", label: "Email templates", icon: Mail },
    { to: "/settings", label: "Settings", icon: Settings },
  ];
}

export function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const items = useNavItems();
  return (
    <nav className="nav" aria-label="Main">
      {items.map((item) => (
        <NavLink key={item.to} to={item.to} end onClick={onNavigate} className="nav-item">
          <item.icon strokeWidth={1.75} />
          {item.label}
          {item.count !== undefined && item.count > 0 && (
            <span className="nav-item__count">{item.count}</span>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

/**
 * The workspace at the top of the sidebar. Its menu opens in place, the way
 * Resend's does, and holds the signed-in account.
 */
export function WorkspaceSwitcher({ onSwitch }: { onSwitch?: () => void }) {
  const { viewer } = useClearance();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const menu = useId();

  async function signOut() {
    // The local token goes even if the server can't be reached.
    await post("/api/auth/logout", {}).catch(() => {});
    setToken(null);
    onSwitch?.();
    navigate("/login");
  }

  return (
    <div
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) setOpen(false);
      }}
    >
      <button
        type="button"
        className="workspace"
        aria-expanded={open}
        aria-controls={menu}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="workspace__name">
          <Logo />
          <span>Netter Center</span>
        </span>
        <ChevronDown />
      </button>
      <div id={menu} className="workspace-menu" data-open={open} inert={!open}>
        <div>
          <div className="workspace-menu__panel">
            <p className="workspace-menu__label" title={viewer.email}>
              {viewer.name} · {viewer.role === "admin" ? "Admin" : "TA"}
            </p>
            <div className="workspace-menu__group">
              <button type="button" className="menu-item" onClick={() => void signOut()}>
                Sign out
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const dark = theme === "dark";
  return (
    <Button
      variant="ghost"
      size="sm"
      iconOnly
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      title={dark ? "Light mode" : "Dark mode"}
      onClick={() => setTheme(dark ? "light" : "dark")}
      icon={dark ? <Sun /> : <Moon />}
    />
  );
}

export function Sidebar() {
  const { viewer } = useClearance();
  return (
    <aside className="sidebar">
      <div className="sidebar__top">
        <WorkspaceSwitcher />
      </div>
      <div className="sidebar__nav">
        <NavList />
      </div>
      <div className="sidebar__bottom">
        <span className="row subtle">
          <span className="avatar" aria-hidden>
            {initials(viewer.name)}
          </span>
          {term}
        </span>
        <ThemeToggle />
      </div>
    </aside>
  );
}
