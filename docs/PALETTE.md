# App palette and theme behavior

The active cover is sampled from the authenticated image-cache response. Its average opaque pixel color is stored as `--art-color`; when decoding or canvas sampling fails, the app removes that variable and CSS uses its muted fallback. Surface colors mix a small share of the sampled color into fixed dark or light base surfaces. The sampled value does not become body text, so a very bright or dark cover cannot lower text contrast. The accent is a bounded blend with a contrast-safe theme accent.

The `system`, `light`, and `dark` feature values drive the whole document palette. CSS observes the existing `.app-shell.theme-*` class and sets root surface, text, muted, border, focus, and Mantine portal tokens. The system option follows `prefers-color-scheme`. Sidebar, header, content rows/cards, queue, footer player, menus, dialogs and inputs use those shared tokens. Reduced-motion mode and the operating-system reduced-motion preference both remove backdrop blur; the existing layout and animation rules otherwise remain intact.

`frontend/e2e/palette.spec.ts` verifies two matched fixture covers change the computed sidebar, header and footer surfaces. It also checks light, dark and system color modes and measures contrast between the content surface and sidebar text. Screenshots are saved in `artifacts/palette-*` when run through Playwright.
