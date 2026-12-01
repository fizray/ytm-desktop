import React from "react";
import ReactDOM from "react-dom/client";
import "./ui/ui.css";
import "./style.css";
import App from "./App";
import { ToastViewport } from "./ui";

// Native ExecJS/event delivery waits for Wails' runtime-ready handshake.
// The browser QA/dev server keeps using HTTP and does not load the native runtime.
if (location.hostname === "wails.localhost") {
  const runtimeURL = "/wails/runtime.js";
  await import(/* @vite-ignore */ runtimeURL);
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
    <ToastViewport />
  </React.StrictMode>,
);
