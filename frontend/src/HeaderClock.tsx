import { useEffect, useState } from "react";

const clock = new Intl.DateTimeFormat("id-ID", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export function HeaderClock() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    const update = () => {
      if (!document.hidden) setNow(new Date());
    };
    const start = () => {
      if (timer) clearInterval(timer);
      if (!document.hidden) {
        update();
        timer = setInterval(update, 1000);
      }
    };
    const onVisibility = () => {
      if (document.hidden) {
        if (timer) {
          clearInterval(timer);
          timer = null;
        }
      } else {
        start();
      }
    };
    start();
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      if (timer) clearInterval(timer);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <time
      className="header-clock"
      dateTime={now.toISOString()}
      aria-label="Waktu lokal"
      title={now.toLocaleDateString("id-ID", { dateStyle: "full" })}
    >
      {clock.format(now).replaceAll(".", ":")}
    </time>
  );
}
