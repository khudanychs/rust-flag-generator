import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIR, "..");

const MIN_NODE = { major: 22, minor: 13, patch: 0 };
const REQUIRED_PNPM_MAJOR = 11;

function parseSemver(raw) {
  const match = /(\d+)\.(\d+)\.(\d+)/.exec(raw);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

function isAtLeast(version, minimum) {
  if (version.major !== minimum.major) return version.major > minimum.major;
  if (version.minor !== minimum.minor) return version.minor > minimum.minor;
  return version.patch >= minimum.patch;
}

function checkCommand(command, args) {
  return spawnSync(command, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    shell: process.platform === "win32",
  });
}

function verifyPrerequisites() {
  const errors = [];

  const nodeVersion = parseSemver(process.versions.node);
  if (!nodeVersion || !isAtLeast(nodeVersion, MIN_NODE)) {
    errors.push(
      `Node.js >= ${MIN_NODE.major}.${MIN_NODE.minor}.0 is required (found v${process.versions.node}).`
    );
  }

  const pnpmCheck = checkCommand("pnpm", ["--version"]);
  if (pnpmCheck.error || pnpmCheck.status !== 0) {
    errors.push(
      `pnpm ${REQUIRED_PNPM_MAJOR} is required, but 'pnpm' could not be executed.`
    );
  } else {
    const rawPnpm = (pnpmCheck.stdout || "").trim();
    const pnpmVersion = parseSemver(rawPnpm);
    if (!pnpmVersion || pnpmVersion.major < REQUIRED_PNPM_MAJOR) {
      errors.push(
        `pnpm ${REQUIRED_PNPM_MAJOR}+ is required (found ${rawPnpm || "unknown"}).`
      );
    }
  }

  const rustcCheck = checkCommand("rustc", ["--version"]);
  if (rustcCheck.error || rustcCheck.status !== 0) {
    errors.push("Rust compiler ('rustc') is required and was not found in PATH.");
  }

  const cargoCheck = checkCommand("cargo", ["--version"]);
  if (cargoCheck.error || cargoCheck.status !== 0) {
    errors.push("Rust package manager ('cargo') is required and was not found in PATH.");
  }

  const wasmPackCheck = checkCommand("wasm-pack", ["--version"]);
  if (wasmPackCheck.error || wasmPackCheck.status !== 0) {
    errors.push("'wasm-pack' is required and was not found in PATH.");
  }

  return errors;
}

function runCommand(command, args, cwd) {
  return new Promise((resolve) => {
    let shuttingDown = false;
    const useProcessGroup = process.platform !== "win32";
    const child = spawn(command, args, {
      cwd,
      stdio: "inherit",
      detached: useProcessGroup,
      shell: process.platform === "win32",
    });

    const forwardSignal = (signal) => {
      shuttingDown = true;
      if (child.killed || !child.pid) return;
      if (useProcessGroup) {
        try {
          process.kill(-child.pid, signal);
          return;
        } catch {
          // Fall back to signaling the direct child if process group already exited.
        }
      }
      child.kill(signal);
    };

    const onSigint = () => forwardSignal("SIGINT");
    const onSigterm = () => forwardSignal("SIGTERM");
    process.on("SIGINT", onSigint);
    process.on("SIGTERM", onSigterm);

    const cleanup = () => {
      process.off("SIGINT", onSigint);
      process.off("SIGTERM", onSigterm);
    };

    child.on("error", (err) => {
      cleanup();
      console.error(`Failed to start '${command} ${args.join(" ")}': ${err.message}`);
      resolve(1);
    });

    child.on("close", (code, signal) => {
      cleanup();
      if (shuttingDown) {
        resolve(code ?? 0);
        return;
      }
      if (signal) {
        console.error(`'${command} ${args.join(" ")}' terminated by signal ${signal}.`);
        resolve(1);
        return;
      }
      resolve(code ?? 1);
    });
  });
}

/**
 * Verifies local toolchain prerequisites, installs dependencies from the frozen
 * pnpm lockfile, and starts the Vite + WASM dev server on localhost.
 */
export async function launchLocal(options = {}) {
  const cwd = options.cwd ?? PROJECT_ROOT;

  const missing = verifyPrerequisites();
  if (missing.length > 0) {
    console.error("Missing or incompatible prerequisites:");
    for (const item of missing) {
      console.error(`  - ${item}`);
    }
    return 1;
  }

  console.log("Installing dependencies with pnpm install --frozen-lockfile...");
  const installStatus = await runCommand("pnpm", ["install", "--frozen-lockfile"], cwd);
  if (installStatus !== 0) {
    console.error(
      `Step failed: 'pnpm install --frozen-lockfile' exited with status ${installStatus}.`
    );
    return installStatus;
  }

  console.log("Building WASM module and starting dev server on localhost...");
  const devStatus = await runCommand("pnpm", ["dev"], cwd);
  if (devStatus !== 0) {
    console.error(`Step failed: 'pnpm dev' exited with status ${devStatus}.`);
  }
  return devStatus;
}

function isExecutedAsCli() {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return (
      fs.realpathSync(entry) === fs.realpathSync(fileURLToPath(import.meta.url))
    );
  } catch {
    return path.resolve(entry) === fileURLToPath(import.meta.url);
  }
}

if (isExecutedAsCli()) {
  const exitCode = await launchLocal();
  process.exit(exitCode);
}
