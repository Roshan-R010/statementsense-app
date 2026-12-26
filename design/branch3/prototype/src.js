import './style.css'

const app = document.querySelector('#app')
const icons = {
  document: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 3v5h6M8 12h8M8 16h6"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  card: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  upload: '<path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  close: '<path d="M5 5l14 14M19 5 5 19"/>',
  file: '<path d="M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z"/><path d="M14 2v6h5M8 13h8M8 17h6"/>',
}
const icon = (name, size = 17) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])

let state = { page: 'upload', file: null, workspace: null, error: '' }
try {
  const saved = JSON.parse(localStorage.getItem('statementsense-workspace') || 'null')
  if (saved?.name) state.workspace = saved
} catch {}

function navigation() {
  return `<aside class="sidebar">
    <div class="brand"><span class="brand-mark">${icon('grid', 15)}</span><span>StatementSense</span></div>
    <nav aria-label="Main navigation">
      <button class="nav-item ${state.page === 'upload' ? 'active' : ''}" data-action="upload">${icon('document', 15)}<span>New analysis</span></button>
      <button class="nav-item ${state.page === 'workspaces' ? 'active' : ''}" data-action="workspaces">${icon('grid', 15)}<span>Workspaces</span></button>
      <button class="nav-item ${state.page === 'billing' ? 'active' : ''}" data-action="billing">${icon('card', 15)}<span>Billing</span></button>
    </nav>
    <button class="nav-item settings ${state.page === 'settings' ? 'active' : ''}" data-action="settings">${icon('settings', 15)}<span>Settings</span></button>
  </aside>`
}

function uploadScreen() {
  return `<section class="upload-screen" aria-labelledby="upload-title">
    <div class="intro"><div class="eyebrow">YOUR FINANCES, MADE CLEAR</div><h1 id="upload-title">Analyse your first statement</h1><p>Upload a bank statement and get the report in a few minutes. No setup needed.</p></div>
    <div class="dropzone" id="dropzone" role="group" aria-label="Upload a PDF statement">
      <div class="upload-icon">${icon('upload', 25)}</div>
      <strong>Drop your statement PDF here</strong><span class="or">or</span>
      <button class="primary-button" data-action="choose">Choose file</button>
      <input id="file-input" type="file" accept=".pdf,application/pdf" hidden />
    </div>
    ${state.error ? `<p class="error" role="alert">${escapeHtml(state.error)}</p>` : ''}
    <div class="under-upload">Handling many customers? Keep their statements together.<br><button class="text-link" data-action="create">Create a workspace</button></div>
  </section>`
}

function workspaceScreen() {
  const name = state.workspace?.name || 'My workspace'
  return `<section class="workspace-screen" aria-labelledby="workspace-title">
    <div class="workspace-heading"><div><div class="eyebrow">WORKSPACE</div><h1 id="workspace-title">${escapeHtml(name)}</h1><p>Keep your statements and reports together in one place.</p></div><button class="outline-button" data-action="create">+ New workspace</button></div>
    <div class="workspace-grid"><div class="panel statement-panel"><div class="panel-heading"><h2>Statements</h2><span class="count">${state.file ? '1 file' : '0 files'}</span></div>
      ${state.file ? `<div class="file-row"><span class="file-icon">${icon('file', 22)}</span><div class="file-info"><strong>${escapeHtml(state.file.name)}</strong><span>${formatSize(state.file.size)} · PDF statement</span></div><span class="status">Ready to upload</span><button class="icon-button" data-action="remove" aria-label="Remove file">${icon('close', 16)}</button></div>` : `<div class="empty-state">${icon('document', 25)}<strong>No statements yet</strong><span>Choose a PDF to begin your first analysis.</span></div>`}
      <div class="panel-footer"><button class="primary-button" data-action="choose">${icon('upload', 16)} ${state.file ? 'Choose another PDF' : 'Choose PDF'}</button><input id="file-input" type="file" accept=".pdf,application/pdf" hidden /></div>
    </div><div class="panel next-panel"><div class="panel-heading"><h2>Your report</h2></div><div class="report-empty"><div class="report-symbol">${icon('grid', 25)}</div><strong>Insights are on their way</strong><p>Your report will appear here once statement analysis is connected.</p></div></div></div>
    ${state.error ? `<p class="error" role="alert">${escapeHtml(state.error)}</p>` : ''}
    <p class="privacy-note">Once connected, uploaded statements will be removed after 24 hours and reports after 30 days.</p>
  </section>`
}

