import {
  BarChart3,
  ChevronRight,
  Compass,
  Heart,
  Home,
  Library,
  LogIn,
  Play,
  Search,
  Settings,
} from "lucide-react";
import { AccountPins } from "../AccountPins";
import { playerText } from "../PlayerFeatures";
import { t } from "../i18n";
import { IconButton } from "../ui";
import type { Item, Status } from "../types";

export type NavView = {
  type: "home" | "explore" | "library" | "search" | "browse";
  title: string;
  id?: string;
  query?: string;
  params?: string;
  kind?: string;
};

export type SidebarProps = {
  view: NavView;
  language: string;
  status: Status | null;
  accountSwitching: boolean;
  accountGeneration: number;
  onNavigate: (next: NavView) => void;
  onFocusSearch: () => void;
  onPlayPin: (item: Item, context: Item[]) => void;
  onOpenReplay: () => void;
  onOpenSettings: () => void;
  onOpenLogin: () => void;
};

export function Sidebar({
  view,
  language,
  status,
  accountSwitching,
  accountGeneration,
  onNavigate,
  onFocusSearch,
  onPlayPin,
  onOpenReplay,
  onOpenSettings,
  onOpenLogin,
}: SidebarProps) {
  const navItems = [
    {
      type: "home" as const,
      title: playerText(language, "home"),
      id: "FEmusic_home",
      icon: Home,
    },
    {
      type: "explore" as const,
      title: playerText(language, "explore"),
      id: "FEmusic_explore",
      icon: Compass,
    },
    {
      type: "library" as const,
      title: playerText(language, "library"),
      id: "FEmusic_liked_playlists",
      icon: Library,
    },
  ];

  return (
    <aside className="sidebar" aria-label="Sidebar">
      <div className="brand">
        <span className="brand-symbol" aria-hidden="true">
          <Play size={14} fill="currentColor" />
        </span>
        <div className="brand-copy">
          <span className="brand-name">ytmd</span>
          <span className="brand-desktop">EDITORIAL ZEN</span>
        </div>
      </div>

      <nav aria-label="Navigasi utama">
        {navItems.map((link) => (
          <button
            type="button"
            key={link.type}
            className={`nav-link ${view.type === link.type ? "selected" : ""}`}
            onClick={() =>
              onNavigate({
                type: link.type,
                title: link.title,
                id: link.id,
              })
            }
          >
            <link.icon size={18} />
            <span>{link.title}</span>
          </button>
        ))}

        <button
          type="button"
          className={`nav-link ${view.type === "search" ? "selected" : ""}`}
          onClick={onFocusSearch}
        >
          <Search size={18} />
          <span>{playerText(language, "search")}</span>
        </button>

        <button type="button" className="nav-link" onClick={onOpenReplay}>
          <BarChart3 size={18} />
          <span>{t(language, "replay")}</span>
        </button>
      </nav>

      <div className="sidebar-section">
        <span>{language === "en" ? "Your collection" : "Koleksi kamu"}</span>
        <IconButton
          label="Buka Library"
          size="sm"
          onClick={() =>
            onNavigate({
              type: "library",
              title: playerText(language, "library"),
              id: "FEmusic_liked_playlists",
            })
          }
        >
          <ChevronRight size={15} />
        </IconButton>
      </div>

      <button
        type="button"
        className="collection-link"
        onClick={() =>
          onNavigate({
            type: "browse",
            title: "Lagu yang disukai",
            id: "VLLM",
          })
        }
      >
        <span className="liked-tile">
          <Heart size={16} />
        </span>
        <span>
          <strong>Lagu yang disukai</strong>
          <small>Dari akun Google</small>
        </span>
      </button>

      <AccountPins
        enabled={!!status?.google.connected && !accountSwitching}
        accountIdentity={`${status?.google.name || ""}:${accountGeneration}`}
        play={onPlayPin}
      />

      <div className="sidebar-spacer" />

      <button type="button" className="nav-link" onClick={onOpenSettings}>
        <Settings size={18} />
        <span>{t(language, "settings")}</span>
      </button>

      <button
        type="button"
        className="account-button"
        onClick={() => (status?.google.connected ? onOpenSettings() : onOpenLogin())}
      >
        <span
          className={`account-avatar ${status?.google.connected ? "is-connected" : ""}`}
          aria-hidden="true"
        >
          {status?.google.name?.charAt(0).toUpperCase() || <LogIn size={15} />}
        </span>
        <span className="account-copy">
          <strong>{status?.google.name || "Masuk Google"}</strong>
          <small>
            {status?.google.connected ? "Akun terhubung" : "Hubungkan musikmu"}
          </small>
        </span>
        <ChevronRight size={15} />
      </button>
    </aside>
  );
}
