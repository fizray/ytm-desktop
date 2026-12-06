import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  AudioLines,
  Bookmark,
  Disc3,
  Library,
  LogIn,
  Pause,
  Play,
  RefreshCw,
  Search,
  Shuffle,
  ThumbsUp,
  Volume2,
} from "lucide-react";
import { api } from "../api";
import { Cover, resolveImageSrc } from "./Cover";
import { AccountPins } from "../AccountPins";
import { ShelfCarousel } from "../ShelfCarousel";
import {
  Button,
  SegmentedControl,
  Select,
  Spinner,
  Tabs,
  TabsList,
  Tab,
  toast,
} from "../ui";
import { time } from "../queue";
import { t } from "../i18n";
import type { NavView } from "./Sidebar";
import type { Features, Item, Page, Shelf, Status } from "../types";
import "./AlbumView.css";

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
  playing: boolean;
  canEditAccount: boolean;
  accountSwitching: boolean;
  accountGeneration: number;
  busy: string;
  libraryTab: string;
  sortBy: string;
  layout: string;
  onBegin: (item: Item, context: Item[], mix?: boolean) => void;
  onBrowseShelf: (shelf: Shelf) => void;
  onOpenLogin: () => void;
  onReload: () => void;
  onLoadMore: () => void;
  onCreatePlaylist: () => void;
  onSearchKind: (kind: string) => void;
  onLibraryTab: (tab: string) => void;
  onSortChange: (sort: string) => void;
  onLayoutChange: (layout: string) => void;
  renderTrackMenu: (item: Item, index?: number) => React.ReactNode;
  likes?: Record<string, boolean>;
  onLike?: (item: Item) => void;
  albumSaved?: Record<string, boolean>;
  onChangeAlbum?: (item: Item, saved: boolean) => void;
  onTogglePlay?: () => void;
};

