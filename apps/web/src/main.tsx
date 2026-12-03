import "@fontsource/lilita-one";
import "@fontsource-variable/nunito";
import "@fontsource-variable/jetbrains-mono";
import "./theme/tokens.css";
import "./theme/app.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root.");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
