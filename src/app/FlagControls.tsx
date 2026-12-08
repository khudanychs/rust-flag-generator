import type { FormEvent, JSX } from "react";
import type { Seed } from "../flags/seed.ts";
import type { FilterType } from "./raster.ts";

export type FlagControlsProps = Readonly<{
  width: number;
  height: number;
  seedText: string;
  seedVersion: Seed["version"];
  countText: string;
  filter: FilterType;
  enableFabric: boolean;
  isBatchPending: boolean;
  onWidthChange: (width: number) => void;
  onHeightChange: (height: number) => void;
  onSeedTextChange: (seedText: string) => void;
  onCountTextChange: (countText: string) => void;
  onFilterChange: (filter: FilterType) => void;
  onEnableFabricChange: (enableFabric: boolean) => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  onGenerate: () => void;
}>;

/**
 * Renders the flag dimension, seed, batch count, filter, and 3D fabric controls.
 */
export function FlagControls(props: FlagControlsProps): JSX.Element {
  const {
    width,
    height,
    seedText,
    seedVersion,
    countText,
    filter,
    enableFabric,
    isBatchPending,
    onWidthChange,
    onHeightChange,
    onSeedTextChange,
    onCountTextChange,
    onFilterChange,
    onEnableFabricChange,
    onSubmit,
    onGenerate,
  } = props;

  return (
    <div className="controls">
      <label>
        Width: {width}
        <input
          type="range"
          min={64}
          max={1024}
          step={1}
          value={width}
          onChange={(e) => onWidthChange(Number(e.target.value))}
        />
      </label>
      <label>
        Height: {height}
        <input
          type="range"
          min={64}
          max={1024}
          step={1}
          value={height}
          onChange={(e) => onHeightChange(Number(e.target.value))}
        />
      </label>

      <form className="seed-form" onSubmit={onSubmit}>
        <div className="seed-field">
          <label htmlFor="seed-input">Seed ({seedVersion})</label>
          <input
            id="seed-input"
            type="text"
            value={seedText}
            onChange={(e) => onSeedTextChange(e.target.value)}
            placeholder="e.g. v8:42, v7:42, v6:42, v5:42, v4:42, v2:42, Czechia, or 0..1000000"
          />
        </div>

        <div className="count-field">
          <label htmlFor="batch-count-input">Batch count (1–10)</label>
          <input
            id="batch-count-input"
            type="text"
            inputMode="numeric"
            value={countText}
            onChange={(e) => onCountTextChange(e.target.value)}
          />
        </div>

        <div className="form-actions">
          <button type="submit" className="apply">
            Apply
          </button>
          <button type="button" className="generate" onClick={onGenerate}>
            {isBatchPending ? "Generating…" : "🎲 Generate"}
          </button>
        </div>
      </form>

      <label>
        Filter:
        <select
          value={filter}
          onChange={(e) => onFilterChange(e.target.value as FilterType)}
        >
          <option value="none">None</option>
          <option value="grayscale">Grayscale</option>
          <option value="invert">Invert</option>
          <option value="vignette">Vignette</option>
        </select>
      </label>

      <label className="toggle">
        <input
          type="checkbox"
          checked={enableFabric}
          onChange={(e) => onEnableFabricChange(e.target.checked)}
        />
        Enable 3D Fabric Effect
      </label>
    </div>
  );
}
