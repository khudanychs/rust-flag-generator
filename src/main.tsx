import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { selectRandomV4Seed } from './app/random-v4.ts'

const root = createRoot(document.getElementById('root')!)
async function start() {
  try {
    const initialSeed = await selectRandomV4Seed([])
    root.render(<StrictMode><App initialSeed={initialSeed} /></StrictMode>)
  } catch {
    root.render(<main><p role="alert">Could not prepare the first flag.</p><button onClick={start}>Retry</button></main>)
  }
}
void start()
