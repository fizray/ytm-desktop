import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { Button, PasswordInput, Switch, TextInput } from "./ui";

type Source = { lines: { start: number; text: string }[]; plain: string };

export function RomanizationPanel({
  source,
  language,
  seek,
  offset,
}: {
  source: Source;
  language: string;
  seek: (position: number) => void;
  offset: number;
}) {
  const en = language === "en";
  const [configured, setConfigured] = useState(false);
  const [settings, setSettings] = useState(false);
  const [baseUrl, setBaseUrl] = useState("");
  const [sourceLanguage, setSourceLanguage] = useState("auto");
  const [key, setKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [output, setOutput] = useState<string[] | null>(null);
  const [visible, setVisible] = useState(true);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api<{
      romanization?: { configured: boolean; baseUrl: string; language: string };
    }>("lyrics/preferences", undefined, undefined, controller.signal)
      .then((value) => {
        if (controller.signal.aborted) return;
        setConfigured(value.romanization?.configured || false);
        setBaseUrl(value.romanization?.baseUrl || "");
        setSourceLanguage(value.romanization?.language || "auto");
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    request.current?.abort();
    request.current = null;
    setBusy(false);
    setOutput(null);
    setError("");
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [source]);

  async function configure(clear = false) {
    setSaving(true);
    setError("");
    try {
      if (clear) {
        await api("lyrics/romanization", undefined, "DELETE");
      } else {
        await api(
          "lyrics/romanization",
          {
            baseUrl,
            language: sourceLanguage,
            ...(key || !configured ? { apiKey: key } : {}),
          },
          "PUT",
        );
      }
      request.current?.abort();
      request.current = null;
      setBusy(false);
      setOutput(null);
      setConfigured(!clear);
      setSettings(false);
      if (clear) setBaseUrl("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Romanization configuration failed");
    } finally {
      setKey("");
      setSaving(false);
    }
  }

  async function convert() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const timeout = setTimeout(() => controller.abort(), 30000);
    setBusy(true);
    setError("");
    try {
      const texts = source.lines.length
        ? source.lines.map((line) => line.text)
        : source.plain.split("\n");
      if (texts.length > 100) {
        throw new Error(
          en ? "Maximum 100 lyric lines." : "Maksimal 100 baris lirik.",
        );
      }
      const converted: string[] = [];
      for (const text of texts) {
        if (!text.trim()) {
          converted.push("");
          continue;
        }
        const value = await api<{
          status: string;
          romanized?: string;
          error?: string;
        }>("lyrics/romanize", { text, language: sourceLanguage }, undefined, controller.signal);
        if (controller.signal.aborted) return;
        if (value.status !== "ok" || typeof value.romanized !== "string") {
          throw new Error(value.error || "Romanization unavailable");
        }
        converted.push(value.romanized);
      }
      if (!controller.signal.aborted) {
        setOutput(converted);
        setVisible(true);
      }
    } catch (e) {
      if (!controller.signal.aborted) {
        setError(e instanceof Error ? e.message : "Romanization failed");
      }
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
        if (controller.signal.aborted) {
          setError(
            en
              ? "Romanization cancelled or timed out."
              : "Romanisasi dibatalkan atau melewati batas waktu.",
          );
        }
      }
    }
  }

  return (
    <div className="ui-stack-sm">
      <div className="ui-row-wrap">
        <Button
          size="xs"
          disabled={!configured || saving}
          loading={busy}
          onClick={() => void convert()}
        >
          {en ? "Romanize via service" : "Romanisasi via layanan"}
        </Button>
        <Button size="xs" variant="subtle" onClick={() => setSettings(!settings)}>
          {en ? "Romanization settings" : "Pengaturan romanisasi"}
        </Button>
      </div>
      {settings && (
        <div className="ui-subpanel ui-stack-sm">
          <TextInput
            label="Romanization base URL"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.currentTarget.value)}
          />
          <TextInput
            label={en ? "Source language code" : "Kode bahasa sumber"}
            value={sourceLanguage}
            onChange={(e) => setSourceLanguage(e.currentTarget.value)}
          />
          <PasswordInput
            label={en ? "Romanization API key" : "API key romanisasi"}
            value={key}
            onChange={(e) => setKey(e.currentTarget.value)}
            autoComplete="new-password"
          />
          <div className="ui-row-wrap">
            <Button
              size="xs"
              variant="primary"
              loading={saving}
              disabled={!baseUrl || !sourceLanguage}
              onClick={() => void configure()}
            >
              {en ? "Save romanization" : "Simpan romanisasi"}
            </Button>
            <Button
              size="xs"
              disabled={!configured || saving}
              variant="subtle"
              onClick={() => void configure(true)}
            >
              {en ? "Disconnect romanization" : "Putuskan romanisasi"}
            </Button>
          </div>
          <p className="ui-muted-note">
            {en
              ? "Lyrics are sent to your configured service. Line timing is preserved; word alignment is not inferred."
              : "Lirik dikirim ke layanan pilihanmu. Timing baris dipertahankan; timing kata tidak dibuat ulang."}
          </p>
        </div>
      )}
      {error && (
        <p role="status" className="ui-error-text">
          {error}
        </p>
      )}
      {output && (
        <div className="ui-stack-xs">
          <Switch
            label={en ? "Show romanization" : "Tampilkan romanisasi"}
            checked={visible}
            onChange={setVisible}
            size="sm"
          />
          {visible &&
            output.map((text, index) =>
              source.lines.length ? (
                <button
                  type="button"
                  key={index}
                  className="lyric-roman-line"
                  onClick={() =>
                    seek(Math.max(0, source.lines[index].start / 1e9 + offset))
                  }
                >
                  {text}
                </button>
              ) : (
                <p key={index} className="ui-muted-note">
                  {text}
                </p>
              ),
            )}
        </div>
      )}
    </div>
  );
}
