import { MotionConfig } from "framer-motion";
import { ThemeProvider } from "next-themes";
import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App";
import "./styles/globals.css";

// Disable right-click context menu in production (keep for dev)
if (import.meta.env.PROD) {
  document.addEventListener("contextmenu", (e) => e.preventDefault());
}

// Lets CSS tell keyboard focus from a click where the browser doesn't (see globals.css)
document.addEventListener(
  "keydown",
  (e) => {
    if (e.key === "Tab") document.documentElement.dataset.keyboard = "";
  },
  true
);
document.addEventListener(
  "pointerdown",
  () => {
    delete document.documentElement.dataset.keyboard;
  },
  true
);

const root = document.getElementById("root");
if (!root) throw new Error("Root element not found");

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <MotionConfig reducedMotion="user">
        <App />
      </MotionConfig>
    </ThemeProvider>
  </React.StrictMode>
);
