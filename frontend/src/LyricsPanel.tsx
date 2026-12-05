import { useEffect, useRef, useState } from "react";
import { toRomaji } from "wanakana";
import { api } from "./api";
import { t } from "./i18n";
import { usePlaybackPosition } from "./state/playbackClock";
import { Spinner } from "./ui";
import type { Item } from "./types";

type Word = { text: string; start: number };
type Line = { text: string; start: number; words?: Word[] };
type LyricsDocument = {
  provider: string;
  lines: Line[];
  plain: string;
  translation?: string;
};
type ProviderStatus = { provider: string; state: string; error?: string };
type LookupResult = { document: LyricsDocument; statuses: ProviderStatus[] };
type Prefs = {
  providers: string[];
  disabled: Record<string, boolean>;
  preferWords: boolean;
  offsetSeconds: number;
  blurInactive: boolean;
  romanizeEnabled: boolean;
  translationEnabled: boolean;
  translation?: { configured: boolean; baseUrl: string; target: string };
  romanization?: { configured: boolean; baseUrl: string; language: string };
};

const defaultPrefs: Prefs = {
  providers: ["lrclib", "youtube-music"],
  disabled: {},
  preferWords: true,
  offsetSeconds: 0,
  blurInactive: true,
  romanizeEnabled: false,
  translationEnabled: false,
};

