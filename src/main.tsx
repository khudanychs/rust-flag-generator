import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { selectRandomV4Seed } from './app/random-v4.ts'

const root = createRoot(document.getElementById('root')!)
async function start() {
  try {
    const pathname = window.location.pathname.replace(/\/$/, '')
    if (pathname === '/symbols') {
      const { SymbolCatalog } = await import('./app/SymbolCatalog.tsx')
      document.title = 'Symbol catalog · Flag Generator'
      root.render(<StrictMode><SymbolCatalog /></StrictMode>)
      return
    }
    if (pathname === '/compare') {
      const { FlagComparison } = await import('./app/FlagComparison.tsx')
      document.title = 'Blind Flag Comparison · Flag Generator'
      root.render(<StrictMode><FlagComparison /></StrictMode>)
      return
    }
    const initialSeed = await selectRandomV4Seed([])
    root.render(<StrictMode><App initialSeed={initialSeed} /></StrictMode>)
  } catch {
    root.render(<main><p role="alert">Could not open this page.</p><button onClick={start}>Retry</button></main>)
  }
}
void start()
