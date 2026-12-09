import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import wasm from 'vite-plugin-wasm'
import { createFlagApiHandler } from './server/api.ts'

function flagApiPlugin(): Plugin {
  const apiHandler = createFlagApiHandler()
  const attachMiddleware = (middlewares: {
    use: (
      fn: (
        req: import('node:http').IncomingMessage,
        res: import('node:http').ServerResponse,
        next: (err?: unknown) => void,
      ) => void,
    ) => void
  }) => {
    middlewares.use((req, res, next) => {
      void apiHandler(req, res)
        .then((handled) => {
          if (!handled) next()
        })
        .catch(next)
    })
  }

  return {
    name: 'flag-generator-api',
    configureServer(server) {
      attachMiddleware(server.middlewares)
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), wasm(), flagApiPlugin()],
})
