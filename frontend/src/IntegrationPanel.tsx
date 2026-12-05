import { useEffect, useState } from "react";
import { api } from "./api";
import { t } from "./i18n";
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  PasswordInput,
  Select,
  Slider,
  Switch,
  TextInput,
} from "./ui";
import type { Features, Status } from "./types";

type Snapshot = Pick<Status, "lastfm"> & NonNullable<Status["integrations"]>;
type Props = {
  features: Features;
  update: (patch: Partial<Features>) => void;
  language: string;
};

export function IntegrationPanel({ features, update, language }: Props) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [token, setToken] = useState("");
  const [clientId, setClientId] = useState(features.discordClientId);
  const [enabled, setEnabled] = useState(features.discordEnabled);
  const [activity, setActivity] = useState(features.discordActivity);
  const [buttons, setButtons] = useState(features.discordShowButtons);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = () =>
    api<Snapshot>("integrations")
      .then(setSnapshot)
      .catch((e) =>
        setError(
          e instanceof Error ? e.message : "Status integrasi tidak tersedia",
        ),
      );

  useEffect(() => {
    void refresh();
  }, []);

  async function run(task: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await task();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Perubahan integrasi gagal");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function setListenBrainz(nextEnabled: boolean) {
    await api("integrations/listenbrainz", { enabled: nextEnabled }, "PUT");
    update({ listenBrainzEnabled: nextEnabled });
  }

  const tr = (key: Parameters<typeof t>[1]) => t(language, key);

  return (
    <div className="integration-panel ui-stack-lg">
      <section className="ui-subpanel ui-stack-sm">
        <div className="ui-row-between">
          <div>
            <strong className="ui-subheading">ListenBrainz</strong>
            <p className="ui-muted-note">{tr("listenBrainzDescription")}</p>
          </div>
          <Badge tone={snapshot?.listenbrainz.configured ? "success" : "neutral"}>
            {snapshot?.listenbrainz.configured
              ? tr("tokenSaved")
              : tr("notConfigured")}
          </Badge>
        </div>

        <PasswordInput
          label={tr("listenBrainzToken")}
          value={token}
          onChange={(e) => setToken(e.currentTarget.value)}
          autoComplete="new-password"
          description={tr("tokenStorageNote")}
        />

        <div className="ui-row-wrap">
          <Button
            size="sm"
            variant="primary"
            loading={busy}
            disabled={!token}
            onClick={() =>
              void run(async () => {
                try {
                  await api(
                    "integrations/listenbrainz",
                    { token, enabled: true },
                    "PUT",
                  );
                  update({ listenBrainzEnabled: true });
                } finally {
                  setToken("");
                }
              })
            }
          >
            {tr("saveTokenEnable")}
          </Button>
          <Switch
            label={tr("enabled")}
            checked={features.listenBrainzEnabled}
            disabled={!snapshot?.listenbrainz.configured || busy}
            onChange={(checked) => void run(() => setListenBrainz(checked))}
            size="sm"
          />
        </div>

        {snapshot &&
          (snapshot.listenbrainz.configured || snapshot.listenbrainz.pending > 0) && (
            <div className="ui-row-wrap">
              <Switch
                label={tr("pauseSubmissions")}
                checked={snapshot.listenbrainz.paused}
                disabled={busy || !snapshot.listenbrainz.configured}
                onChange={(checked) =>
                  void run(() =>
                    api("integrations/listenbrainz/pause", { paused: checked }),
                  )
                }
                size="sm"
              />
              <span className="ui-text-sm">
                {snapshot.listenbrainz.pending} {tr("pendingSubmissions")}
              </span>
              <Button
                size="xs"
                variant="danger"
                loading={busy}
                onClick={() =>
                  void run(async () => {
                    await api("integrations/listenbrainz", undefined, "DELETE");
                    update({ listenBrainzEnabled: false });
                  })
                }
              >
                {tr("disconnectClearQueue")}
              </Button>
            </div>
          )}

        {!!snapshot?.listenbrainz.held && (
          <Alert tone="warning" role="alert" title={`${snapshot.listenbrainz.held} ${tr("heldSubmissions")}`}>
            {tr("heldSubmissionNote")}
          </Alert>
        )}
        {snapshot?.listenbrainz.error && (
          <Alert tone="warning">{snapshot.listenbrainz.error}</Alert>
        )}
      </section>

      <section className="ui-subpanel ui-stack-sm">
        <div className="ui-row-between">
          <div>
            <strong className="ui-subheading">Discord Rich Presence</strong>
            <p className="ui-muted-note">{tr("discordDescription")}</p>
          </div>
          <Badge
            tone={
              snapshot?.discord.connected
                ? "success"
                : snapshot?.discord.configured
                  ? "warning"
                  : "neutral"
            }
          >
            {snapshot?.discord.connected
              ? tr("connected")
              : snapshot?.discord.configured
                ? tr("waitingDiscord")
                : tr("notConfigured")}
          </Badge>
        </div>

        <TextInput
          label={tr("applicationId")}
          inputMode="numeric"
          maxLength={20}
          value={clientId}
          onChange={(e) =>
            setClientId(e.currentTarget.value.replace(/\D/g, "").slice(0, 20))
          }
          description={tr("discordIdNote")}
        />

        <div className="ui-row-wrap">
          <Switch
            label={tr("enabled")}
            checked={enabled}
            onChange={setEnabled}
            size="sm"
          />
          <Select
            label={tr("activity")}
            data={[
              { value: "track", label: tr("songs") },
              { value: "artist", label: tr("artists") },
              { value: "app", label: tr("appActivity") },
            ]}
            value={activity}
            onChange={(v) => v && setActivity(v as Features["discordActivity"])}
          />
          <Checkbox
            label={tr("openTrackButton")}
            checked={buttons}
            onChange={setButtons}
          />
        </div>

        <Button
          size="sm"
          variant="primary"
          loading={busy}
          disabled={enabled && clientId.length < 17}
          onClick={() =>
            void run(async () => {
              await api("integrations/discord", {
                enabled,
                clientId,
                activity,
                showButtons: buttons,
              });
              update({
                discordEnabled: enabled,
                discordClientId: clientId,
                discordActivity: activity,
                discordShowButtons: buttons,
              });
            })
          }
        >
          {tr("saveDiscord")}
        </Button>

        {snapshot?.discord.error && (
          <Alert tone="warning">{snapshot.discord.error}</Alert>
        )}
      </section>

      <section className="ui-subpanel ui-stack-sm">
        <strong className="ui-subheading">{tr("scrobbleThresholds")}</strong>
        <p className="ui-muted-note">{tr("scrobbleThresholdNote")}</p>

        <span className="ui-text-sm">
          {tr("minimumTrackLength")} · {features.scrobbleMinTrackSeconds}s
        </span>
        <Slider
          min={0}
          max={600}
          step={5}
          value={features.scrobbleMinTrackSeconds}
          onChange={(v) => update({ scrobbleMinTrackSeconds: v })}
          aria-label={tr("minimumTrackLength")}
        />

        <span className="ui-text-sm">
          {tr("minimumListeningTime")} · {features.scrobbleMinListenedSeconds}s
        </span>
        <Slider
          min={0}
          max={240}
          step={5}
          value={features.scrobbleMinListenedSeconds}
          onChange={(v) => update({ scrobbleMinListenedSeconds: v })}
          aria-label={tr("minimumListeningTime")}
        />

        <span className="ui-text-sm">
          {tr("minimumListenPercent")} · {features.scrobbleMinPercent}%
        </span>
        <Slider
          min={0}
          max={100}
          step={5}
          value={features.scrobbleMinPercent}
          onChange={(v) => update({ scrobbleMinPercent: v })}
          aria-label={tr("minimumListenPercent")}
        />

        <Checkbox
          label={tr("primaryArtistOnFeat")}
          checked={features.scrobblePrimaryArtist}
          onChange={(checked) => update({ scrobblePrimaryArtist: checked })}
        />
      </section>

      {error && (
        <Alert tone="danger" role="alert">
          {error}
        </Alert>
      )}
    </div>
  );
}
