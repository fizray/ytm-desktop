import { Dialog } from "../ui";
import { ReplayView, aggregateReplay } from "../Replay";
import type { Period } from "../Replay";
import { t } from "../i18n";
import type { ListeningEvent } from "../types";

export default function ReplayModal({
  open,
  onClose,
  events,
  period,
  onPeriod,
  genreEnabled,
  language,
}: {
  open: boolean;
  onClose: () => void;
  events: ListeningEvent[];
  period: Period;
  onPeriod: (p: Period) => void;
  genreEnabled: boolean;
  language: string;
}) {
  function exportCard() {
    const r = aggregateReplay(events, period);
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 630;
    const c = canvas.getContext("2d");
    if (!c) return;
    c.fillStyle = "#121316";
    c.fillRect(0, 0, 1200, 630);
    c.fillStyle = "#e07a5f";
    c.font = "700 20px sans-serif";
    c.fillText("YTMD REPLAY", 64, 72);
    c.fillStyle = "#f4f5f7";
    c.font = "700 54px sans-serif";
    c.fillText("Your Replay", 64, 134);
    c.font = "500 28px sans-serif";
    c.fillStyle = "#9ca3b0";
    c.fillText(
      `${r.plays} plays · ${(r.seconds / 3600).toFixed(1)} hours · ${r.unique} tracks`,
      64,
      194,
    );
    c.fillStyle = "#f4f5f7";
    c.font = "500 23px sans-serif";
    r.songs
      .slice(0, 8)
      .forEach((x, i) =>
        c.fillText(
          `${i + 1}. ${x.name}${x.artist ? ` · ${x.artist}` : ""} · ${x.plays}`,
          64,
          258 + i * 42,
        ),
      );
    const a = document.createElement("a");
    a.download = "ytmd-replay.png";
    a.href = canvas.toDataURL("image/png");
    a.click();
  }

  return (
    <Dialog open={open} onClose={onClose} title={t(language, "replay")} size="lg">
      <ReplayView
        events={events}
        period={period}
        onPeriod={onPeriod}
        genreEnabled={genreEnabled}
        language={language}
        exportCard={exportCard}
      />
    </Dialog>
  );
}
