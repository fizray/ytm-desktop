import { useEffect, useRef, useState } from "react";
import { toRomaji } from "wanakana";
import { api } from "./api";
import { t } from "./i18n";
import { RomanizationPanel } from "./RomanizationPanel";
import { resolveImageSrc } from "./components/Cover";
import { usePlaybackPosition } from "./state/playbackClock";
import {
  Button,
  Checkbox,
  PasswordInput,
  Select,
  Slider,
  Spinner,
  Switch,
  TextInput,
} from "./ui";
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
};

const providerNames: Record<string, string> = {
  lrclib: "LRCLIB",
  "youtube-music": "YouTube Music",
};
const defaultPrefs: Prefs = {
  providers: ["lrclib", "youtube-music"],
  disabled: {},
  preferWords: true,
  offsetSeconds: 0,
  blurInactive: true,
};

export function LyricsPanel({
  item,
  position: positionOverride,
  seek,
  reduceMotion = false,
  language = "id",
  variant = "panel",
}: {
  item?: Item;
  position?: number;
  seek: (seconds: number) => void;
  reduceMotion?: boolean;
  language?: string;
  variant?: "panel" | "zen";
}) {
  const clockPosition = usePlaybackPosition();
  const position = positionOverride !== undefined ? positionOverride : clockPosition;

  const [result, setResult] = useState<LookupResult | null>(null);
  const [error, setError] = useState("");
  const [provider, setProvider] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<Prefs>(defaultPrefs);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [translated, setTranslated] = useState<Line[] | null>(null);
  const [translating, setTranslating] = useState(false);
  const [translationSettings, setTranslationSettings] = useState(false);
  const [baseUrl, setBaseUrl] = useState("https://libretranslate.com");
  const [target, setTarget] = useState("id");
  const [apiKey, setApiKey] = useState("");
  const [translationConfigured, setTranslationConfigured] = useState(false);
  const [roman, setRoman] = useState(false);
  const [selected, setSelected] = useState("");
  const [quoteImage, setQuoteImage] = useState("");
  const [busy, setBusy] = useState(false);
  const [showTranslation, setShowTranslation] = useState(true);
  const lineNodes = useRef<Array<HTMLButtonElement | null>>([]);
  const translationRequest = useRef<AbortController | null>(null);
  const importRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    translationRequest.current?.abort();
    importRequest.current?.abort();
    setTranslating(false);
    setTranslated(null);
    setBusy(false);
    setSelected("");
    setQuoteImage("");
    return () => {
      translationRequest.current?.abort();
      importRequest.current?.abort();
    };
  }, [item?.id, provider, language]);

  useEffect(() => {
    const c = new AbortController();
    api<Prefs>("lyrics/preferences", undefined, undefined, c.signal)
      .then((v) => setPrefs({ ...defaultPrefs, ...v, disabled: v.disabled || {} }))
      .catch(() => {});
    return () => c.abort();
  }, []);

  useEffect(() => {
    if (!item) {
      setResult(null);
      return;
    }
    const c = new AbortController();
    setResult(null);
    setError("");
    setTranslated(null);
    const q = new URLSearchParams({
      id: item.id,
      title: item.title,
      artist: item.artist,
      album: item.album || "",
      duration: String(item.duration || 0),
    });
    if (provider) q.set("provider", provider);
    api<LookupResult>(`lyrics?${q}`, undefined, undefined, c.signal)
      .then(setResult)
      .catch((e) => {
        if (!c.signal.aborted) {
          setError(e instanceof Error ? e.message : "Lirik tidak tersedia");
        }
      });
    return () => c.abort();
  }, [item?.id, provider, language]);

  useEffect(() => {
    if (!item) return;
    const c = new AbortController();
    api<{
      translation: { configured: boolean; baseUrl: string; target: string };
    }>("lyrics/preferences", undefined, undefined, c.signal)
      .then((v) => {
        setTranslationConfigured(v.translation?.configured || false);
        if (v.translation?.baseUrl) setBaseUrl(v.translation.baseUrl);
        if (v.translation?.target) setTarget(v.translation.target);
      })
      .catch(() => {});
    return () => c.abort();
  }, [item?.id]);

  // Single-source offsetSeconds applied ONCE across synced line focus, word highlight, seek, imported lyrics, and romanization.
  const lines = result?.document.lines || [];
  const active = lines.reduce(
    (found, line, index) =>
      line.start / 1e9 + prefs.offsetSeconds <= position ? index : found,
    -1,
  );

  useEffect(() => {
    if (
      active < 0 ||
      reduceMotion ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    lineNodes.current[active]?.scrollIntoView({
      block: "nearest",
      behavior: "smooth",
    });
  }, [active, reduceMotion]);

  async function savePrefs(next: Prefs) {
    setPrefs(next);
    try {
      await api("lyrics/preferences", next, "PUT");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Preferensi lirik gagal disimpan");
    }
  }

  async function translate() {
    if (!item || !result) return;
    translationRequest.current?.abort();
    const controller = new AbortController();
    translationRequest.current = controller;
    setTranslating(true);
    setError("");
    try {
      const v = await api<{ translationLines: Line[] }>(
        "lyrics/translate",
        {
          id: item.id,
          title: item.title,
          artist: item.artist,
          album: item.album || "",
          duration: item.duration || 0,
          provider: provider || "",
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
      );
      if (!controller.signal.aborted) {
        setTranslated(v.translationLines);
        setShowTranslation(true);
      }
    } catch (e) {
      if (!controller.signal.aborted) {
        setError(e instanceof Error ? e.message : "Terjemahan gagal");
      }
    } finally {
      if (translationRequest.current === controller) {
        translationRequest.current = null;
        setTranslating(false);
      }
    }
  }

  async function importLyrics(file?: File) {
    if (!file) return;
    if (file.size > 16 * 1024 * 1024) {
      setError("File lirik melebihi batas 16 MB");
      return;
    }
    importRequest.current?.abort();
    translationRequest.current?.abort();
    setTranslating(false);
    const controller = new AbortController();
    importRequest.current = controller;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        `/api/lyrics/import?filename=${encodeURIComponent(file.name)}`,
        {
          method: "POST",
          headers: { "X-YTM-Client": "desktop" },
          body: file,
          signal: controller.signal,
        },
      );
      const value = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) throw new Error(value.error || "Impor lirik gagal");
      setResult({
        document: value as LyricsDocument,
        statuses: [{ provider: "embedded", state: "ok" }],
      });
      setTranslated(null);
      setSelected("");
      setQuoteImage("");
    } catch (e) {
      if (!controller.signal.aborted) {
        setError(e instanceof Error ? e.message : "Impor lirik gagal");
      }
    } finally {
      if (importRequest.current === controller) {
        importRequest.current = null;
        setBusy(false);
      }
    }
  }

  async function configureTranslation() {
    try {
      await api(
        "lyrics/translation",
        { baseUrl, target, ...(apiKey ? { apiKey } : {}) },
        "PUT",
      );
      setApiKey("");
      setTranslationConfigured(true);
      setTranslationSettings(false);
    } catch (e) {
      setApiKey("");
      setError(
        e instanceof Error ? e.message : "Konfigurasi terjemahan gagal",
      );
    }
  }

  async function shareQuote(raw = selected) {
    const quote = raw.trim();
    if (!quote) return;
    setSelected(quote);
    try {
      void navigator.clipboard
        ?.writeText(`${quote}\n${item?.title || ""} · ${item?.artist || ""}`)
        .catch(() => {});
    } catch {
      /* clipboard optional */
    }
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 1200;
      canvas.height = 630;
      const c = canvas.getContext("2d");
      if (!c) return;
      c.fillStyle = "#121316";
      c.fillRect(0, 0, 1200, 630);
      c.strokeStyle = "#2e323d";
      c.lineWidth = 2;
      c.strokeRect(28, 28, 1144, 574);
      const imageUrl = resolveImageSrc(item?.thumbnail);
      if (imageUrl) {
        try {
          const im = new Image();
          im.crossOrigin = "anonymous";
          im.src = imageUrl;
          await im.decode();
          c.drawImage(im, 64, 88, 240, 240);
        } catch {
          /* continue without image */
        }
      }
      c.fillStyle = "#e07a5f";
      c.font = "700 18px sans-serif";
      c.fillText("YTMD", 350, 108);
      c.fillStyle = "#f4f5f7";
      c.font = "700 28px sans-serif";
      c.fillText(item?.title || "Lyrics", 350, 148);
      c.font = "600 34px sans-serif";
      const words = quote.split(/\s+/);
      let row = "";
      let y = 232;
      for (const word of words) {
        const test = row ? `${row} ${word}` : word;
        if (c.measureText(test).width > 760) {
          c.fillText(row, 350, y);
          row = word;
          y += 50;
        } else {
          row = test;
        }
      }
      if (row) c.fillText(row, 350, y);
      c.font = "500 20px sans-serif";
      c.fillStyle = "#9ca3b0";
      c.fillText(item?.artist || "", 350, 556);
      setQuoteImage(canvas.toDataURL("image/png"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Kartu kutipan gagal dibuat");
    }
  }

  const toggleProvider = (id: string, enabled: boolean) =>
    savePrefs({ ...prefs, disabled: { ...prefs.disabled, [id]: !enabled } });

  return (
    <div
      className={`lyrics-panel ${variant === "zen" ? "lyrics-panel--zen" : ""}`}
      data-blur-inactive={prefs.blurInactive}
      data-reduce-motion={reduceMotion}
    >
      <div className="lyrics-toolbar">
        <strong className="lyrics-heading">{t(language, "lyrics")}</strong>
        <div className="ui-row-wrap">
          <Select
            aria-label={t(language, "chooseProvider")}
            placeholder={t(language, "automatic")}
            data={prefs.providers.map((id) => ({
              value: id,
              label: `${providerNames[id] || id} · ${result?.statuses.find((s) => s.provider === id)?.state || t(language, "selectLanguage").toLowerCase()}`,
            }))}
            value={provider}
            onChange={setProvider}
            clearable
            style={{ width: 196 }}
          />
          <Button
            size="xs"
            variant="subtle"
            onClick={() => setPrefsOpen(!prefsOpen)}
          >
            {t(language, "providerLyrics")}
          </Button>
        </div>
      </div>

      <Switch
        label={t(language, "blurInactiveLyrics")}
        checked={prefs.blurInactive}
        onChange={(checked) => void savePrefs({ ...prefs, blurInactive: checked })}
        size="sm"
      />

      {prefsOpen && (
        <div className="lyrics-provider-settings ui-subpanel ui-stack-sm">
          <strong className="ui-subheading">{t(language, "orderAvailability")}</strong>
          {prefs.providers.map((id, i) => (
            <div key={id} className="ui-row-between">
              <span className="ui-text-sm">{providerNames[id] || id}</span>
              <div className="ui-row-xs">
                <Button
                  size="xs"
                  disabled={!i}
                  onClick={() => {
                    const providers = [...prefs.providers];
                    [providers[i - 1], providers[i]] = [providers[i], providers[i - 1]];
                    void savePrefs({ ...prefs, providers });
                  }}
                >
                  {t(language, "increase")}
                </Button>
                <Button
                  size="xs"
                  disabled={i === prefs.providers.length - 1}
                  onClick={() => {
                    const providers = [...prefs.providers];
                    [providers[i + 1], providers[i]] = [providers[i], providers[i + 1]];
                    void savePrefs({ ...prefs, providers });
                  }}
                >
                  {t(language, "decrease")}
                </Button>
                <Switch
                  size="sm"
                  aria-label={`${providerNames[id] || id} enabled`}
                  checked={!prefs.disabled[id]}
                  onChange={(checked) => void toggleProvider(id, checked)}
                />
              </div>
            </div>
          ))}
          <Checkbox
            label={t(language, "preferWordTiming")}
            checked={prefs.preferWords}
            onChange={(checked) => void savePrefs({ ...prefs, preferWords: checked })}
          />
          <p className="ui-muted-note">{t(language, "providerOrderHint")}</p>
        </div>
      )}

      {!item ? (
        <p className="ui-muted-note">{t(language, "chooseSong")}</p>
      ) : !result ? (
        error ? (
          <p className="ui-error-text" role="status">
            {error}
          </p>
        ) : (
          <div className="ui-loading-inline">
            <Spinner size={16} />
            <span>{t(language, "loading")}</span>
          </div>
        )
      ) : (
        <div className="ui-stack-sm">
          <div className="ui-row-wrap">
            <span className="ui-badge ui-badge--neutral">{result.document.provider}</span>
            <Button
              size="xs"
              variant={roman ? "light" : "default"}
              onClick={() => setRoman(!roman)}
            >
              {t(language, "romanize")}
            </Button>
            <Button
              size="xs"
              variant="light"
              loading={translating}
              disabled={!translationConfigured || busy}
              onClick={() => void translate()}
            >
              {t(language, "translation")}
            </Button>
            <Button
              size="xs"
              variant="subtle"
              onClick={() => setTranslationSettings(!translationSettings)}
            >
              {t(language, "translationSettings")}
            </Button>
            <label className="ui-file-pill">
              <span>{t(language, "importLyrics")}</span>
              <input
                type="file"
                aria-label={t(language, "importLyrics")}
                accept=".mp3,.lrc,.txt"
                disabled={busy}
                onChange={(e) => {
                  void importLyrics(e.currentTarget.files?.[0]);
                  e.currentTarget.value = "";
                }}
              />
            </label>
          </div>

          {translationSettings && (
            <div className="lyrics-translation-settings ui-subpanel ui-stack-sm">
              <TextInput
                label="LibreTranslate base URL"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.currentTarget.value)}
              />
              <Switch
                label={t(language, "translationFollowUI")}
                checked={target === "ui"}
                onChange={(checked) => setTarget(checked ? "ui" : language)}
                size="sm"
              />
              <TextInput
                label={t(language, "targetLanguage")}
                value={target === "ui" ? language : target}
                disabled={target === "ui"}
                onChange={(e) => setTarget(e.currentTarget.value)}
              />
              <PasswordInput
                label="API key (disimpan terenkripsi backend)"
                value={apiKey}
                onChange={(e) => setApiKey(e.currentTarget.value)}
                autoComplete="new-password"
              />
              <div className="ui-row-wrap">
                <Button
                  size="xs"
                  variant="primary"
                  onClick={() => void configureTranslation()}
                  disabled={!baseUrl || !target}
                >
                  Simpan endpoint
                </Button>
                <span className="ui-muted-note">
                  POST /translate · source auto · key disimpan terenkripsi backend.
                </span>
              </div>
            </div>
          )}

          {lines.length ? (
            <div
              className="lyrics-lines"
              onMouseUp={() => setSelected(window.getSelection()?.toString() || "")}
            >
              {lines.map((line, i) => {
                const text = roman ? toRomaji(line.text) : line.text;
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
                      {prefs.preferWords && line.words?.length
                        ? line.words.map((w, j) => (
                            <span
                              key={j}
                              className={
                                position >= w.start / 1e9 + prefs.offsetSeconds
                                  ? "word-active"
                                  : ""
                              }
                            >
                              {roman ? toRomaji(w.text) : w.text}{" "}
                            </span>
                          ))
                        : text}
                    </button>
                    <Button
                      size="xs"
                      variant="subtle"
                      className="lyric-quote-btn"
                      onClick={() => void shareQuote(text)}
                    >
                      {t(language, "quote")}
                    </Button>
                    {showTranslation && translated?.[i]?.text && (
                      <p className="lyric-translation">{translated[i].text}</p>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="ui-stack-xs">
              <p className="lyrics-plain">
                {result.document.plain || t(language, "lyricsPlain")}
              </p>
              {showTranslation &&
                translated?.map((line, i) => (
                  <p className="lyric-translation" key={i}>
                    {line.text}
                  </p>
                ))}
            </div>
          )}

          {translated && (
            <div className="ui-row-wrap">
              <Switch
                label={t(language, "showTranslation")}
                checked={showTranslation}
                onChange={setShowTranslation}
                size="sm"
              />
              <span className="ui-muted-note">{t(language, "translateSource")}</span>
            </div>
          )}

          <RomanizationPanel
            source={result.document}
            language={language}
            seek={seek}
            offset={prefs.offsetSeconds}
          />

          <div className="ui-stack-xs">
            <span className="ui-muted-note">
              {t(language, "offset")} · {prefs.offsetSeconds}s
            </span>
            <Slider
              min={-30}
              max={30}
              step={1}
              value={prefs.offsetSeconds}
              onChange={(v) => setPrefs({ ...prefs, offsetSeconds: v })}
              onChangeEnd={(v) => void savePrefs({ ...prefs, offsetSeconds: v })}
              aria-label={t(language, "offset")}
            />
          </div>

          <div className="ui-row-wrap">
            <Button
              size="xs"
              disabled={!selected.trim()}
              onClick={() => void shareQuote()}
            >
              {t(language, "copyQuote")}
            </Button>
            {quoteImage && (
              <a
                className="ui-btn ui-btn--accent ui-btn--xs"
                href={quoteImage}
                download="lyrics-quote.png"
              >
                {t(language, "downloadCard")}
              </a>
            )}
            <span className="ui-muted-note">{t(language, "kanaNote")}</span>
          </div>

          {result.statuses
            .filter((s) => s.state !== "ok" && s.state !== "cached")
            .map((s) => (
              <p key={s.provider} className="ui-muted-note">
                {providerNames[s.provider] || s.provider}: {s.error || s.state}
              </p>
            ))}
        </div>
      )}
    </div>
  );
}
