import React from "react";
import {
  ChevronLeft,
  ChevronRight,
  LogIn,
  Menu as MenuIcon,
  Play,
  Search,
  Settings,
  X,
} from "lucide-react";
import { HeaderClock } from "../HeaderClock";
import { IconButton, TextInput } from "../ui";
import { t } from "../i18n";
import type { Status } from "../types";

export type TopbarProps = {
  sidebarExpanded: boolean;
  canBack: boolean;
  canForward: boolean;
  search: string;
  suggestions: string[];
  searchHistory: string[];
  status: Status | null;
  language: string;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onToggleSidebar: () => void;
  onGoHome: () => void;
  onBack: () => void;
  onForward: () => void;
  onSearchChange: (value: string) => void;
  onSearchSubmit: (query: string) => void;
  onClearSearch: () => void;
  onSelectSuggestion: (query: string) => void;
  onOpenSettings: () => void;
  onOpenAccount: () => void;
};

export function Topbar({
  sidebarExpanded,
  canBack,
  canForward,
  search,
  suggestions,
  searchHistory,
  status,
  language,
  searchInputRef,
  onToggleSidebar,
  onGoHome,
  onBack,
  onForward,
  onSearchChange,
  onSearchSubmit,
  onClearSearch,
  onSelectSuggestion,
  onOpenSettings,
  onOpenAccount,
}: TopbarProps) {
  const en = language === "en";
  const combinedSuggestions = [
    ...searchHistory
      .filter((x) => x.toLowerCase().includes(search.toLowerCase()))
      .slice(0, 4),
    ...suggestions,
  ].slice(0, 7);

  return (
    <header className="topbar">
      <div className="topbar-left">
        <div className="topbar-brand-cluster">
          <button
            type="button"
            className="topbar-menu-btn"
            aria-label={en ? "Toggle sidebar" : "Alihkan sidebar"}
            aria-expanded={sidebarExpanded}
            onClick={onToggleSidebar}
          >
            <MenuIcon size={20} strokeWidth={1.85} />
          </button>

          <button
            type="button"
            className="brand"
            aria-label="ytmd Home"
            onClick={onGoHome}
          >
            <span className="brand-symbol" aria-hidden="true">
              <Play size={12} fill="currentColor" />
            </span>
            <span className="brand-name">ytmd</span>
          </button>
        </div>

        <div className="topbar-search">
          <form
            className="search-form"
            onSubmit={(e) => {
              e.preventDefault();
              onSearchSubmit(search.trim());
            }}
          >
            <TextInput
              ref={searchInputRef}
              aria-label="Cari musik"
              placeholder={
                en
                  ? "Search songs, albums, artists, playlists"
                  : "Cari lagu, artis, album, playlist"
              }
              leftSection={<Search size={15} />}
              rightSection={
                search ? (
                  <button
                    type="button"
                    className="ui-icon-btn ui-icon-btn--subtle ui-icon-btn--sm"
                    aria-label="Bersihkan pencarian"
                    onClick={onClearSearch}
                  >
                    <X size={14} />
                  </button>
                ) : null
              }
              value={search}
              onChange={(e) => onSearchChange(e.currentTarget.value)}
              className="search-input"
            />
          </form>

          <HeaderClock />

          {suggestions.length > 0 && (
            <div className="search-suggestions" role="listbox">
              {combinedSuggestions.map((item, i) => (
                <button
                  type="button"
                  key={`${item}-${i}`}
                  onClick={() => onSelectSuggestion(item)}
                >
                  {item}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="topbar-actions">
        <IconButton label="Kembali" disabled={!canBack} onClick={onBack}>
          <ChevronLeft size={19} />
        </IconButton>

        <IconButton
          label={en ? "Forward" : "Maju"}
          disabled={!canForward}
          onClick={onForward}
        >
          <ChevronRight size={19} />
        </IconButton>

        <IconButton label={t(language, "settings")} onClick={onOpenSettings}>
          <Settings size={17} />
        </IconButton>

        <button
          type="button"
          className="topbar-account-btn"
          aria-label={
            status?.google.connected
              ? status.google.name || t(language, "account")
              : "Masuk Google"
          }
          title={
            status?.google.connected
              ? `${status.google.name} (${en ? "Connected" : "Terhubung"})`
              : "Masuk Google"
          }
          onClick={onOpenAccount}
        >
          <span
            className={`account-avatar ${status?.google.connected ? "is-connected" : ""}`}
            aria-hidden="true"
          >
            {status?.google.name?.charAt(0).toUpperCase() || <LogIn size={14} />}
          </span>
        </button>
      </div>
    </header>
  );
}
