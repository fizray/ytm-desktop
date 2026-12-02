import React from "react";
import {
  AlertCircle,
  AudioLines,
  Disc3,
  Library,
  LogIn,
  Play,
  RefreshCw,
  Search,
  Shuffle,
} from "lucide-react";
import { Cover } from "./Cover";
import { EditorialHero } from "./EditorialHero";
import { AccountPins } from "../AccountPins";
import { ShelfCarousel } from "../ShelfCarousel";
import { Button, SegmentedControl, Select, Spinner, Tabs, TabsList, Tab } from "../ui";
import { time } from "../queue";
import { t } from "../i18n";
import type { NavView } from "./Sidebar";
import type { ArtworkResult, Features, Item, Page, Shelf, Status, StreamInfo } from "../types";

const isMusicVideo = (item: Item) =>
  /MUSIC_VIDEO_TYPE_(OMV|UGC)|official.?video|user.?generated.?video/i.test(
    item.musicVideoType || "",
  );

export type CatalogContentProps = {
  view: NavView;
  page: Page | null;
  loading: boolean;
  pageError: string;
  status: Status | null;
  features: Features;
  current?: Item;
  currentLiked: boolean;
  playing: boolean;
  artwork: ArtworkResult | null;
  stream: StreamInfo | null;
  nativeMode: boolean;
  meteredBlocked: boolean;
  canEditAccount: boolean;
  accountSwitching: boolean;
  accountGeneration: number;
  busy: string;
  libraryTab: string;
  sortBy: string;
  layout: string;
  onBegin: (item: Item, context: Item[], mix?: boolean) => void;
  onBrowseShelf: (shelf: Shelf) => void;
  onTogglePlay: () => void;
  onLikeCurrent: () => void;
  onOpenLogin: () => void;
  onReload: () => void;
  onLoadMore: () => void;
  onCreatePlaylist: () => void;
  onSearchKind: (kind: string) => void;
  onLibraryTab: (tab: string) => void;
  onSortChange: (sort: string) => void;
  onLayoutChange: (layout: string) => void;
  renderTrackMenu: (item: Item, index?: number) => React.ReactNode;
};

