import {
  ArrowDown,
  ArrowUp,
  Disc3,
  Ellipsis,
  Heart,
  ListEnd,
  ListMusic,
  Plus,
  Trash2,
  UserRound,
} from "lucide-react";
import { Menu, MenuDivider, MenuItem } from "../ui";
import { t } from "../i18n";
import type { Item, Page } from "../types";
import type { PlaylistAction } from "../PlaylistEditor";

export type TrackMenuProps = {
  item: Item;
  index?: number;
  queueLength: number;
  page: Page | null;
  viewType: string;
  viewId?: string;
  language: string;
  googleConnected: boolean;
  canEditAccount: boolean;
  busy: string;
  likes: Record<string, boolean>;
  albumSaved: Record<string, boolean>;
  onAddQueue: (item: Item, playNext: boolean) => void;
  onLike: (item: Item) => void;
  onChoosePlaylist: (item: Item) => void;
  onPlaylistAction: (action: PlaylistAction) => void;
  onChangeAlbum: (item: Item, saved: boolean) => void;
  onRemoveFromPlaylist: (item: Item) => void;
  onReorderPlaylist: (item: Item, beforeSetVideoId: string) => void;
  onMoveQueue: (from: number, to: number) => void;
  onRemoveQueue: (index: number) => void;
  onGoToArtist?: (item: Item) => void;
  onGoToAlbum?: (item: Item) => void;
};

