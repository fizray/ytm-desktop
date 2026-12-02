import { BarChart3, Compass, Home, Library } from "lucide-react";
import { playerText } from "../PlayerFeatures";
import { t } from "../i18n";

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
  expanded: boolean;
  language: string;
  onNavigate: (next: NavView) => void;
  onOpenReplay: () => void;
};

export function Sidebar({
  view,
  expanded,
  language,
  onNavigate,
  onOpenReplay,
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
    <aside
      className={`sidebar ${expanded ? "is-expanded" : "is-collapsed"}`}
      aria-label="Sidebar"
    >
      <nav aria-label="Navigasi utama">
        {navItems.map((link) => (
          <button
            type="button"
            key={link.type}
            className={`nav-link ${view.type === link.type ? "selected" : ""}`}
            title={link.title}
            onClick={() =>
              onNavigate({
                type: link.type,
                title: link.title,
                id: link.id,
              })
            }
          >
            <link.icon size={20} strokeWidth={view.type === link.type ? 2.2 : 1.75} />
            <span>{link.title}</span>
          </button>
        ))}

        <button
          type="button"
          className="nav-link"
          title={t(language, "replay")}
          onClick={onOpenReplay}
        >
          <BarChart3 size={20} strokeWidth={1.75} />
          <span>{t(language, "replay")}</span>
        </button>
      </nav>
    </aside>
  );
}