function placeholderScreen() {
  const title = state.page === 'billing' ? 'Billing' : 'Settings'
  return `<section class="placeholder-screen"><div class="eyebrow">STATEMENTSENSE</div><h1>${title}</h1><p>This section is being prepared.</p><button class="outline-button" data-action="upload">Back to new analysis ${icon('arrow', 15)}</button></section>`
}

function createDialog() {
  return `<div class="dialog-backdrop" id="dialog-backdrop"><div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><button class="dialog-close icon-button" data-action="close" aria-label="Close">${icon('close', 18)}</button><div class="eyebrow">STAY ORGANISED</div><h2 id="dialog-title">Create a workspace</h2><p>Group statements and reports for one customer or purpose.</p><form id="workspace-form"><label for="workspace-name">Workspace name</label><input id="workspace-name" name="name" maxlength="60" required placeholder="e.g. Personal finances" value="${escapeHtml(state.workspace?.name || '')}" /><div class="dialog-actions"><button type="button" class="outline-button" data-action="close">Cancel</button><button type="submit" class="primary-button">Create workspace</button></div></form></div></div>`
}

function render(dialog = false) {
  app.innerHTML = `<div class="app-shell">${navigation()}<main class="main"><header class="topbar"><span class="mobile-brand">StatementSense</span><span class="credit">0 credits <span class="dot">·</span> <button data-action="billing">Buy credits</button></span></header>${state.page === 'upload' ? uploadScreen() : state.page === 'workspaces' ? workspaceScreen() : placeholderScreen()}</main></div>${dialog ? createDialog() : ''}`
  if (dialog) document.querySelector('#workspace-name').focus()
}

function formatSize(bytes) { return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB` }
function chooseFile(file) {
  if (!file) return
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) { state.error = 'Choose a PDF statement to continue.'; render(); return }
  state.file = file
  state.error = ''
  if (!state.workspace) state.workspace = { name: 'My workspace' }
  state.page = 'workspaces'
  render()
}

app.addEventListener('click', (event) => {
  const action = event.target.closest('[data-action]')?.dataset.action
  if (!action) return
  if (action === 'choose') { document.querySelector('#file-input')?.click(); return }
  if (action === 'create') { render(true); return }
  if (action === 'close') { render(); return }
  if (action === 'remove') { state.file = null; render(); return }
  state.page = action
  state.error = ''
  render()
})
app.addEventListener('change', (event) => { if (event.target.id === 'file-input') chooseFile(event.target.files?.[0]) })
app.addEventListener('submit', (event) => {
  if (event.target.id !== 'workspace-form') return
  event.preventDefault()
  const name = new FormData(event.target).get('name')?.trim()
  if (!name) return
  state.workspace = { name }
  localStorage.setItem('statementsense-workspace', JSON.stringify(state.workspace))
  state.page = 'workspaces'
  render()
})
app.addEventListener('dragover', (event) => { if (event.target.closest('#dropzone')) { event.preventDefault(); event.target.closest('#dropzone').classList.add('dragging') } })
app.addEventListener('dragleave', (event) => { event.target.closest('#dropzone')?.classList.remove('dragging') })
app.addEventListener('drop', (event) => { const zone = event.target.closest('#dropzone'); if (zone) { event.preventDefault(); chooseFile(event.dataTransfer.files?.[0]) } })
render()
