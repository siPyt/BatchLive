import React from 'react'
import ReactDOM from 'react-dom/client'
import { App } from './App'
import './styles.css'
import './batchEngineering.css'
import './displays/batchStudio.css'
import './explorer.css'

import { initializeSandbox } from './engine/sandboxSession'

initializeSandbox()
ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
