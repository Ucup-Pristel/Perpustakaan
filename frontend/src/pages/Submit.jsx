/**
 * Kirim buku (role Community dan admin). Kiriman masuk antrean review admin
 * dan baru tampil di Perpustakaan setelah disetujui.
 */
import { useEffect, useRef, useState } from 'react'
import { Loader2, Send } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { apiFetch } from '../lib/api'
import { BOOK_FILE_ACCEPT, bookFileField } from '../lib/bookFile'
import { licenseLabel } from '../lib/licenses'
import { useSubFields } from '../lib/useSubFields'
import BookMetaFields from '../components/BookMetaFields'

const INIT = { kind: 'book', title: '', author: '', description: '', sub_field_id: '', language: 'id', license: '', source_name: '', source_url: '', doi: '', publication: '' }
const STATUS = {
  pending: { label: 'Menunggu review', className: 'bg-amber-100 text-amber-800' },
  approved: { label: 'Disetujui', className: 'bg-green-100 text-green-800' },
  rejected: { label: 'Ditolak', className: 'bg-red-100 text-red-700' },
}
const fileInputClass = 'block w-full text-sm text-amber-900 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-amber-100 file:text-amber-800 hover:file:bg-amber-200 cursor-pointer'

export default function Submit() {
  const { token } = useAuth()
  const pdfRef = useRef(null)
  const coverRef = useRef(null)
  const [form, setForm] = useState(INIT)
  const [pdfFile, setPdfFile] = useState(null)
  const [coverFile, setCoverFile] = useState(null)
  const [sending, setSending] = useState(false)
  const [message, setMessage] = useState(null)
  const [mine, setMine] = useState(null)
  const subFields = useSubFields(err => setMessage({ type: 'err', text: `Gagal memuat sub-bidang: ${err.message}` }))

  async function loadMine() {
    try {
      const json = await apiFetch('/api/submissions/mine', { token })
      setMine(json.data || [])
    } catch (err) {
      setMine([])
      setMessage({ type: 'err', text: err.message })
    }
  }
  useEffect(() => { loadMine() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function handleSubmit(e) {
    e.preventDefault()
    setMessage(null)
    if (!pdfFile) return setMessage({ type: 'err', text: 'Pilih file PDF atau EPUB.' })
    if (!form.title.trim()) return setMessage({ type: 'err', text: 'Judul diperlukan.' })
    if (!form.license) return setMessage({ type: 'err', text: 'Pilih lisensi. Hanya buku yang legal dibagikan yang bisa diterima.' })

    const fd = new FormData()
    fd.append(bookFileField(pdfFile), pdfFile)
    if (coverFile) fd.append('cover', coverFile)
    Object.entries(form).forEach(([k, v]) => { if (v) fd.append(k, v) })
    setSending(true)
    try {
      await apiFetch('/api/submissions', { method: 'POST', token, body: fd })
      setMessage({ type: 'ok', text: 'Terkirim. Buku akan tampil setelah disetujui admin.' })
      setForm(INIT)
      setPdfFile(null); if (pdfRef.current) pdfRef.current.value = ''
      setCoverFile(null); if (coverRef.current) coverRef.current.value = ''
      loadMine()
    } catch (err) {
      setMessage({ type: 'err', text: err.message || 'Gagal mengirim.' })
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-8">
      <div>
        <h1 className="text-2xl font-bold text-amber-900">Kirim Buku</h1>
        <p className="mt-1 text-sm text-amber-700">
          Hanya buku berlisensi terbuka, domain publik, atau dengan izin tertulis pemegang hak. Semua kiriman direview admin dulu.
        </p>
      </div>

      {message && (
        <p role={message.type === 'err' ? 'alert' : 'status'} className={`rounded-xl px-4 py-3 text-sm font-semibold ${message.type === 'ok' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
          {message.text}
        </p>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 rounded-2xl border border-amber-100 bg-white p-6 shadow-sm sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-semibold text-amber-800">File PDF / EPUB <span className="text-red-500">*</span></label>
          <input ref={pdfRef} type="file" accept={BOOK_FILE_ACCEPT} onChange={e => setPdfFile(e.target.files[0] || null)} className={fileInputClass} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-amber-800">Sampul <span className="font-normal text-gray-400">(opsional, JPG/PNG)</span></label>
          <input ref={coverRef} type="file" accept="image/jpeg,image/png" onChange={e => setCoverFile(e.target.files[0] || null)} className={fileInputClass} />
        </div>
        <BookMetaFields form={form} subFields={subFields} requireLicense onChange={(key, value) => setForm(prev => ({ ...prev, [key]: value }))} />
        <div className="flex justify-end sm:col-span-2">
          <button type="submit" disabled={sending} className="flex items-center gap-2 rounded-xl bg-amber-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-amber-600 disabled:opacity-60">
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            {sending ? 'Mengirim…' : 'Kirim ke antrean review'}
          </button>
        </div>
      </form>

      <section className="rounded-2xl border border-amber-100 bg-white p-6 shadow-sm">
        <h2 className="mb-4 text-lg font-bold text-amber-900">Kiriman saya</h2>
        {mine === null ? (
          <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-amber-600" /></div>
        ) : mine.length === 0 ? (
          <p className="py-4 text-center text-sm text-gray-500">Belum ada kiriman.</p>
        ) : (
          <ul className="divide-y divide-amber-50">
            {mine.map(s => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="font-semibold text-amber-900">{s.title}</span>
                  {s.author && <span className="text-gray-500"> · {s.author}</span>}
                  <span className="block text-xs text-gray-500">{licenseLabel(s.license)}</span>
                  {s.review_note && <span className="block text-xs text-red-700">Catatan admin: {s.review_note}</span>}
                </span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS[s.status]?.className || ''}`}>{STATUS[s.status]?.label || s.status}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
