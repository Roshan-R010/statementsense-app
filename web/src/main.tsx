import React from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'
import { App } from './App'
import { Guard } from './components/ErrorPage'

createRoot(document.getElementById('root')!).render(<React.StrictMode><Guard whole home={() => window.location.assign('/')}><App /></Guard></React.StrictMode>)
