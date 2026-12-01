import { Button, Dialog, Select } from "../ui";
import type { Item } from "../types";

export function PlaylistPickerModal({
  target,
  playlists,
  playlistID,
  busy,
  onSelect,
  onClose,
  onAdd,
}: {
  target: Item | null;
  playlists: Item[];
  playlistID: string | null;
  busy: string;
  onSelect: (id: string | null) => void;
  onClose: () => void;
  onAdd: () => void;
}) {
  return (
    <Dialog open={!!target} onClose={onClose} title="Tambahkan ke playlist" size="sm">
      <div className="ui-stack-md">
        <p className="ui-muted-note">{target?.title}</p>
        <Select
          label="Playlist akun Google"
          placeholder={busy === "playlists" ? "Memuat playlist…" : "Pilih playlist"}
          data={playlists.map((p) => ({
            value: p.playlistId || p.browseId || p.id,
            label: p.title,
          }))}
          value={playlistID}
          onChange={onSelect}
        />
        <Button
          variant="primary"
          disabled={!playlistID || !target}
          loading={busy === "playlist-add"}
          onClick={onAdd}
        >
          Tambahkan
        </Button>
      </div>
    </Dialog>
  );
}
