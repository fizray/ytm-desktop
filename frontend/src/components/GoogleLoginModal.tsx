import { Check, ExternalLink, Info } from "lucide-react";
import { Alert, Button, Dialog } from "../ui";

export function GoogleLoginModal({
  open,
  loginStarted,
  busy,
  onClose,
  onStart,
  onComplete,
}: {
  open: boolean;
  loginStarted: boolean;
  busy: string;
  onClose: () => void;
  onStart: () => void;
  onComplete: () => void;
}) {
  return (
    <Dialog open={open} onClose={onClose} title="Hubungkan akun Google" size="md">
      <div className="ui-stack-md">
        <p className="ui-muted-note">
          Masuk melalui halaman Google di jendela aplikasi. Tidak perlu membuka
          browser terpisah.
        </p>
        <Alert tone="neutral" icon={<Info size={16} />}>
          Setelah kamu masuk, akun akan diperiksa otomatis dan jendela login
          ditutup. Kamu juga bisa memilih Periksa login.
        </Alert>
        <Button
          variant="primary"
          leftSection={<ExternalLink size={15} />}
          loading={busy === "google-start"}
          onClick={onStart}
        >
          {loginStarted ? "Buka kembali login" : "Buka login Google"}
        </Button>
        <Button
          variant="default"
          disabled={!loginStarted}
          leftSection={<Check size={15} />}
          loading={busy === "google-complete"}
          onClick={onComplete}
        >
          Periksa login
        </Button>
        <p className="ui-muted-note">
          Integrasi akun masih tahap pengujian. Keberhasilan login belum
          membuktikan aktivitas mendengarkan tercatat.
        </p>
      </div>
    </Dialog>
  );
}
