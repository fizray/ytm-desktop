import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export function ShelfCarousel({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: ReactNode;
}) {
  const headingId = useId();
  const trackId = useId();
  const track = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  function updateEdges() {
    const row = track.current;
    if (!row) return;
    const start = row.scrollLeft <= 2;
    const end = row.scrollLeft + row.clientWidth >= row.scrollWidth - 2;
    setEdges((previous) =>
      previous.start === start && previous.end === end ? previous : { start, end },
    );
  }

  function scroll(direction: number) {
    const row = track.current;
    if (!row) return;
    const first = row.firstElementChild as HTMLElement | null;
    const step =
      (first?.getBoundingClientRect().width ?? 180) +
      parseFloat(getComputedStyle(row).columnGap || "0");
    const cards = Math.max(1, Math.floor(row.clientWidth / step));
    row.scrollBy({ left: direction * cards * step, behavior: "instant" });
  }

  useEffect(() => {
    const row = track.current;
    if (!row) return;
    const observer = new ResizeObserver(updateEdges);
    observer.observe(row);
    updateEdges();
    return () => observer.disconnect();
  }, [count]);

  return (
    <section
      className="music-section shelf-carousel"
      aria-labelledby={headingId}
      aria-roledescription="carousel"
    >
      <div className="section-heading">
        <h2 id={headingId}>{title}</h2>
        <div className="shelf-controls">
          <span className="shelf-count">{count} pilihan</span>
          <button
            type="button"
            className="shelf-arrow"
            aria-label={`Geser ${title} ke kiri`}
            aria-controls={trackId}
            disabled={edges.start}
            onClick={() => scroll(-1)}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            className="shelf-arrow"
            aria-label={`Geser ${title} ke kanan`}
            aria-controls={trackId}
            disabled={edges.end}
            onClick={() => scroll(1)}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
      <div
        id={trackId}
        ref={track}
        className="shelf-track"
        role="group"
        aria-label={`Pilihan musik ${title}`}
        tabIndex={0}
        onScroll={updateEdges}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
            event.preventDefault();
            scroll(event.key === "ArrowRight" ? 1 : -1);
          } else if (event.key === "Home" || event.key === "End") {
            event.preventDefault();
            track.current?.scrollTo({
              left: event.key === "Home" ? 0 : track.current.scrollWidth,
              behavior: "instant",
            });
          }
        }}
      >
        {children}
      </div>
    </section>
  );
}
