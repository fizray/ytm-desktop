import { useEffect, useState } from "react";

const clock = new Intl.DateTimeFormat("id-ID", {
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

export function HeaderClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const update = () => setNow(new Date());
    const timer = setInterval(update, 1000);
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return <time className="header-clock" dateTime={now.toISOString()} aria-label="Waktu lokal" title={now.toLocaleDateString("id-ID", { dateStyle: "full" })}>
    {clock.format(now).replaceAll(".", ":")}
  </time>;
}
