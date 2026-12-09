import type { JSX } from "react";
import "../App.css";
import "./flag-review.css";
import { FlagReview } from "./FlagReview.tsx";

/**
 * Dev/localhost-only standalone subpage (/rate) for flag rating rounds
 * and offline preference session analysis.
 */
export function RateFlagsPage(): JSX.Element {
  return (
    <main className="app" aria-label="Rate Flags">
      <header className="app-header">
        <a className="symbol-nav" href="/">
          ← Flag Generator
        </a>
        <h1>Rate Flags</h1>
      </header>

      <FlagReview
        onBack={() => {
          window.location.assign("/");
        }}
      />
    </main>
  );
}
