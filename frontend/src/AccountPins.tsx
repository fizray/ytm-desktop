import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { api } from "./api";
import { Button, Spinner } from "./ui";
import type { Item, ListenAgainPinsPage } from "./types";

type Props = {
  enabled: boolean;
  accountIdentity: string;
  play: (item: Item, context: Item[]) => void;
};
type State = { known: boolean; items: Item[]; continuation?: string };

export function AccountPins({ enabled, accountIdentity, play }: Props) {
  const [pins, setPins] = useState<State | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const generation = useRef(0);
  const controller = useRef<AbortController | null>(null);

  const fetchPage = useCallback(
    async (continuation?: string, append = false) => {
      if (!enabled) return;
      controller.current?.abort();
      const request = ++generation.current;
      const abort = new AbortController();
      controller.current = abort;
      setLoading(true);
      setError("");
      const path = continuation
        ? `listen-again/pins?continuation=${encodeURIComponent(continuation)}`
        : "listen-again/pins";
      try {
        const result = await api<ListenAgainPinsPage>(
          path,
          undefined,
          undefined,
          abort.signal,
        );
        if (request !== generation.current || abort.signal.aborted) return;
        setPins((previous) => {
          const prior = append ? previous?.items || [] : [];
          const seen = new Set(prior.map((item) => item.id));
          const items = [
            ...prior,
            ...result.items.filter(
              (item) => !seen.has(item.id) && seen.add(item.id),
            ),
          ];
          return {
            known: (append && previous?.known) || result.known,
            items,
            continuation: result.continuation,
          };
        });
      } catch (e) {
        if (request === generation.current && !abort.signal.aborted) {
          setError(
            e instanceof Error
              ? e.message
              : "Pin Listen again tidak dapat dimuat.",
          );
        }
      } finally {
        if (request === generation.current) setLoading(false);
      }
    },
    [enabled],
  );

  useEffect(() => {
    controller.current?.abort();
    generation.current++;
    setPins(null);
    setError("");
    setLoading(false);
    if (enabled) void fetchPage();
    return () => {
      generation.current++;
      controller.current?.abort();
    };
  }, [enabled, accountIdentity, fetchPage]);

  return (
    <section className="listen-again-sidebar" aria-label="Listen again pins">
      <div className="listen-again-heading">
        <span className="listen-again-title">Listen again</span>
        <button
          className="pin-refresh"
          type="button"
          aria-label="Muat ulang Listen again"
          disabled={!enabled || loading}
          onClick={() => void fetchPage()}
        >
          <RefreshCw size={13} />
        </button>
      </div>
      {!enabled ? (
        <p className="pin-meta">Hubungkan akun Google untuk melihat pin.</p>
      ) : loading && !pins ? (
        <div className="pin-loading">
          <Spinner size={14} />
        </div>
      ) : error ? (
        <p className="pin-error" role="status">
          {error}
        </p>
      ) : pins?.known === false ? (
        <p className="pin-meta">Metadata pin belum tersedia.</p>
      ) : pins?.known && pins.items.length === 0 ? (
        <p className="pin-meta">Belum ada lagu yang disematkan.</p>
      ) : (
        <div className="listen-again-grid">
          {pins?.items.map((item) => (
            <button
              className="listen-again-pin"
              type="button"
              key={item.id}
              aria-label={`Putar pin: ${item.title}`}
              onClick={() => play(item, pins.items)}
            >
              <strong>{item.title}</strong>
              <small>{item.artist}</small>
            </button>
          ))}
        </div>
      )}
      {pins?.continuation && (
        <Button
          className="pin-load-more"
          variant="subtle"
          size="xs"
          disabled={loading}
          loading={loading}
          onClick={() => void fetchPage(pins.continuation, true)}
        >
          Muat lainnya
        </Button>
      )}
    </section>
  );
}
