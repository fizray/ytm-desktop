import React from "react";
import {
  ChevronLeft,
  ListMusic,
  Maximize2,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { HeaderClock } from "../HeaderClock";
import { IconButton, TextInput } from "../ui";
import { t } from "../i18n";

export type TopbarProps = {
  canBack: boolean;
  search: string;
  suggestions: string[];
  searchHistory: string[];
  queueOpen: boolean;
  zenOpen: boolean;
  language: string;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onBack: () => void;
  onSearchChange: (value: string) => void;
  onSearchSubmit: (query: string) => void;
  onClearSearch: () => void;
  onSelectSuggestion: (query: string) => void;
  onReload: () => void;
  onToggleQueue: () => void;
  onToggleZen: () => void;
};

export function Topbar({
  canBack,
  search,
  suggestions,
  searchHistory,
  queueOpen,
  zenOpen,
  language,
  searchInputRef,
  onBack,
  onSearchChange,
  onSearchSubmit,
  onClearSearch,
  onSelectSuggestion,
  onReload,
  onToggleQueue,
  onToggleZen,
}: TopbarProps) {
  const combinedSuggestions = [
    ...searchHistory
      .filter((x) => x.toLowerCase().includes(search.toLowerCase()))
      .slice(0, 4),
    ...suggestions,
  ].slice(0, 7);

  return (
    <header className="topbar">
      <div className="topbar-search">
        <IconButton label="Kembali" disabled={!canBack} onClick={onBack}>
          <ChevronLeft size={19} />
        </IconButton>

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
            placeholder="Cari lagu, artis, album, playlist"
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

      <HeaderClock />

      <div className="topbar-actions">
        <button
          type="button"
          className={`zen-trigger-pill ${zenOpen ? "is-active" : ""}`}
          onClick={onToggleZen}
          aria-label={zenOpen ? t(language, "exitZen") : t(language, "zenFocus")}
        >
          <Maximize2 size={14} />
          <span>{zenOpen ? t(language, "exitZen") : t(language, "zenFocus")}</span>
          <kbd className="ui-kbd">Z</kbd>
        </button>

        <IconButton label="Muat ulang" onClick={onReload}>
          <RefreshCw size={16} />
        </IconButton>

        <IconButton
          label={queueOpen ? "Tutup antrean" : "Buka antrean"}
          active={queueOpen}
          onClick={onToggleQueue}
        >
          <ListMusic size={18} />
        </IconButton>
      </div>
    </header>
  );
}
