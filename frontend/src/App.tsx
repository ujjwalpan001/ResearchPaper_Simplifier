import { useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import About from './components/About'
import ThreeBackground from './components/ThreeBackground'

const API_BASE = (import.meta as any).env?.VITE_API_BASE ?? 'http://127.0.0.1:8000'

type Tab = 'home' | 'about'
type FileMode = 'text' | 'pdf_docx'

const panelVariants = {
  hidden: { opacity: 0, y: 28, rotateX: 6 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    rotateX: 0,
    transition: { duration: 0.55, ease: 'easeOut' as const, delay: i * 0.10 },
  }),
}

const tabVariants = {
  hidden:  { opacity: 0, y: 14 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: 'easeOut' as const } },
  exit:    { opacity: 0, y: -10, transition: { duration: 0.22 } },
}

export default function App() {
  const [tab, setTab] = useState<Tab>('home')
  const [text, setText] = useState('')
  const [simplified, setSimplified] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fileMode, setFileMode] = useState<FileMode>('text')
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null)
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null)
  const [progress, setProgress] = useState<string>('')

  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const canSimplify = useMemo(
    () => !loading && (text.trim().length >= 20 || pendingFile !== null),
    [text, loading, pendingFile]
  )

  async function handleSimplify() {
    if (pendingFile) await simplifyFile(pendingFile)
    else await simplifyText()
  }

  async function simplifyText() {
    setError(null); setLoading(true); setSimplified(''); setPdfBlob(null)
    setProgress('Simplifying text paragraph by paragraph…')
    try {
      const res = await fetch(`${API_BASE}/simplify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      })
      const raw = await res.text()
      if (!res.ok) throw new Error(`Request failed: ${res.status} ${raw.slice(0, 200)}`)
      const data = JSON.parse(raw)
      setSimplified(data.simplified ?? '')
      setFileMode('text')
    } catch (e: any) {
      setError(e?.message ?? 'Failed to simplify')
    } finally { setLoading(false); setProgress('') }
  }

  async function simplifyFile(file: File) {
    const isPdfOrDocx = file.name.endsWith('.pdf') || file.name.endsWith('.docx')
    setError(null); setLoading(true); setSimplified(''); setPdfBlob(null)
    if (isPdfOrDocx) {
      setFileMode('pdf_docx')
      setProgress(`Extracting & simplifying ${file.name.endsWith('.pdf') ? 'PDF' : 'DOCX'} paragraph by paragraph…`)
      try {
        const fd = new FormData(); fd.append('file', file)
        const res = await fetch(`${API_BASE}/simplify-file-pdf`, { method: 'POST', body: fd })
        if (!res.ok) {
          const errText = await res.text()
          throw new Error(`Upload failed: ${res.status} ${errText.slice(0, 200)}`)
        }
        const blob = await res.blob()
        setPdfBlob(blob); setSimplified('__PDF_READY__')
      } catch (e: any) {
        setError(e?.message ?? 'Failed to simplify')
      } finally { setLoading(false); setProgress('') }
    } else {
      setFileMode('text')
      setProgress('Extracting and simplifying text…')
      try {
        const fd = new FormData(); fd.append('file', file)
        const res = await fetch(`${API_BASE}/simplify-file`, { method: 'POST', body: fd })
        const raw = await res.text()
        if (!res.ok) throw new Error(`Upload failed: ${res.status} ${raw.slice(0, 200)}`)
        const data = JSON.parse(raw)
        setSimplified(data.simplified ?? '')
      } catch (e: any) {
        setError(e?.message ?? 'Failed to simplify')
      } finally { setLoading(false); setProgress('') }
    }
  }

  function onFileSelected(file: File) {
    setPendingFile(file); setUploadedFileName(file.name)
    setSimplified(''); setPdfBlob(null); setError(null)
    const isPdfOrDocx = file.name.endsWith('.pdf') || file.name.endsWith('.docx')
    setFileMode(isPdfOrDocx ? 'pdf_docx' : 'text')
  }

  function downloadPdf() {
    if (!pdfBlob) return
    const url = URL.createObjectURL(pdfBlob)
    const a = document.createElement('a')
    a.href = url
    a.download = `simplified_${uploadedFileName?.replace(/\.[^.]+$/, '') ?? 'document'}.pdf`
    a.click(); URL.revokeObjectURL(url)
  }

  function downloadTxt() {
    const blob = new Blob([simplified], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = 'simplified.txt'; a.click(); URL.revokeObjectURL(url)
  }

  function handleReset() {
    setText(''); setSimplified(''); setError(null); setPdfBlob(null)
    setPendingFile(null); setUploadedFileName(null); setProgress(''); setFileMode('text')
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  return (
    <div className="app">
      {/* ── Three.js 3D canvas ── */}
      <ThreeBackground />

      {/* ── CSS ambient layer ── */}
      <div className="bg" />

      {/* ── Header ── */}
      <motion.header
        className="header"
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.23, 1, 0.32, 1] }}
      >
        <div className="brand">
          <div className="logo" aria-hidden />
          <div>
            <div className="brandTitle">Research Paper Simplifier</div>
            <div className="brandSubtitle">Flan-T5 · WikiLarge fine-tune · AI-Powered</div>
          </div>
        </div>

        <nav className="nav">
          <motion.button
            className={tab === 'home' ? 'navBtn active' : 'navBtn'}
            onClick={() => setTab('home')}
            whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}
          >
            🏠 Home
          </motion.button>
          <motion.button
            className={tab === 'about' ? 'navBtn active' : 'navBtn'}
            onClick={() => setTab('about')}
            whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}
          >
            📊 About / Model
          </motion.button>
          <motion.a
            className="navBtn ghost"
            href="https://arxiv.org" target="_blank" rel="noreferrer"
            whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}
          >
            📄 Paper ↗
          </motion.a>
        </nav>
      </motion.header>

      {/* ── Main ── */}
      <main className="main">
        <AnimatePresence mode="wait">
          {tab === 'about' ? (
            <motion.div key="about" variants={tabVariants} initial="hidden" animate="visible" exit="exit">
              <About />
            </motion.div>
          ) : (
            <motion.div key="home" variants={tabVariants} initial="hidden" animate="visible" exit="exit"
              style={{ width: '100%' }}>
              <section className="stage">
                <div className="shine" />

                {/* ══ LEFT PANEL ══ */}
                <motion.div
                  className="panel left"
                  variants={panelVariants}
                  initial="hidden"
                  animate="visible"
                  custom={0}
                  style={{ transformStyle: 'preserve-3d' }}
                >
                  <div className="panelHeader">
                    <h2>✦ Upload / Paste</h2>
                    <p>Drop a <strong>.pdf</strong>, <strong>.docx</strong>, or <strong>.txt</strong> — or paste text directly below.</p>
                  </div>

                  <div className="formatBadges">
                    <motion.span className="badge pdf" whileHover={{ scale: 1.08, y: -1 }}>PDF</motion.span>
                    <motion.span className="badge docx" whileHover={{ scale: 1.08, y: -1 }}>DOCX</motion.span>
                    <motion.span className="badge txt" whileHover={{ scale: 1.08, y: -1 }}>TXT</motion.span>
                  </div>

                  <div className="uploadRow">
                    <input
                      ref={fileInputRef}
                      className="file"
                      type="file"
                      id="fileInput"
                      accept=".pdf,.docx,.txt,.md"
                      onChange={(e) => { const f = e.target.files?.[0]; if (f) onFileSelected(f) }}
                    />
                    <motion.button
                      className="btn subtle"
                      type="button"
                      whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}
                      onClick={() => {
                        if (fileInputRef.current) fileInputRef.current.value = ''
                        setPendingFile(null); setUploadedFileName(null)
                        setPdfBlob(null); setSimplified(''); setFileMode('text')
                      }}
                    >
                      Clear file
                    </motion.button>
                  </div>

                  <AnimatePresence>
                    {uploadedFileName && (
                      <motion.div
                        className="fileInfo"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.3 }}
                      >
                        <span className="fileIcon">📄</span>
                        <span>{uploadedFileName}</span>
                        {fileMode === 'pdf_docx'
                          ? <span className="pdfBadge">→ PDF output</span>
                          : <span className="txtBadge">→ TXT output</span>}
                        <span className="fileReady">Ready — click Simplify</span>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <div className="sectionDivider">or paste text</div>

                  <textarea
                    className="textarea"
                    value={text}
                    onChange={(e) => {
                      setText(e.target.value)
                      if (pendingFile) {
                        setPendingFile(null); setUploadedFileName(null)
                        if (fileInputRef.current) fileInputRef.current.value = ''
                        setFileMode('text')
                      }
                    }}
                    placeholder={"Paste academic text here (min 20 characters)…\n\nTip: Works great with: Abstract, Introduction, Methods.\n\nOr upload a PDF/DOCX above and click Simplify."}
                    disabled={!!pendingFile}
                  />

                  <div className="actions">
                    <motion.button
                      className="btn"
                      disabled={!canSimplify}
                      onClick={() => void handleSimplify()}
                      whileHover={canSimplify ? { scale: 1.03 } : {}}
                      whileTap={canSimplify ? { scale: 0.97 } : {}}
                    >
                      {loading ? '⏳ Simplifying…' : '⚡ Simplify'}
                    </motion.button>
                    <motion.button
                      className="btn subtle"
                      type="button"
                      onClick={handleReset}
                      whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}
                    >
                      ↺ Reset
                    </motion.button>
                  </div>

                  <AnimatePresence>
                    {error && (
                      <motion.div
                        className="notice error"
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                      >
                        ⚠ {error}
                      </motion.div>
                    )}
                  </AnimatePresence>
                  <div className="notice">API: {API_BASE}</div>
                  <div className="notice">PDF/DOCX → paragraph-wise simplification → downloadable PDF (≥70% content).</div>
                </motion.div>

                {/* ══ RIGHT PANEL ══ */}
                <motion.div
                  className="panel right"
                  variants={panelVariants}
                  initial="hidden"
                  animate="visible"
                  custom={1}
                  style={{ transformStyle: 'preserve-3d' }}
                >
                  <div className="panelHeader">
                    <h2>✦ Simplified Output</h2>
                    <p>
                      {fileMode === 'pdf_docx'
                        ? 'Paragraph-wise simplification — formatted PDF download.'
                        : 'Readable, meaning-preserving simplification.'}
                    </p>
                  </div>

                  <div className={loading ? 'output loading' : 'output'}>
                    <AnimatePresence mode="wait">
                      {loading && progress ? (
                        <motion.div
                          key="progress"
                          className="progressWrap"
                          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                        >
                          <div className="spinner3d" />
                          <div className="progressText">{progress}</div>
                          <div className="progressSub">Processing paragraph by paragraph…</div>
                        </motion.div>
                      ) : simplified === '__PDF_READY__' ? (
                        <motion.div
                          key="pdf"
                          className="pdfReadyWrap"
                          initial={{ opacity: 0, scale: 0.85 }}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ type: 'spring', stiffness: 280, damping: 22 }}
                        >
                          <div className="pdfReadyIcon">📑</div>
                          <div className="pdfReadyTitle">Simplified PDF Ready</div>
                          <div className="pdfReadyDesc">
                            Document simplified paragraph-by-paragraph.<br />
                            Each paragraph retains ≥70% of its original content.
                          </div>
                        </motion.div>
                      ) : simplified ? (
                        <motion.div
                          key="text"
                          className="outputText"
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.35 }}
                        >
                          {simplified}
                        </motion.div>
                      ) : (
                        <motion.div
                          key="placeholder"
                          className="placeholder"
                          initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                        >
                          <div className="pulseLine" />
                          <div className="pulseLine" />
                          <div className="pulseLine short" />
                          <div className="hint">
                            {pendingFile
                              ? `"${uploadedFileName}" selected — click Simplify to begin.`
                              : 'Your simplified text will appear here.'}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  <div className="actions">
                    {fileMode === 'pdf_docx' && pdfBlob ? (
                      <motion.button
                        className="btn pdfBtn"
                        type="button"
                        onClick={downloadPdf}
                        whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.97 }}
                      >
                        ⬇ Download PDF
                      </motion.button>
                    ) : null}

                    {fileMode === 'text' && simplified && simplified !== '__PDF_READY__' ? (
                      <>
                        <motion.button
                          className="btn subtle"
                          type="button"
                          whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}
                          onClick={async () => { await navigator.clipboard.writeText(simplified) }}
                        >
                          📋 Copy
                        </motion.button>
                        <motion.button
                          className="btn subtle"
                          type="button"
                          onClick={downloadTxt}
                          whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}
                        >
                          ⬇ Download TXT
                        </motion.button>
                      </>
                    ) : null}
                  </div>
                </motion.div>
              </section>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* ── Footer ── */}
      <motion.footer
        className="footer"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.6, duration: 0.5 }}
      >
        <span>© 2026 Research Paper Simplifier</span>
        <span className="dot" />
        <span>Powered by Flan-T5 + WikiLarge</span>
        <span className="dot" />
        <span>3D · Glassmorphism · AI</span>
      </motion.footer>
    </div>
  )
}