export function LyricsPanel({
  item,
  position: positionOverride,
  seek,
  reduceMotion = false,
  language = "id",
}: {
  item?: Item;
  position?: number;
  seek: (seconds: number) => void;
  reduceMotion?: boolean;
  language?: string;
}) {
  const clockPosition = usePlaybackPosition();
  const position =
    positionOverride !== undefined ? positionOverride : clockPosition;

  const [result, setResult] = useState<LookupResult | null>(null);
  const [error, setError] = useState("");
  const [prefs, setPrefs] = useState<Prefs>(defaultPrefs);
  const [prefsVersion, setPrefsVersion] = useState(0);
  const [translated, setTranslated] = useState<Line[] | null>(null);
  const [romanizedLines, setRomanizedLines] = useState<string[] | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const lineNodes = useRef<Array<HTMLButtonElement | null>>([]);
  const translationRequest = useRef<AbortController | null>(null);
  const romanizationRequest = useRef<AbortController | null>(null);

  const providerKey = `${prefs.providers.join(",")}|${Object.entries(
    prefs.disabled,
  )
    .filter(([, v]) => v)
    .map(([k]) => k)
    .sort()
    .join(",")}`;

  // Load persisted lyrics preferences and listen for updates from SettingsModal
  useEffect(() => {
    let activeController: AbortController | null = null;
    const loadPrefs = () => {
      activeController?.abort();
      const controller = new AbortController();
      activeController = controller;
      api<Partial<Prefs>>("lyrics/preferences", undefined, undefined, controller.signal)
        .then((value) => {
          if (controller.signal.aborted) return;
          setPrefs({
            ...defaultPrefs,
            ...value,
            disabled: value.disabled || {},
            blurInactive:
              typeof value.blurInactive === "boolean"
                ? value.blurInactive
                : defaultPrefs.blurInactive,
            romanizeEnabled: Boolean(value.romanizeEnabled),
            translationEnabled: Boolean(value.translationEnabled),
          });
          setPrefsVersion((v) => v + 1);
        })
        .catch(() => {});
    };
    loadPrefs();
    const onUpdated = () => loadPrefs();
    window.addEventListener("ytmd:lyrics-prefs-updated", onUpdated);
    return () => {
      activeController?.abort();
      window.removeEventListener("ytmd:lyrics-prefs-updated", onUpdated);
    };
  }, []);

  // Fetch lyrics when track, language, or provider preferences change
  useEffect(() => {
    translationRequest.current?.abort();
    romanizationRequest.current?.abort();
    setTranslated(null);
    setRomanizedLines(null);
    lineNodes.current = [];
    if (!item) {
      setResult(null);
      setError("");
      return;
    }
    const controller = new AbortController();
    setResult(null);
    setError("");
    const q = new URLSearchParams({
      id: item.id,
      title: item.title,
      artist: item.artist,
      album: item.album || "",
      duration: String(item.duration || 0),
    });
    api<LookupResult>(`lyrics?${q}`, undefined, undefined, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setResult(value);
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setError(e instanceof Error ? e.message : "Lirik tidak tersedia");
        }
      });
    return () => controller.abort();
  }, [item?.id, language, providerKey]);

  // Auto-translate when enabled & configured in Settings
  useEffect(() => {
    translationRequest.current?.abort();
    setTranslated(null);
    if (
      !item ||
      !result ||
      !prefs.translationEnabled ||
      !prefs.translation?.configured
    ) {
      return;
    }
    const controller = new AbortController();
    translationRequest.current = controller;
    api<{ translationLines: Line[] }>(
      "lyrics/translate",
      {
        id: item.id,
        title: item.title,
        artist: item.artist,
        album: item.album || "",
        duration: item.duration || 0,
        provider: result.document.provider || "",
        source: {
          plain: result.document.plain || "",
          lines: (result.document.lines || []).map(({ start, text }) => ({
            start,
            text,
          })),
        },
      },
      undefined,
      controller.signal,
    )
      .then((value) => {
        if (!controller.signal.aborted) {
          setTranslated(value.translationLines || null);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [
    item?.id,
    result,
    prefs.translationEnabled,
    prefs.translation?.configured,
    prefs.translation?.baseUrl,
    prefs.translation?.target,
    language,
    prefsVersion,
  ]);

  // Auto-romanize via external service when enabled & configured in Settings
  useEffect(() => {
    romanizationRequest.current?.abort();
    setRomanizedLines(null);
    if (
      !result ||
      !prefs.romanizeEnabled ||
      !prefs.romanization?.configured
    ) {
      return;
    }
    const sourceLines = result.document.lines.length
      ? result.document.lines.map((line) => line.text)
      : result.document.plain
        ? result.document.plain.split("\n")
        : [];
    if (!sourceLines.length || sourceLines.length > 100) return;

    const controller = new AbortController();
    romanizationRequest.current = controller;
    const sourceLang = prefs.romanization.language || "auto";
    void (async () => {
      const converted: string[] = [];
      for (const text of sourceLines) {
        if (controller.signal.aborted) return;
        if (!text.trim()) {
          converted.push("");
          continue;
        }
        try {
          const value = await api<{
            status: string;
            romanized?: string;
          }>(
            "lyrics/romanize",
            { text, language: sourceLang },
            undefined,
            controller.signal,
          );
          if (controller.signal.aborted) return;
          if (value.status === "ok" && typeof value.romanized === "string") {
            converted.push(value.romanized);
          } else {
            converted.push(toRomaji(text));
          }
        } catch {
          if (controller.signal.aborted) return;
          converted.push(toRomaji(text));
        }
      }
      if (!controller.signal.aborted) {
        setRomanizedLines(converted);
      }
    })();
    return () => controller.abort();
  }, [
    result,
    prefs.romanizeEnabled,
    prefs.romanization?.configured,
    prefs.romanization?.baseUrl,
    prefs.romanization?.language,
    prefsVersion,
  ]);

  // Single-source offsetSeconds applied ONCE across synced line focus, word highlight, and seek.
  const lines = result?.document.lines || [];
  const active = lines.reduce(
    (found, line, index) =>
      line.start / 1e9 + prefs.offsetSeconds <= position ? index : found,
    -1,
  );

  // Keep the active lyric line vertically centered in the lyrics viewport
  useEffect(() => {
    if (active < 0) return;
    const node = lineNodes.current[active];
    const viewport = viewportRef.current;
    if (!node || !viewport) return;
    const prefersReduced =
      reduceMotion ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const behavior: ScrollBehavior = prefersReduced ? "auto" : "smooth";

    if (typeof viewport.scrollTo === "function") {
      const vpRect = viewport.getBoundingClientRect();
      const nodeRect = node.getBoundingClientRect();
      const targetTop =
        viewport.scrollTop +
        (nodeRect.top - vpRect.top) -
        (vpRect.height - nodeRect.height) / 2;
      viewport.scrollTo({
        top: Math.max(0, targetTop),
        behavior,
      });
    } else if (typeof node.scrollIntoView === "function") {
      node.scrollIntoView({
        block: "center",
        behavior,
      });
    }
  }, [active, reduceMotion, result]);

  const useLocalRomaji = prefs.romanizeEnabled && !prefs.romanization?.configured;

  return (
    <div
      className="lyrics-panel"
      data-blur-inactive={prefs.blurInactive}
      data-reduce-motion={reduceMotion}
    >
      <div className="lyrics-viewport" ref={viewportRef}>
        {!item ? (
          <div className="lyrics-state-center">
            <p className="ui-muted-note">{t(language, "chooseSong")}</p>
          </div>
        ) : !result ? (
          error ? (
            <div className="lyrics-state-center">
              <p className="ui-error-text" role="status">
                {error}
              </p>
            </div>
          ) : (
            <div className="lyrics-state-center">
              <div className="ui-loading-inline">
                <Spinner size={16} />
                <span>{t(language, "loading")}</span>
              </div>
            </div>
          )
        ) : lines.length ? (
          <div className="lyrics-lines">
            <div className="lyrics-spacer" aria-hidden="true" />
            {lines.map((line, i) => {
              const displayText = romanizedLines?.[i]
                ? romanizedLines[i]
                : useLocalRomaji
                  ? toRomaji(line.text)
                  : line.text;
              const useWords =
                prefs.preferWords &&
                line.words?.length &&
                !romanizedLines?.[i];
              return (
                <div
                  className={`lyric-block ${active === i ? "active" : ""}`}
                  key={`${line.start}-${i}`}
                >
                  <button
                    type="button"
                    ref={(node) => {
                      lineNodes.current[i] = node;
                    }}
                    className={`lyric-line ${active === i ? "active" : ""}`}
                    onClick={() =>
                      seek(Math.max(0, line.start / 1e9 + prefs.offsetSeconds))
                    }
                  >
                    {useWords
                      ? line.words!.map((w, j) => (
                          <span
                            key={j}
                            className={
                              position >= w.start / 1e9 + prefs.offsetSeconds
                                ? "word-active"
                                : ""
                            }
                          >
                            {useLocalRomaji ? toRomaji(w.text) : w.text}{" "}
                          </span>
                        ))
                      : displayText}
                  </button>
                  {translated?.[i]?.text && (
                    <p className="lyric-translation">{translated[i].text}</p>
                  )}
                </div>
              );
            })}
            <div className="lyrics-spacer" aria-hidden="true" />
          </div>
        ) : (
          <div className="lyrics-plain-wrap">
            <p className="lyrics-plain">
              {romanizedLines
                ? romanizedLines.join("\n")
                : useLocalRomaji && result.document.plain
                  ? toRomaji(result.document.plain)
                  : result.document.plain || t(language, "lyricsPlain")}
            </p>
            {translated?.map((line, i) => (
              <p className="lyric-translation" key={i}>
                {line.text}
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