export function CatalogContent({
  view,
  page,
  loading,
  pageError,
  status,
  features,
  current,
  currentLiked,
  playing,
  artwork,
  stream,
  nativeMode,
  meteredBlocked,
  canEditAccount,
  accountSwitching,
  accountGeneration,
  busy,
  libraryTab,
  sortBy,
  layout,
  onBegin,
  onBrowseShelf,
  onTogglePlay,
  onLikeCurrent,
  onOpenLogin,
  onReload,
  onLoadMore,
  onCreatePlaylist,
  onSearchKind,
  onLibraryTab,
  onSortChange,
  onLayoutChange,
  renderTrackMenu,
}: CatalogContentProps) {
  const isArtist =
    view.type === "browse" && (view.kind === "artist" || view.id?.startsWith("UC"));
  const isCollection = view.type === "browse" && !isArtist;

  function visibleCatalogItems(items: Item[]) {
    const visible = items.filter(
      (item) => !features.hideVideos || !isMusicVideo(item),
    );
    if (view.type !== "library") return visible;
    const value = (item: Item) =>
      sortBy === "artist"
        ? item.artist
        : sortBy === "album"
          ? item.album || ""
          : item.title;
    return [...visible].sort((a, b) => value(a).localeCompare(value(b)));
  }

  function renderRows(items: Item[]) {
    const visible = visibleCatalogItems(items);
    return (
      <div className="track-table">
        <div className="table-head">
          <span>#</span>
          <span>Judul</span>
          <span className="album-column">Jenis</span>
          <span>Durasi</span>
          <span />
        </div>
        {visible.map((item, i) => (
          <div
            className={`track-row ${current?.id === item.id ? "is-current" : ""}`}
            key={`${item.kind}-${item.id}-${i}`}
          >
            <button
              type="button"
              className="row-number"
              aria-label={`Putar ${item.title}`}
              onClick={() => onBegin(item, visible)}
            >
              {current?.id === item.id && playing ? (
                <AudioLines size={16} />
              ) : (
                <>
                  <span>{i + 1}</span>
                  <Play size={14} className="row-play" />
                </>
              )}
            </button>
            <button
              type="button"
              className="track-identity"
              onClick={() => onBegin(item, visible)}
            >
              <Cover item={item} size={42} />
              <span>
                <strong>{item.title}</strong>
                <small>
                  {[
                    item.artist || "YouTube Music",
                    item.album,
                    item.releaseDate || item.year,
                    item.viewCount != null
                      ? `${t(features.language, "views")} ${item.viewCount.toLocaleString()}`
                      : "",
                    item.likeCount != null
                      ? `${t(features.language, "likes")} ${item.likeCount.toLocaleString()}`
                      : "",
                    item.commentCount != null
                      ? `${t(features.language, "comments")} ${item.commentCount.toLocaleString()}`
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </span>
            </button>
            <span className="album-column type-label">
              {
                {
                  song: "Lagu",
                  album: "Album",
                  artist: "Artis",
                  playlist: "Playlist",
                }[item.kind]
              }
            </span>
            <span className="track-duration">
              {item.duration ? time(item.duration) : "-"}
            </span>
            {renderTrackMenu(item)}
          </div>
        ))}
      </div>
    );
  }

  function renderCards(items: Item[], context: Item[]) {
    return items.map((item, i) => (
      <article
        className={`music-card ${current?.id === item.id ? "is-active-card" : ""}`}
        key={`${item.id}-${i}`}
      >
        <button
          type="button"
          className="cover-button"
          aria-label={`${item.kind === "song" ? "Putar" : "Buka"} ${item.title}`}
          onClick={() => onBegin(item, context)}
        >
          <Cover item={item} size={208} />
          <span className="cover-play">
            <Play size={20} fill="currentColor" />
          </span>
        </button>
        <div className="card-copy">
          <button type="button" onClick={() => onBegin(item, context)}>
            {item.title}
          </button>
          {renderTrackMenu(item)}
        </div>
        <p>
          {item.artist ||
            {
              song: "Lagu",
              album: "Album",
              artist: "Artis",
              playlist: "Playlist",
            }[item.kind]}
        </p>
      </article>
    ));
  }

  // Pick a featured recording for Home editorial hero: active track or first song on Home
  const heroItem =
    view.type === "home"
      ? current ||
        page?.shelves.flatMap((s) => s.items).find((i) => i.kind === "song") ||
        page?.items.find((i) => i.kind === "song")
      : undefined;

  return (
    <>
      <div className="page-heading">
        <div>
          <span className="editorial-page-kicker">
            {view.type === "home"
              ? "YTMD · EDITION"
              : view.type.toUpperCase()}
          </span>
          <h1>
            {view.type === "home"
              ? status?.google.connected
                ? features.language === "en"
                  ? "Curated for you"
                  : "Musik untukmu"
                : features.language === "en"
                  ? "Discover your next listening session."
                  : "Temukan alunan berikutnya."
              : view.title}
          </h1>
          <p>
            {view.type === "home"
              ? status?.google.connected
                ? features.language === "en"
                  ? `Welcome back, ${status.google.name}.`
                  : `Selamat datang, ${status.google.name}.`
                : features.language === "en"
                  ? "Start with what moves you. Let the rest flow."
                  : "Mulai dari yang kamu suka. Sisanya, biarkan mengalir."
              : view.type === "search"
                ? features.language === "en"
                  ? `Results for “${view.query}”`
                  : `Hasil untuk “${view.query}”`
                : view.type === "library"
                  ? features.language === "en"
                    ? "Everything you saved, in one place."
                    : "Semua yang kamu simpan, dalam satu tempat."
                  : view.type === "explore"
                    ? features.language === "en"
                      ? "Step outside your usual rotation."
                      : "Keluar sejenak dari putaran yang sama."
                    : features.language === "en"
                      ? "Choose a track to start listening."
                      : "Pilih lagu untuk mulai mendengarkan."}
          </p>
        </div>

        {isCollection && page?.items.some((i) => i.kind === "song") && (
          <div className="ui-row-xs">
            <Button
              variant="primary"
              size="sm"
              leftSection={<Play size={15} fill="currentColor" />}
              onClick={() => {
                const first = page.items.find((i) => i.kind === "song");
                if (first) onBegin(first, page.items);
              }}
            >
              Putar
            </Button>
            <Button
              variant="default"
              size="sm"
              leftSection={<Shuffle size={15} />}
              onClick={() => {
                const first = page.items.find((i) => i.kind === "song");
                if (first) onBegin(first, page.items, true);
              }}
            >
              Putar acak
            </Button>
          </div>
        )}

        {view.type === "library" && (
          <div className="ui-row-wrap">
            {libraryTab === "playlists" && (
              <Button
                variant="primary"
                size="sm"
                disabled={!canEditAccount}
                onClick={onCreatePlaylist}
              >
                {t(features.language, "createPlaylist")}
              </Button>
            )}
            <Select
              aria-label="Urutkan koleksi"
              data={[
                { value: "title", label: "Judul" },
                { value: "artist", label: "Artis" },
                { value: "album", label: "Album" },
              ]}
              value={sortBy}
              onChange={(v) => v && onSortChange(v)}
              style={{ width: 120 }}
            />
            <Select
              aria-label="Tata letak koleksi"
              data={[
                { value: "list", label: "Daftar" },
                { value: "grid", label: "Grid" },
              ]}
              value={layout}
              onChange={(v) => v && onLayoutChange(v)}
              style={{ width: 112 }}
            />
          </div>
        )}
      </div>

      {view.type === "home" && heroItem && !loading && !pageError && (
        <EditorialHero
          item={heroItem}
          playing={current?.id === heroItem.id && playing}
          liked={current?.id === heroItem.id ? currentLiked : Boolean(heroItem.liked)}
          canLike={Boolean(status?.google.connected && current?.id === heroItem.id && busy !== "like")}
          artwork={current?.id === heroItem.id ? artwork : null}
          stream={current?.id === heroItem.id ? stream : null}
          nativeMode={nativeMode}
          meteredBlocked={meteredBlocked}
          reduceMotion={features.reduceMotion}
          language={features.language}
          onPlayToggle={() => {
            if (current?.id === heroItem.id) {
              onTogglePlay();
            } else {
              onBegin(heroItem, [heroItem]);
            }
          }}
          onLike={onLikeCurrent}
        />
      )}

      {view.type === "home" && !status?.google.connected && (
        <section className="connect-banner">
          <div className="connect-mark">
            <Disc3 size={34} strokeWidth={1.3} />
          </div>
          <div className="connect-copy">
            <h2>Musikmu, tetap terhubung.</h2>
            <p>
              Masuk untuk rekomendasi personal, playlist, dan lagu yang kamu sukai.
            </p>
          </div>
          <Button
            variant="primary"
            size="sm"
            leftSection={<LogIn size={15} />}
            onClick={onOpenLogin}
          >
            Masuk Google
          </Button>
        </section>
      )}

      {view.type === "search" && (
        <SegmentedControl
          className="search-filters"
          value={view.kind || ""}
          onChange={onSearchKind}
          data={[
            { label: "Semua", value: "" },
            { label: "Lagu", value: "song" },
            { label: "Album", value: "album" },
            { label: "Artis", value: "artist" },
            { label: "Playlist", value: "playlist" },
          ]}
        />
      )}

      {view.type === "library" && (
        <>
          <AccountPins
            enabled={!!status?.google.connected && !accountSwitching}
            accountIdentity={`${status?.google.name || ""}:${accountGeneration}`}
            play={(item, context) => onBegin(item, context)}
          />
          <Tabs value={libraryTab} onChange={onLibraryTab} className="library-tabs">
            <TabsList>
              <Tab value="playlists">Playlist</Tab>
              <Tab value="songs">Lagu disukai</Tab>
              <Tab value="albums">Album</Tab>
              <Tab value="artists">Artis</Tab>
            </TabsList>
          </Tabs>
        </>
      )}

      {loading ? (
        <div className="loading-state">
          <Spinner size={18} />
          <span className="ui-muted-note">Mengambil musik…</span>
          <div className="skeleton-row">
            {[0, 1, 2, 3].map((n) => (
              <div className="skeleton-cover" key={n} />
            ))}
          </div>
        </div>
      ) : pageError ? (
        <div className="empty-state">
          <AlertCircle size={36} strokeWidth={1.3} />
          <h2>Musik belum bisa dimuat</h2>
          <p>{pageError}</p>
          <Button
            variant="default"
            leftSection={<RefreshCw size={15} />}
            onClick={onReload}
          >
            Coba lagi
          </Button>
        </div>
      ) : view.type === "library" && !status?.google.connected ? (
        <div className="empty-state">
          <Library size={38} strokeWidth={1.2} />
          <h2>Library milikmu ada di sini</h2>
          <p>
            Hubungkan akun Google untuk membuka koleksi yang sudah kamu simpan.
          </p>
          <Button variant="primary" onClick={onOpenLogin}>
            Masuk Google
          </Button>
        </div>
      ) : page &&
        !page.items.length &&
        !page.shelves.some((shelf) => shelf.browseId) ? (
        <div className="empty-state">
          <Search size={36} strokeWidth={1.2} />
          <h2>
            {view.type === "search"
              ? "Belum menemukan yang cocok"
              : "Belum ada musik yang ditampilkan"}
          </h2>
          <p>
            {view.type === "search"
              ? "Coba judul, nama artis, atau kategori lain."
              : "Coba muat ulang atau cari musik lewat kolom pencarian."}
          </p>
          <Button variant="subtle" onClick={onReload}>
            Muat ulang
          </Button>
        </div>
      ) : page &&
        (view.type === "search" ||
          isCollection ||
          (view.type === "library" && libraryTab === "songs")) ? (
        renderRows(page.items)
      ) : (
        page?.shelves
          .filter(
            (shelf) =>
              view.type !== "home" ||
              !features.hiddenShelves.includes(shelf.title),
          )
          .map((shelf, index) => {
            const visibleItems = visibleCatalogItems(shelf.items);
            if (!visibleItems.length && !shelf.browseId) return null;
            return view.type === "home" ? (
              <ShelfCarousel
                key={`${shelf.title}-${index}`}
                title={shelf.title}
                count={visibleItems.length}
              >
                {renderCards(visibleItems, visibleItems)}
              </ShelfCarousel>
            ) : (
              <section
                className="music-section"
                key={`${shelf.title}-${index}`}
              >
                <div className="section-heading">
                  <h2>{shelf.title}</h2>
                  <span>{shelf.items.length} pilihan</span>
                  {shelf.browseId && (
                    <Button
                      variant="subtle"
                      size="xs"
                      aria-label={`Lihat semua ${shelf.title}`}
                      onClick={() => onBrowseShelf(shelf)}
                    >
                      Lihat semua
                    </Button>
                  )}
                </div>
                {isArtist &&
                visibleItems.length > 0 &&
                visibleItems.every((item) => item.kind === "song") ? (
                  renderRows(visibleItems)
                ) : (
                  <div
                    className={`music-grid ${view.type === "library" ? `library-${layout}` : ""}`}
                  >
                    {renderCards(visibleItems, visibleItems)}
                  </div>
                )}
              </section>
            );
          })
      )}

      {page?.continuation &&
        ["search", "browse", "library"].includes(view.type) && (
          <div className="load-more-wrap">
            <Button
              variant="default"
              loading={busy === "more"}
              onClick={onLoadMore}
            >
              Muat lebih banyak
            </Button>
          </div>
        )}

      <footer className="content-footer">
        <span>ytmd</span>
        <span>Ruang dengar editorial pribadi.</span>
      </footer>
    </>
  );
}