export function TrackMenu({
  item,
  index,
  queueLength,
  page,
  viewType,
  viewId,
  language,
  googleConnected,
  canEditAccount,
  busy,
  likes,
  albumSaved,
  onAddQueue,
  onLike,
  onChoosePlaylist,
  onPlaylistAction,
  onChangeAlbum,
  onRemoveFromPlaylist,
  onReorderPlaylist,
  onMoveQueue,
  onRemoveQueue,
  onGoToArtist,
  onGoToAlbum,
}: TrackMenuProps) {
  const albumIsSaved = albumSaved[item.id] ?? item.librarySaved;
  const albumBrowseID = item.browseId?.startsWith("MPRE")
    ? item.browseId
    : item.id.startsWith("MPRE")
      ? item.id
      : undefined;

  const editablePlaylistID =
    item.playlistId || (item.browseId?.startsWith("VL") ? item.browseId : "");

  // Playlist ownership & capability gating: hide rename/delete/reorder when explicitly false
  const canEditPlaylistItem = item.editable !== false;
  const canDeletePlaylistItem =
    item.canDelete !== undefined ? item.canDelete : item.editable !== false;
  const pageAllowsEdit = page?.editable !== false;
  const pageAllowsReorder = page?.canReorder !== false && page?.editable !== false;

  const playlistItems = page?.items ?? [];
  const occurrence = item.setVideoId
    ? playlistItems.findIndex((x) => x.setVideoId === item.setVideoId)
    : -1;
  const playlistContext =
    index === undefined &&
    viewType === "browse" &&
    viewId?.startsWith("VL") &&
    viewId !== "VLLM" &&
    !!item.setVideoId &&
    occurrence >= 0;

  const previousOccurrence = playlistItems[occurrence - 1]?.setVideoId;
  const nextOccurrence = playlistItems[occurrence + 1]?.setVideoId;
  const successor = playlistItems[occurrence + 2]?.setVideoId;
  const downKnown =
    !!nextOccurrence &&
    (!!successor ||
      (occurrence + 2 === playlistItems.length && !page?.continuation));

  return (
    <Menu
      trigger={({ ref, onClick, ...aria }) => (
        <button
          ref={ref}
          type="button"
          className="ui-icon-btn ui-icon-btn--subtle ui-icon-btn--sm"
          aria-label={`Menu ${item.title}`}
          onClick={onClick}
          {...aria}
        >
          <Ellipsis size={17} />
        </button>
      )}
    >
      {item.kind === "playlist" &&
        editablePlaylistID &&
        (canEditPlaylistItem || canDeletePlaylistItem) && (
          <>
            {canEditPlaylistItem && (
              <MenuItem
                disabled={!canEditAccount}
                onClick={() =>
                  onPlaylistAction({
                    kind: "edit",
                    id: editablePlaylistID,
                    title: item.title,
                  })
                }
              >
                {t(language, "editPlaylist")}
              </MenuItem>
            )}
            {canDeletePlaylistItem && (
              <MenuItem
                disabled={!canEditAccount}
                danger
                onClick={() =>
                  onPlaylistAction({
                    kind: "delete",
                    id: editablePlaylistID,
                    title: item.title,
                  })
                }
              >
                {t(language, "deletePlaylist")}
              </MenuItem>
            )}
            <MenuDivider />
          </>
        )}

      {item.kind === "album" && (
        <>
          {albumIsSaved !== true && (
            <MenuItem
              disabled={
                !canEditAccount ||
                busy === "album-library" ||
                (!item.playlistId && !albumBrowseID)
              }
              onClick={() => onChangeAlbum(item, true)}
            >
              {t(language, "saveAlbum")}
            </MenuItem>
          )}
          {albumIsSaved !== false && (
            <MenuItem
              disabled={
                !canEditAccount ||
                busy === "album-library" ||
                (!item.playlistId && !albumBrowseID)
              }
              onClick={() => onChangeAlbum(item, false)}
            >
              {t(language, "removeAlbum")}
            </MenuItem>
          )}
        </>
      )}

      {item.kind === "song" && (
        <>
          <MenuItem
            leftSection={<ListMusic size={15} />}
            onClick={() => onAddQueue(item, true)}
          >
            Putar berikutnya
          </MenuItem>
          <MenuItem
            leftSection={<ListEnd size={15} />}
            onClick={() => onAddQueue(item, false)}
          >
            Tambahkan ke antrean
          </MenuItem>
          <MenuDivider />
          <MenuItem
            disabled={!googleConnected}
            leftSection={<Heart size={15} />}
            onClick={() => onLike(item)}
          >
            {likes[item.id] ?? item.liked ? "Hapus like" : "Sukai lagu"}
          </MenuItem>
          <MenuItem
            disabled={!googleConnected}
            leftSection={<Plus size={15} />}
            onClick={() => onChoosePlaylist(item)}
          >
            {t(language, "saveToPlaylist")}
          </MenuItem>
          {(onGoToAlbum || onGoToArtist) && (
            <>
              <MenuDivider />
              {onGoToAlbum && (
                <MenuItem
                  leftSection={<Disc3 size={15} />}
                  disabled={!item.albumBrowseId}
                  onClick={() => item.albumBrowseId && onGoToAlbum(item)}
                >
                  {t(language, "goToAlbum")}
                </MenuItem>
              )}
              {onGoToArtist && (
                <MenuItem
                  leftSection={<UserRound size={15} />}
                  disabled={!item.artistBrowseId}
                  onClick={() => item.artistBrowseId && onGoToArtist(item)}
                >
                  {t(language, "goToArtist")}
                </MenuItem>
              )}
            </>
          )}
          {item.setVideoId &&
            viewId?.startsWith("VL") &&
            viewId !== "VLLM" &&
            index === undefined &&
            pageAllowsEdit && (
              <MenuItem
                danger
                disabled={!googleConnected}
                leftSection={<Trash2 size={15} />}
                onClick={() => onRemoveFromPlaylist(item)}
              >
                Hapus dari playlist
              </MenuItem>
            )}
          {playlistContext && pageAllowsReorder && (
            <>
              <MenuDivider />
              <MenuItem
                leftSection={<ArrowUp size={15} />}
                disabled={
                  !previousOccurrence ||
                  !canEditAccount ||
                  busy === "playlist-reorder"
                }
                onClick={() =>
                  previousOccurrence && onReorderPlaylist(item, previousOccurrence)
                }
              >
                {t(language, "playlistMoveUp")}
              </MenuItem>
              <MenuItem
                leftSection={<ArrowDown size={15} />}
                title={
                  !downKnown && page?.continuation
                    ? t(language, "loadPlaylistOrder")
                    : undefined
                }
                disabled={
                  !downKnown || !canEditAccount || busy === "playlist-reorder"
                }
                onClick={() =>
                  downKnown && onReorderPlaylist(item, successor || "")
                }
              >
                {t(language, "playlistMoveDown")}
              </MenuItem>
            </>
          )}
        </>
      )}

      {index !== undefined && (
        <>
          <MenuDivider />
          <MenuItem
            leftSection={<ArrowUp size={15} />}
            disabled={index === 0}
            onClick={() => onMoveQueue(index, index - 1)}
          >
            Pindah ke atas
          </MenuItem>
          <MenuItem
            leftSection={<ArrowDown size={15} />}
            disabled={index === queueLength - 1}
            onClick={() => onMoveQueue(index, index + 1)}
          >
            Pindah ke bawah
          </MenuItem>
          <MenuItem
            danger
            leftSection={<Trash2 size={15} />}
            onClick={() => onRemoveQueue(index)}
          >
            Hapus dari antrean
          </MenuItem>
        </>
      )}
    </Menu>
  );
}
