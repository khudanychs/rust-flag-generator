# Stage 1: Build Rust/WASM pixel processor
FROM rust:1-slim-bookworm AS wasm-builder
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    pkg-config \
    libssl-dev \
    ca-certificates \
    binaryen \
  && rm -rf /var/lib/apt/lists/* \
  && rustup target add wasm32-unknown-unknown \
  && cargo install wasm-pack --locked

COPY flag-processor ./flag-processor
RUN wasm-pack build flag-processor --target web --out-dir ../src/pkg --release --no-opt -- --locked \
  && wasm-opt -Oz src/pkg/flag_processor_bg.wasm -o src/pkg/flag_processor_bg.wasm

# Stage 2: Build minimal production frontend bundle with Vite
FROM node:22-alpine AS web-builder
WORKDIR /app

RUN corepack enable && corepack prepare pnpm@11.1.3 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY index.html vite.config.ts tsconfig.json tsconfig.app.json tsconfig.node.json tsconfig.tests.json ./
COPY public ./public
COPY src ./src
COPY server ./server
COPY --from=wasm-builder /app/src/pkg ./src/pkg

RUN pnpm exec vite build

# Stage 3: Minimal hardened production runtime (zero node_modules, non-root)
FROM node:22-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    FLAG_TELEMETRY_PATH=/data/compare-telemetry.jsonl

COPY package.json ./
COPY --from=web-builder /app/dist ./dist
COPY server ./server
COPY src/flags ./src/flags
COPY scripts/analyze-compare-telemetry.mjs ./scripts/analyze-compare-telemetry.mjs

RUN mkdir -p /data && chown -R node:node /data /app

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "--experimental-strip-types", "server/index.ts"]
