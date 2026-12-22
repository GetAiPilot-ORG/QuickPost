import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'
import './bones/registry'


const rootElement = document.getElementById('root')
if (rootElement) {
  rootElement.removeAttribute('data-static-shell')
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  )
}
