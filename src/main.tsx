import '@fontsource-variable/anybody/wdth.css'
import '@fontsource-variable/golos-text'
import './styles/tokens.css'
import './styles/system.css'
import { createRoot } from 'react-dom/client'
import { App } from './App'

createRoot(document.getElementById('app')!).render(<App />)
