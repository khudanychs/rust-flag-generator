import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { createFlagApiHandler } from "../server/api.ts";
import { generateFlagBatch } from "../src/flags/batch.ts";
import { parseSeed } from "../src/flags/seed.ts";

const execFileAsync = promisify(execFile);
const telemetryCliPath = fileURLToPath(
  new URL("../scripts/analyze-compare-telemetry.mjs", import.meta.url),
);

async function startTestApiServer(telemetryPath: string): Promise<{
  baseUrl: string;
  close: () => Promise<void>;
}> {
  const handler = createFlagApiHandler({
    telemetryPath,
    disableRateLimit: true,
  });

  const server = http.createServer((req, res) => {
    void handler(req, res).then((handled) => {
      if (!handled && !res.writableEnded) {
        res.writeHead(404);
        res.end("Not Found");
      }
    });
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });

  const address = server.address();
  assert.ok(address && typeof address === "object");

  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

test("server API handles health, random v1 seeds, byte-identical batches, Flag Duel, and deduplicated telemetry", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "flag-api-test-"));
  const telemetryPath = path.join(tempDir, "compare-telemetry.jsonl");
  const { baseUrl, close } = await startTestApiServer(telemetryPath);

  try {
    // 1. Health endpoint
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthBody = (await healthRes.json()) as {
      ok: boolean;
      edition: string;
      revision: string;
    };
    assert.equal(healthBody.ok, true);
    assert.equal(healthBody.edition, "v1");

    // 2. Random v1 seed endpoint
    const randRes = await fetch(`${baseUrl}/api/flags/random`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ recentSeeds: [] }),
    });
    assert.equal(randRes.status, 200);
    const randBody = (await randRes.json()) as {
      seed: { version: string; value: string };
    };
    assert.equal(randBody.seed.version, "v1");
    assert.match(randBody.seed.value, /^v1:[0-9a-f]{32}$/);

    // 3. Batch endpoint produces byte-identical SVGs across v1 seeds & arbitrary text seeds
    const paritySeeds = [
      { seed: "v1:42", count: 1 },
      { seed: "Czechia", count: 2 },
      { seed: "v1:alpha", count: 3 },
    ];

    for (const entry of paritySeeds) {
      const parsed = parseSeed(entry.seed);
      assert.equal(parsed.ok, true);
      if (!parsed.ok) continue;

      const expectedFlags = [];
      for await (const flag of generateFlagBatch({
        rootSeed: parsed.seed,
        count: entry.count,
        size: { width: 768, height: 512 },
      })) {
        expectedFlags.push(flag);
      }

      const batchRes = await fetch(`${baseUrl}/api/flags/batch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seed: entry.seed,
          count: entry.count,
          width: 768,
          height: 512,
        }),
      });
      assert.equal(batchRes.status, 200, `batch failed for ${entry.seed}`);
      const batchBody = (await batchRes.json()) as {
        flags: Array<{
          seed: unknown;
          seedLabel: string;
          svg: string;
          visualSignature?: unknown;
        }>;
      };
      assert.equal(batchBody.flags.length, expectedFlags.length);
      for (let i = 0; i < expectedFlags.length; i++) {
        assert.equal(batchBody.flags[i].seedLabel, expectedFlags[i].seedLabel);
        assert.equal(batchBody.flags[i].svg, expectedFlags[i].svg);
        assert.equal(batchBody.flags[i].visualSignature, undefined);
      }
    }

    // 4. Invalid batch input preserves untruncated error message with 400
    const badSeedRes = await fetch(`${baseUrl}/api/flags/batch`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        seed: "   ",
        count: 1,
        width: 768,
        height: 512,
      }),
    });
    assert.equal(badSeedRes.status, 400);
    const badSeedBody = (await badSeedRes.json()) as { error: string };
    assert.ok(badSeedBody.error.length > 0);

    // 5. Flag Duel endpoint is deterministic per studySeed with 20 unique v1 seeds
    const duelResA = await fetch(`${baseUrl}/api/compare/duel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ studySeed: "duel-deterministic-check" }),
    });
    const duelResB = await fetch(`${baseUrl}/api/compare/duel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ studySeed: "duel-deterministic-check" }),
    });
    assert.equal(duelResA.status, 200);
    assert.equal(duelResB.status, 200);
    const duelA = (await duelResA.json()) as {
      schema: number;
      gameVersion: string;
      studySeed: string;
      pairs: Array<{
        pairNumber: number;
        leftSeed: string;
        rightSeed: string;
        leftSvg: string;
        rightSvg: string;
      }>;
    };
    const duelB = await duelResB.json();
    assert.deepEqual(duelA, duelB);
    assert.equal(duelA.schema, 1);
    assert.equal(duelA.gameVersion, "v1-flag-duel-1");
    assert.equal(duelA.pairs.length, 10);

    const seenSeeds = new Set<string>();
    for (const pair of duelA.pairs) {
      assert.match(pair.leftSeed, /^v1:[0-9a-f]{32}$/);
      assert.match(pair.rightSeed, /^v1:[0-9a-f]{32}$/);
      assert.notEqual(pair.leftSeed, pair.rightSeed);
      assert.ok(pair.leftSvg.includes("<svg"));
      assert.ok(pair.rightSvg.includes("<svg"));
      seenSeeds.add(pair.leftSeed);
      seenSeeds.add(pair.rightSeed);
    }
    assert.equal(seenSeeds.size, 20);

    // 6. Telemetry validation & deduplication
    const tamperedTelemetry = {
      schema: 1,
      gameVersion: "v1-flag-duel-1",
      generatorRevision: "v1-1",
      studySeed: duelA.studySeed,
      completedAt: new Date().toISOString(),
      pairs: duelA.pairs.map((p) => ({
        pairNumber: p.pairNumber,
        leftSeed: p.leftSeed,
        rightSeed: p.rightSeed,
        vote: "left",
        winnerSeed: p.rightSeed,
        loserSeed: p.leftSeed,
      })),
    };
    const badTelRes = await fetch(`${baseUrl}/api/compare/telemetry`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(tamperedTelemetry),
    });
    assert.equal(badTelRes.status, 400);

    const validTelemetry = {
      schema: 1,
      gameVersion: "v1-flag-duel-1",
      generatorRevision: "v1-1",
      studySeed: duelA.studySeed,
      completedAt: new Date().toISOString(),
      pairs: duelA.pairs.map((p, idx) => {
        if (idx % 3 === 0) {
          return {
            pairNumber: p.pairNumber,
            leftSeed: p.leftSeed,
            rightSeed: p.rightSeed,
            vote: "neither",
            winnerSeed: null,
            loserSeed: null,
          };
        }
        const vote = idx % 2 === 0 ? "left" : "right";
        return {
          pairNumber: p.pairNumber,
          leftSeed: p.leftSeed,
          rightSeed: p.rightSeed,
          vote,
          winnerSeed: vote === "left" ? p.leftSeed : p.rightSeed,
          loserSeed: vote === "left" ? p.rightSeed : p.leftSeed,
        };
      }),
    };

    const telRes1 = await fetch(`${baseUrl}/api/compare/telemetry`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(validTelemetry),
    });
    assert.equal(telRes1.status, 201);
    assert.deepEqual(await telRes1.json(), {
      ok: true,
      id: duelA.studySeed,
    });

    const telRes2 = await fetch(`${baseUrl}/api/compare/telemetry`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(validTelemetry),
    });
    assert.equal(telRes2.status, 200);
    assert.deepEqual(await telRes2.json(), {
      ok: true,
      duplicate: true,
    });

    const lines = fs
      .readFileSync(telemetryPath, "utf8")
      .trim()
      .split("\n");
    assert.equal(lines.length, 1);
    const stored = JSON.parse(lines[0]) as { studySeed: string; receivedAt: string };
    assert.equal(stored.studySeed, duelA.studySeed);
    assert.ok(Number.isFinite(Date.parse(stored.receivedAt)));

    // 7. Offline CLI telemetry analyzer generates Markdown report from JSONL
    const { stdout: report } = await execFileAsync(process.execPath, [
      telemetryCliPath,
      telemetryPath,
    ]);
    assert.ok(report.includes("# Flag Duel Telemetry Report"));
    assert.ok(report.includes("**Unique duels**: 1"));
  } finally {
    await close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
