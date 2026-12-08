import { useState } from "react";
import { motifCatalog } from "../flags/symbols.ts";
import "./symbol-catalog.css";

const storageKey = "flag-generator:symbol-removal-list:v1";
const symbols = Object.entries(motifCatalog).map(([id, motif], index) => ({
  id, motif, number: index + 1,
}));

function loadSelection(): Set<string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    if (Array.isArray(saved)) {
      return new Set(symbols.filter(({ id }) => saved.includes(id)).map(({ id }) => id));
    }
  } catch {
    // The catalog remains usable when browser storage is unavailable.
  }
  return new Set();
}

export function SymbolCatalog() {
  const [selected, setSelected] = useState(loadSelection);
  const [onlySelected, setOnlySelected] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const visible = onlySelected ? symbols.filter(({ id }) => selected.has(id)) : symbols;

  function toggle(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify([...next]));
      setSaveFailed(false);
    } catch {
      setSaveFailed(true);
    }
  }

  function downloadList() {
    const entries = symbols.filter(({ id }) => selected.has(id)).map(({ number, id, motif }) => ({
      number, id, label: motif.label,
    }));
    const data = JSON.stringify({ markedForRemoval: entries }, null, 2);
    const url = URL.createObjectURL(new Blob([data], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "flag-symbols-for-removal.json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <main className="symbol-catalog">
      <a className="symbol-nav" href="/">← Flag Generator</a>
      <h1>Symbol catalog</h1>
      <p>Mark symbols for removal. Your list is saved in this browser.</p>
      <div className="symbol-tools">
        <strong role="status">{selected.size} of {symbols.length} marked</strong>
        <label><input type="checkbox" checked={onlySelected} onChange={e => setOnlySelected(e.target.checked)} /> Show marked only</label>
        <button type="button" className="export" disabled={!selected.size} onClick={downloadList}>Download list</button>
      </div>
      {saveFailed && <p role="alert">Browser storage is unavailable. Download your list before leaving.</p>}
      {!visible.length && <p>No symbols marked. Turn off “Show marked only” to view the catalog.</p>}
      <div className="symbol-grid">
        {visible.map(({ id, number, motif }) => {
          const { viewBox, paths } = motif.geometry;
          return (
            <label key={id} className="symbol-card">
              <span className="symbol-card-top">
                <span>#{String(number).padStart(3, "0")}</span>
                <input type="checkbox" checked={selected.has(id)} onChange={() => toggle(id)} />
              </span>
              <svg aria-hidden="true" viewBox={[viewBox.x, viewBox.y, viewBox.width, viewBox.height].join(" ")} fill="currentColor">
                {paths.map((path, i) => <path key={i} d={path.d} fillRule={path.fillRule} />)}
              </svg>
              <strong>{motif.label}</strong>
            </label>
          );
        })}
      </div>
    </main>
  );
}
