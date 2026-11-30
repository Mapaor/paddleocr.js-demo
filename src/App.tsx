import { useEffect, useRef, useState } from 'react'
import { PaddleOCR } from '@paddleocr/paddleocr-js'
import type { OcrResult } from '@paddleocr/paddleocr-js'
import './App.css'

type OcrEngine = Awaited<ReturnType<typeof PaddleOCR.create>>

const wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web/dist/'

function App() {
  const engine = useRef<OcrEngine | null>(null)
  const runId = useRef(0)
  const [image, setImage] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [result, setResult] = useState<OcrResult | null>(null)
  const [status, setStatus] = useState('Loading OCR engine...')
  const [isReady, setIsReady] = useState(false)
  const [isRunning, setIsRunning] = useState(false)
  const [copied, setCopied] = useState(false)
  const recognizedText = result?.items.map((item) => item.text).join('\n') ?? ''

  useEffect(() => {
    let active = true

    void PaddleOCR.create({
      worker: false,
      textDetectionModelName: 'PP-OCRv5_mobile_det',
      textRecognitionModelName: 'PP-OCRv5_mobile_rec',
      ortOptions: {
        backend: 'wasm',
        wasmPaths,
        numThreads: 1,
        simd: true,
      },
    })
      .then((ocr) => {
        if (!active) {
          void ocr.dispose()
          return
        }
        engine.current = ocr
        setIsReady(true)
        setStatus('Ready. Choose, drop, or paste an image to begin.')
      })
      .catch((error: unknown) => {
        setStatus(`Could not load OCR: ${error instanceof Error ? error.message : String(error)}`)
      })

    return () => {
      active = false
      if (engine.current) void engine.current.dispose()
    }
  }, [])

  useEffect(() => {
    if (image && isReady) void runOcr(image)
  }, [image, isReady])

  useEffect(() => {
    function handlePaste(event: ClipboardEvent) {
      const file = Array.from(event.clipboardData?.items ?? [])
        .find((item) => item.type.startsWith('image/'))
        ?.getAsFile()

      if (file) {
        event.preventDefault()
        selectImage(file)
      }
    }

    window.addEventListener('paste', handlePaste)
    return () => window.removeEventListener('paste', handlePaste)
  })

  function selectImage(file: File | undefined) {
    if (!file) return
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setImage(file)
    setPreviewUrl(URL.createObjectURL(file))
    setResult(null)
    setStatus(isReady ? 'Image selected. Recognizing text...' : 'Image selected. OCR will start when the engine is ready...')
  }

  async function runOcr(sourceImage: File | null = image) {
    if (!engine.current || !sourceImage) return
    const currentRun = ++runId.current
    setIsRunning(true)
    setStatus('Recognizing text...')
    try {
      const [nextResult] = await engine.current.predict(sourceImage)
      if (currentRun !== runId.current) return
      setResult(nextResult)
      setStatus(`Done. Found ${nextResult.items.length} text line${nextResult.items.length === 1 ? '' : 's'}.`)
    } catch (error: unknown) {
      if (currentRun !== runId.current) return
      setStatus(`OCR failed: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      if (currentRun === runId.current) setIsRunning(false)
    }
  }

  async function copyText() {
    if (!recognizedText) return
    try {
      await navigator.clipboard.writeText(recognizedText)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setStatus('Could not copy text. Select it and copy manually.')
    }
  }

  return (
    <main className="app">
      <header className="hero">
        <p className="eyebrow">PADDLEOCR.JS</p>
        <h1>Read text from any image.</h1>
        <p className="subtitle">A tiny browser OCR demo powered by PaddleOCR and WebAssembly.</p>
      </header>

      <section className="workspace">
        <div className="controls">
          <label className="upload" onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
            event.preventDefault()
            selectImage(event.dataTransfer.files[0])
          }}>
            <span>{image ? image.name : 'Choose, drop, or paste an image (Ctrl+V)'}</span>
            <input type="file" accept="image/*" onChange={(event) => selectImage(event.target.files?.[0])} />
          </label>
          <button type="button" onClick={() => void runOcr()} disabled={!isReady || !image || isRunning}>
            {isRunning ? 'Reading...' : 'Run OCR'}
          </button>
        </div>

        <p className="status" role="status">{status}</p>

        <div className="results">
          <div className="preview">
            {previewUrl ? <img src={previewUrl} alt="Selected document" /> : <div className="empty">Your image preview will appear here.</div>}
          </div>
          <div className="recognized">
            <div className="section-heading">
              <span>Recognized text</span>
              <div className="heading-actions">
                {result && <small>{result.metrics.totalMs.toFixed(0)} ms</small>}
                <button className="copy-button" type="button" onClick={() => void copyText()} disabled={!recognizedText}>
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
            {result ? (
              result.items.length ? (
                <textarea className="recognized-text" aria-label="Recognized text" readOnly value={recognizedText} />
              ) : <p className="empty">No text was found.</p>
            ) : <p className="empty">OCR results will appear here automatically.</p>}
          </div>
        </div>
      </section>
    </main>
  )
}

export default App
