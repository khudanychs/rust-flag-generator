import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/fraunces/full.css";
import "./index.css";
import App from "./App.tsx";
import { requestRandomFlagSeed } from "./app/flag-api.ts";
import { isLocalhostHostname } from "./app/local-tools.ts";
import { parseSeed, type Seed } from "./flags/seed.ts";

const root = createRoot(document.getElementById("root")!);

function readInitialSeedFromUrl(): Seed | null {
  try {
    const raw = new URLSearchParams(window.location.search).get("seed");
    if (!raw || raw.trim().length === 0) return null;
    const parsed = parseSeed(raw);
    return parsed.ok ? parsed.seed : null;
  } catch {
    return null;
  }
}

async function start() {
  try {
    const pathname = window.location.pathname.replace(/\/$/, "");

    if (
      import.meta.env.DEV &&
      isLocalhostHostname(window.location.hostname)
    ) {
      if (pathname === "/symbols") {
        const { SymbolCatalog } = await import("./app/SymbolCatalog.tsx");
        document.title = "Symbol catalog · Flag Generator";
        root.render(
          <StrictMode>
            <SymbolCatalog />
          </StrictMode>,
        );
        return;
      }

      if (pathname === "/rate") {
        const { RateFlagsPage } = await import("./app/RateFlagsPage.tsx");
        document.title = "Rate Flags · Flag Generator";
        root.render(
          <StrictMode>
            <RateFlagsPage />
          </StrictMode>,
        );
        return;
      }
    }

    if (pathname === "/compare") {
      const { FlagComparison } = await import("./app/FlagComparison.tsx");
      document.title = "Flag Duel · Flag Generator";
      root.render(
        <StrictMode>
          <FlagComparison />
        </StrictMode>,
      );
      return;
    }

    const urlSeed = readInitialSeedFromUrl();
    const initialSeed = urlSeed ?? (await requestRandomFlagSeed([]));
    root.render(
      <StrictMode>
        <App initialSeed={initialSeed} />
      </StrictMode>,
    );
  } catch {
    root.render(
      <main>
        <p role="alert">Could not open this page.</p>
        <button type="button" onClick={start}>
          Retry
        </button>
      </main>,
    );
  }
}

void start();
