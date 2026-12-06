declare global {
  interface Window {
    _wails?: {
      invoke?: (message: string) => void;
    };
  }
}

export function isWailsDesktop(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window._wails?.invoke === "function"
  );
}

export function startWindowDrag(): void {
  window._wails?.invoke?.("wails:drag");
}

function detectResizeEdge(event: MouseEvent): string {
  const edge = 5;
  const corner = 14;
  const scrollbarWidth = Math.max(
    0,
    window.innerWidth - document.documentElement.clientWidth,
  );
  const scrollbarHeight = Math.max(
    0,
    window.innerHeight - document.documentElement.clientHeight,
  );
  const rightContentEdge = window.innerWidth - scrollbarWidth;
  const bottomContentEdge = window.innerHeight - scrollbarHeight;

  const leftBorder = event.clientX >= 0 && event.clientX < edge;
  const topBorder = event.clientY >= 0 && event.clientY < edge;
  const rightBorder =
    event.clientX < rightContentEdge &&
    rightContentEdge - event.clientX < edge;
  const bottomBorder =
    event.clientY < bottomContentEdge &&
    bottomContentEdge - event.clientY < edge;

  const leftCorner = event.clientX >= 0 && event.clientX < corner;
  const topCorner = event.clientY >= 0 && event.clientY < corner;
  const rightCorner =
    event.clientX < rightContentEdge &&
    rightContentEdge - event.clientX < corner;
  const bottomCorner =
    event.clientY < bottomContentEdge &&
    bottomContentEdge - event.clientY < corner;

  if (rightCorner && bottomCorner) return "se-resize";
  if (leftCorner && bottomCorner) return "sw-resize";
  if (leftCorner && topCorner) return "nw-resize";
  if (topCorner && rightCorner) return "ne-resize";
  if (leftBorder) return "w-resize";
  if (topBorder) return "n-resize";
  if (bottomBorder) return "s-resize";
  if (rightBorder) return "e-resize";
  return "";
}

const cursorForEdge: Record<string, string> = {
  "se-resize": "nwse-resize",
  "sw-resize": "nesw-resize",
  "nw-resize": "nwse-resize",
  "ne-resize": "nesw-resize",
  "w-resize": "ew-resize",
  "n-resize": "ns-resize",
  "s-resize": "ns-resize",
  "e-resize": "ew-resize",
};

export function installFramelessResize(isMaximized: () => boolean): () => void {
  if (!isWailsDesktop()) return () => {};

  let activeCursor = "";

  const setCursor = (edge: string) => {
    const next = edge ? cursorForEdge[edge] || "" : "";
    if (next === activeCursor) return;
    activeCursor = next;
    document.documentElement.style.cursor = next;
  };

  const onMouseMove = (event: MouseEvent) => {
    if (isMaximized()) {
      setCursor("");
      return;
    }
    setCursor(detectResizeEdge(event));
  };

  const onMouseDown = (event: MouseEvent) => {
    if (event.button !== 0 || isMaximized()) return;
    const edge = detectResizeEdge(event);
    if (!edge) return;
    event.preventDefault();
    event.stopPropagation();
    window._wails?.invoke?.(`wails:resize:${edge}`);
  };

  window.addEventListener("mousemove", onMouseMove, true);
  window.addEventListener("mousedown", onMouseDown, true);
  return () => {
    window.removeEventListener("mousemove", onMouseMove, true);
    window.removeEventListener("mousedown", onMouseDown, true);
    setCursor("");
  };
}