export function CatalogContent({
  view,
  page,
  loading,
  pageError,
  status,
  features,
  current,
  playing,
  canEditAccount,
  accountSwitching,
  accountGeneration,
  busy,
  libraryTab,
  sortBy,
  layout,
  onBegin,
  onBrowseShelf,
  onOpenLogin,
  onReload,
  onLoadMore,
  onCreatePlaylist,
  onSearchKind,
  onLibraryTab,
  onSortChange,
  onLayoutChange,
  renderTrackMenu,
  likes,
  onLike,
  albumSaved,
  onChangeAlbum,
  onTogglePlay,
}: CatalogContentProps) {
  const isArtist =
    view.type === "browse" && (view.kind === "artist" || view.id?.startsWith("UC"));
  const isAlbum =
    view.type === "browse" &&
    !isArtist &&
    (view.kind === "album" || view.id?.startsWith("MPRE") || Boolean(page?.album));
  const isCollection = view.type === "browse" && !isArtist && !isAlbum;

  const [descExpanded, setDescExpanded] = useState(false);
  const [localLikes, setLocalLikes] = useState<Record<string, boolean>>({});
  const [likeBusyId, setLikeBusyId] = useState<string>("");
  const [localAlbumSaved, setLocalAlbumSaved] = useState<boolean | undefined>(
    undefined,
  );
  const [albumSaveBusy, setAlbumSaveBusy] = useState(false);

  useEffect(() => {
    setDescExpanded(false);
    setLocalLikes({});
    setLikeBusyId("");
    setLocalAlbumSaved(undefined);
    setAlbumSaveBusy(false);
  }, [view.id, view.type, accountGeneration]);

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
          <Cover item={item} size={226} />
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

  function formatAlbumDuration(totalSeconds: number, en: boolean): string {
    if (totalSeconds <= 0) return "";
    const mins = Math.floor(totalSeconds / 60);
    if (mins < 1) return en ? `${totalSeconds} sec` : `${totalSeconds} dtk`;
    if (mins < 60) {
      return en
        ? `${mins} ${mins === 1 ? "minute" : "minutes"}`
        : `${mins} menit`;
    }
    const hours = Math.floor(mins / 60);
    const rem = mins % 60;
    if (rem === 0) {
      return en
        ? `${hours} ${hours === 1 ? "hour" : "hours"}`
        : `${hours} jam`;
    }
    return en ? `${hours} hr ${rem} min` : `${hours} jam ${rem} mnt`;
  }

  function renderAlbumView(activePage: Page) {
    const en = features.language === "en";
    const meta = activePage.album;
    const primaryShelf = activePage.shelves.find((s) =>
      s.items.some((it) => it.kind === "song"),
    );
    const rawTracks = primaryShelf
      ? primaryShelf.items.filter((it) => it.kind === "song")
      : activePage.items.filter((it) => it.kind === "song");
    const tracks = visibleCatalogItems(rawTracks);
    const extraShelves = activePage.shelves.filter(
      (s) => s !== primaryShelf && (s.items.length > 0 || Boolean(s.browseId)),
    );

    const albumTitle = meta?.title || activePage.title || view.title;
    const albumArtist =
      meta?.artist || tracks.find((it) => it.artist)?.artist || "";
    const albumArtistBrowseId = meta?.artistBrowseId || "";
    const albumArtistAvatar = resolveImageSrc(meta?.artistAvatar);
    const albumCover =
      meta?.thumbnail || tracks.find((it) => it.thumbnail)?.thumbnail || "";
    const albumBrowseId =
      meta?.browseId || (view.id?.startsWith("MPRE") ? view.id : "");
    const albumPlaylistId =
      meta?.playlistId || tracks.find((it) => it.playlistId)?.playlistId || "";
    const albumKey = albumBrowseId || albumPlaylistId || view.id || albumTitle;

    const totalSec = tracks.reduce((sum, it) => sum + (it.duration || 0), 0);
    const trackCount = meta?.trackCount || tracks.length;
    const line1 =
      meta?.subtitle ||
      [meta?.type || "Album", meta?.year].filter(Boolean).join(" · ");
    const line2 =
      meta?.secondSubtitle ||
      [
        trackCount > 0
          ? en
            ? `${trackCount} ${trackCount === 1 ? "song" : "songs"}`
            : `${trackCount} lagu`
          : "",
        meta?.durationText || formatAlbumDuration(totalSec, en),
      ]
        .filter(Boolean)
        .join(" · ");

    const albumItem: Item = {
      id: albumBrowseId || albumKey,
      browseId: albumBrowseId || undefined,
      playlistId: albumPlaylistId || undefined,
      title: albumTitle,
      artist: albumArtist,
      thumbnail: albumCover || undefined,
      duration: totalSec,
      kind: "album",
      year: meta?.year,
      librarySaved: meta?.librarySaved,
    };

    const isSaved =
      localAlbumSaved ??
      (albumKey in (albumSaved || {}) ? albumSaved![albumKey] : undefined) ??
      meta?.librarySaved ??
      false;

    const currentInAlbum = Boolean(
      current && tracks.some((tr) => tr.id === current.id),
    );
    const isAlbumPlaying = currentInAlbum && playing;
    const backdropSrc = resolveImageSrc(albumCover);
    const description = (meta?.description || "").trim();
    const canToggleSave =
      Boolean(status?.google.connected) &&
      !accountSwitching &&
      Boolean(albumBrowseId || albumPlaylistId);

    async function handleToggleAlbumSave() {
      if (!status?.google.connected) {
        onOpenLogin();
        return;
      }
      if (!canToggleSave || albumSaveBusy) return;
      const targetSaved = !isSaved;
      if (onChangeAlbum) {
        onChangeAlbum(albumItem, targetSaved);
        return;
      }
      setAlbumSaveBusy(true);
      try {
        const res = await api<{
          accepted: boolean;
          confirmed: boolean;
          saved?: boolean;
        }>("album/library", {
          ...(albumPlaylistId ? { playlistId: albumPlaylistId } : {}),
          ...(albumBrowseId ? { browseId: albumBrowseId } : {}),
          saved: targetSaved,
        });
        if (res.confirmed && typeof res.saved === "boolean") {
          setLocalAlbumSaved(res.saved);
          toast.show({
            message: t(
              features.language,
              res.saved ? "albumSaved" : "albumRemoved",
            ),
            tone: "neutral",
          });
        } else {
          toast.show({
            message: t(features.language, "albumUnconfirmed"),
            tone: "warning",
          });
        }
      } catch (err) {
        toast.show({
          message:
            err instanceof Error
              ? err.message
              : t(features.language, "albumUnconfirmed"),
          tone: "danger",
        });
      } finally {
        setAlbumSaveBusy(false);
      }
    }

    async function handleTrackLike(item: Item, currentlyLiked: boolean) {
      if (!status?.google.connected) {
        onOpenLogin();
        return;
      }
      if (onLike) {
        onLike(item);
        return;
      }
      if (likeBusyId === item.id) return;
      const nextLiked = !currentlyLiked;
      setLikeBusyId(item.id);
      setLocalLikes((prev) => ({ ...prev, [item.id]: nextLiked }));
      try {
        await api("like", { id: item.id, liked: nextLiked });
        toast.show({
          message: nextLiked
            ? en
              ? "Added to liked songs"
              : "Lagu disukai di akun Google"
            : en
              ? "Removed from liked songs"
              : "Like dihapus",
          tone: "neutral",
        });
      } catch (err) {
        setLocalLikes((prev) => ({ ...prev, [item.id]: currentlyLiked }));
        toast.show({
          message:
            err instanceof Error
              ? err.message
              : en
                ? "Failed to update like status"
                : "Gagal mengubah status suka",
          tone: "danger",
        });
      } finally {
        setLikeBusyId("");
      }
    }

    return (
      <section className="album-view" aria-label={albumTitle}>
        {backdropSrc && (
          <div className="album-backdrop" aria-hidden="true">
            <div
              className="album-backdrop-image"
              style={{ backgroundImage: `url("${backdropSrc}")` }}
            />
          </div>
        )}

        <div className="album-layout">
          <aside className="album-hero">
            {albumArtist &&
              (albumArtistBrowseId ? (
                <button
                  type="button"
                  className="album-artist-row"
                  onClick={() =>
                    onBegin(
                      {
                        id: albumArtistBrowseId,
                        browseId: albumArtistBrowseId,
                        title: albumArtist,
                        artist: albumArtist,
                        duration: 0,
                        kind: "artist",
                      },
                      [],
                    )
                  }
                >
                  {albumArtistAvatar && (
                    <img
                      className="album-artist-avatar"
                      src={albumArtistAvatar}
                      alt=""
                      width={24}
                      height={24}
                      referrerPolicy="same-origin"
                    />
                  )}
                  <span className="album-artist-name">{albumArtist}</span>
                </button>
              ) : (
                <div className="album-artist-row">
                  {albumArtistAvatar && (
                    <img
                      className="album-artist-avatar"
                      src={albumArtistAvatar}
                      alt=""
                      width={24}
                      height={24}
                      referrerPolicy="same-origin"
                    />
                  )}
                  <span className="album-artist-name">{albumArtist}</span>
                </div>
              ))}

            <div className="album-cover-frame">
              <Cover
                item={albumItem}
                srcOverride={albumCover}
                size={544}
                priority
                className="album-cover-img"
              />
            </div>

            <h1 className="album-title">{albumTitle}</h1>

            <div className="album-meta">
              {line1 && <span>{line1}</span>}
              {line2 && <span>{line2}</span>}
            </div>

            {description && (
              <div className="album-description-wrap">
                <p
                  className={`album-description ${!descExpanded ? "is-clamped" : ""}`}
                >
                  {description}
                </p>
                {description.length > 110 && (
                  <button
                    type="button"
                    className="album-description-toggle"
                    onClick={() => setDescExpanded((v) => !v)}
                  >
                    {descExpanded
                      ? en
                        ? "Less"
                        : "Lebih sedikit"
                      : en
                        ? "More"
                        : "Selengkapnya"}
                  </button>
                )}
              </div>
            )}

            <div className="album-actions">
              <button
                type="button"
                className={`album-circle-btn ${isSaved ? "is-saved" : ""}`}
                aria-label={t(
                  features.language,
                  isSaved ? "removeAlbum" : "saveAlbum",
                )}
                aria-pressed={isSaved}
                title={t(
                  features.language,
                  isSaved ? "removeAlbum" : "saveAlbum",
                )}
                disabled={
                  albumSaveBusy ||
                  busy === "album-library" ||
                  (Boolean(status?.google.connected) && !canToggleSave)
                }
                onClick={() => void handleToggleAlbumSave()}
              >
                <Bookmark
                  size={19}
                  fill={isSaved ? "currentColor" : "none"}
                />
              </button>

              <button
                type="button"
                className="album-play-btn"
                aria-label={
                  isAlbumPlaying
                    ? t(features.language, "pause")
                    : t(features.language, "play")
                }
                disabled={!tracks.length}
                onClick={() => {
                  if (!tracks.length) return;
                  if (currentInAlbum && onTogglePlay) {
                    onTogglePlay();
                    return;
                  }
                  onBegin(tracks[0], tracks);
                }}
              >
                {isAlbumPlaying ? (
                  <Pause size={24} fill="currentColor" />
                ) : (
                  <Play size={24} fill="currentColor" style={{ marginLeft: 2 }} />
                )}
              </button>

              <button
                type="button"
                className="album-circle-btn"
                aria-label={en ? "Shuffle" : "Putar acak"}
                title={en ? "Shuffle" : "Putar acak"}
                disabled={!tracks.length}
                onClick={() => {
                  if (tracks.length) onBegin(tracks[0], tracks, true);
                }}
              >
                <Shuffle size={18} />
              </button>

              {albumBrowseId && (
                <div className="album-menu-slot">
                  {renderTrackMenu(albumItem)}
                </div>
              )}
            </div>
          </aside>

          <div className="album-tracks" role="list">
            {tracks.map((item, i) => {
              const isCurrent = current?.id === item.id;
              const isTrackLiked =
                item.id in (likes || {})
                  ? Boolean(likes![item.id])
                  : item.id in localLikes
                    ? localLikes[item.id]
                    : Boolean(item.liked);
              const showArtist =
                Boolean(item.artist) &&
                item.artist.toLowerCase() !== albumArtist.toLowerCase();
              const subText = [
                showArtist ? item.artist : "",
                item.plays || "",
              ]
                .filter(Boolean)
                .join(" · ");

              return (
                <div
                  key={`${item.id}-${i}`}
                  role="listitem"
                  className={`album-track-row ${isCurrent ? "is-current" : ""}`}
                >
                  <button
                    type="button"
                    className="album-track-index"
                    aria-label={`${en ? "Play" : "Putar"} ${item.title}`}
                    onClick={() => onBegin(item, tracks)}
                  >
                    {isCurrent && playing ? (
                      <Volume2 size={17} />
                    ) : (
                      <>
                        <span className="album-track-num">{i + 1}</span>
                        <span className="album-track-play-icon">
                          <Play size={14} fill="currentColor" />
                        </span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    className="album-track-main"
                    onClick={() => onBegin(item, tracks)}
                  >
                    <strong className="album-track-title">{item.title}</strong>
                    {subText && (
                      <small className="album-track-sub">{subText}</small>
                    )}
                  </button>

                  <div className="album-track-end">
                    <button
                      type="button"
                      className={`album-like-btn ${isTrackLiked ? "is-liked" : ""}`}
                      aria-label={
                        isTrackLiked
                          ? en
                            ? `Unlike ${item.title}`
                            : `Hapus suka ${item.title}`
                          : en
                            ? `Like ${item.title}`
                            : `Sukai ${item.title}`
                      }
                      aria-pressed={isTrackLiked}
                      disabled={likeBusyId === item.id}
                      onClick={() => void handleTrackLike(item, isTrackLiked)}
                    >
                      <ThumbsUp
                        size={16}
                        fill={isTrackLiked ? "currentColor" : "none"}
                      />
                    </button>

                    <span className="album-track-duration">
                      {item.duration ? time(item.duration) : "—"}
                    </span>

                    <div className="album-track-menu">
                      {renderTrackMenu(item)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {extraShelves.length > 0 && (
          <div className="album-extra-shelves">
            {extraShelves.map((shelf, index) => {
              const visibleItems = visibleCatalogItems(shelf.items);
              if (!visibleItems.length && !shelf.browseId) return null;
              return (
                <section
                  className="music-section"
                  key={`${shelf.title}-${index}`}
                >
                  <div className="section-heading">
                    <h2>{shelf.title}</h2>
                    <span>{visibleItems.length}</span>
                    {shelf.browseId && (
                      <Button
                        variant="subtle"
                        size="xs"
                        aria-label={`Lihat semua ${shelf.title}`}
                        onClick={() => onBrowseShelf(shelf)}
                      >
                        {en ? "See all" : "Lihat semua"}
                      </Button>
                    )}
                  </div>
                  <div className="music-grid">
                    {renderCards(visibleItems, visibleItems)}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </section>
    );
  }

  if (page && isAlbum) {
    return renderAlbumView(page);
  }

  return (
    <div className="catalog-container">
      {view.type !== "home" && (
        <div className="page-heading">
          <div>
            <span className="editorial-page-kicker">
              {view.type.toUpperCase()}
            </span>
            <h1>{view.title}</h1>
            <p>
              {view.type === "search"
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
        isAlbum ? (
          <div className="album-skeleton" aria-busy="true">
            <div className="album-skeleton-hero">
              <div className="album-skeleton-line" style={{ width: 120 }} />
              <div className="album-skeleton-cover" />
              <div className="album-skeleton-line" style={{ width: 180, height: 22 }} />
              <div className="album-skeleton-line" style={{ width: 140 }} />
            </div>
            <div className="album-skeleton-tracks">
              {[0, 1, 2, 3, 4, 5].map((n) => (
                <div className="album-skeleton-row" key={n} />
              ))}
            </div>
          </div>
        ) : (
          <div className="loading-state">
            <Spinner size={18} />
            <span className="ui-muted-note">Mengambil musik…</span>
            <div className="skeleton-row">
              {[0, 1, 2, 3].map((n) => (
                <div className="skeleton-cover" key={n} />
              ))}
            </div>
          </div>
        )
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
    </div>
  );
}
