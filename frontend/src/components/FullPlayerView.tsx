import { ChevronLeft, Maximize2 } from "lucide-react";
import { Cover } from "./Cover";
import { LyricsPanel } from "../LyricsPanel";
import { Button, Tabs, TabsList, Tab, TabPanel } from "../ui";
import { t } from "../i18n";
import type { Item } from "../types";

export type FullPlayerViewProps = {
  item: Item;
  queue: Item[];
  index: number;
  seek: (seconds: number) => void;
  onBack: () => void;
  onPick: (index: number) => void;
  onFullscreen: () => void;
  onOpenZen: () => void;
  reduceMotion: boolean;
  language: string;
};

export function FullPlayerView({
  item,
  queue,
  index,
  seek,
  onBack,
  onPick,
  onFullscreen,
  onOpenZen,
  reduceMotion,
  language,
}: FullPlayerViewProps) {
  const metadata = [
    item.releaseDate || item.year,
    item.viewCount != null
      ? `${t(language, "views")}: ${item.viewCount.toLocaleString()}`
      : "",
    item.likeCount != null
      ? `${t(language, "likes")}: ${item.likeCount.toLocaleString()}`
      : "",
    item.commentCount != null
      ? `${t(language, "comments")}: ${item.commentCount.toLocaleString()}`
      : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <section
      className="full-player-screen"
      aria-label={language === "en" ? "Full player" : "Pemutar penuh"}
    >
      <div className="full-player-nav">
        <Button
          variant="subtle"
          leftSection={<ChevronLeft size={16} />}
          onClick={onBack}
        >
          {t(language, "backBrowse")}
        </Button>
        <div className="ui-row-xs">
          <Button
            variant="default"
            size="xs"
            leftSection={<Maximize2 size={14} />}
            onClick={onOpenZen}
          >
            {t(language, "zenFocus")}
          </Button>
          <Button variant="light" size="xs" onClick={onFullscreen}>
            {t(language, "fullscreen")}
          </Button>
        </div>
      </div>

      <div className="full-player-stage">
        <div className="full-art">
          <Cover item={item} size={320} priority />
        </div>

        <div className="full-copy">
          <span className="editorial-hero-kicker">
            {t(language, "nowPlaying").toLocaleUpperCase()}
          </span>
          <h2>{item.title}</h2>
          <p className="full-copy-artist">{item.artist}</p>
          <p className="ui-muted-note">
            {item.album || t(language, "albumUnavailable")}
          </p>
          {metadata && <p className="ui-muted-note">{metadata}</p>}
        </div>

        <Tabs defaultValue="next" className="full-player-tabs">
          <TabsList>
            <Tab value="next">{t(language, "upNext")}</Tab>
            <Tab value="lyrics">{t(language, "lyrics")}</Tab>
          </TabsList>
          <TabPanel value="next">
            <div className="full-up-next">
              {queue.slice(index + 1).length ? (
                queue.slice(index + 1).map((entry, i) => (
                  <button
                    type="button"
                    key={`${entry.id}-${i}`}
                    onClick={() => onPick(index + 1 + i)}
                  >
                    <Cover item={entry} size={40} />
                    <span>
                      <strong>{entry.title}</strong>
                      <small>{entry.artist}</small>
                    </span>
                  </button>
                ))
              ) : (
                <p className="ui-muted-note">{t(language, "noUpcoming")}</p>
              )}
            </div>
          </TabPanel>
          <TabPanel value="lyrics">
            <LyricsPanel
              item={item}
              seek={seek}
              reduceMotion={reduceMotion}
              language={language}
            />
          </TabPanel>
        </Tabs>
      </div>
    </section>
  );
}
