import React from "react";
import ReactDOM from "react-dom/client";
import { MantineProvider, createTheme } from "@mantine/core";
import { Notifications } from "@mantine/notifications";
import "@mantine/core/styles.css";
import "@mantine/notifications/styles.css";
import "./style.css";
import App from "./App";
import MockPlayer from "./mock/MockPlayer";

// Native ExecJS/event delivery waits for Wails' runtime-ready handshake.
// The browser QA/dev server keeps using HTTP and does not load the native runtime.
if (location.hostname === "wails.localhost") {
  const runtimeURL = "/wails/runtime.js";
  await import(/* @vite-ignore */ runtimeURL);
}

const isMock = typeof window !== "undefined" && (window.location.search.includes("mock") || window.location.hash.includes("mock"));

const theme = createTheme({
  primaryColor: isMock ? "orange" : "red",
  primaryShade: 5,
  fontFamily: "Segoe UI Variable, Segoe UI, system-ui, sans-serif",
  defaultRadius: "md",
  colors: {
    dark: [
      "#f4f4f5",
      "#d4d4d8",
      "#b3b3bc",
      "#81818c",
      "#414146",
      "#303034",
      "#242427",
      "#1c1c1f",
      "#171719",
      "#111113",
    ],
  },
  headings: {
    fontFamily: "Segoe UI Variable, Segoe UI, system-ui, sans-serif",
  },
});
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <MantineProvider theme={theme} defaultColorScheme="dark">
      <Notifications position="bottom-right" limit={3} />
      {isMock ? <MockPlayer /> : <App />}
    </MantineProvider>
  </React.StrictMode>,
);
