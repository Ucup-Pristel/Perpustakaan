/**
 * Antrean review admin (Fase 6): periksa sampul, metadata, lisensi, sumber,
 * lalu setujui atau tolak, satu per satu atau sekaligus.
 */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, ExternalLink, Loader2, Pencil, X } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { apiFetch } from '../lib/api'
import { licenseLabel } from '../lib/licenses'
import { useSubFields } from '../lib/useSubFields'
import BookMetaFields from '../components/BookMetaFields'

const TABS = [
  { status: 'pending', label: 'Menunggu' },
  { status: 'approved', label: 'Disetujui' },
  { status: 'rejected', label: 'Ditolak' },
]
const EDITABLE = ['kind', 'title', 'author', 'description', 'sub_field_id', 'language', 'license', 'source_name', 'source_url', 'doi', 'publication']

export default function AdminReview() {
  const { token } = useAuth()
  const [status, setStatus] = useState('pending')
  const [rows, setRows] = useState(null)
  const [total, setTotal] = useState(0)
  const [selected, setSelected] = useState(() => new Set())
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)
  const [editing, setEditing] = useState(null) // { id, form }
  const subFields = useSubFields()

  async function load(nextStatus = status) {
    setRows(null)
    setSelected(new Set())
    try {
      const json = await apiFetch(`/api/submissions/queue?status=${nextStatus}`, { token })
      setRows(json.data || [])
      setTotal(json.meta?.total ?? 0)
    } catch (err) {
      setRows([])
      setMessage({ type: 'err', text: err.message })
    }
  }
  useEffect(() => { load(status) }, [status]) // eslint-disable-line react-hooks/exhaustive-deps

  function toggle(id) {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }

  async function review(action, ids) {
    if (!ids.length) return
    if (action === 'reject' && !window.confirm(`Tolak ${ids.length} kiriman? File-nya akan dihapus dari penyimpanan.`)) return
    setBusy(true)
    setMessage(null)
    try {
      const json = await apiFetch('/api/submissions/review', {
        method: 'POST', token, body: JSON.stringify({ ids, action, note: note.trim() || undefined }),
      })
      const skipped = json.data?.skipped || []
      setMessage({
        type: skipped.length ? 'err' : 'ok',
        text: json.message + (skipped.length ? `. Dilewati: ${skipped.map(s => `#${s.id} (${s.reason})`).join(', ')}` : ''),
      })
      setNote('')
      load()
    } catch (err) {
      setMessage({ type: 'err', text: err.message })
    } finally {
      setBusy(false)
    }
  }

  async function saveEdit() {
    setBusy(true)
    try {
      const body = Object.fromEntries(EDITABLE.map(k => [k, editing.form[k] ?? '']))
      await apiFetch(`/api/submissions/${editing.id}`, { method: 'PATCH', token, body: JSON.stringify(body) })
      setEditing(null)
      load()
    } catch (err) {
      setMessage({ type: 'err', text: err.message })
    } finally {
      setBusy(false)
    }
  }

  const pending = status === 'pending'
  const allSelected = rows?.length > 0 && rows.every(r => selected.has(r.id))

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-amber-900">Antrean Review</h1>
          <p className="mt-0.5 text-sm text-amber-700">Kiriman Community tampil di Perpustakaan setelah disetujui.</p>
        </div>
        <Link to="/admin" className="text-xs text-amber-700 hover:underline">← Admin Backoffice</Link>
      </div>

      <div className="flex gap-2" role="tablist">
        {TABS.map(tab => (
          <button key={tab.status} type="button" role="tab" aria-selected={status === tab.status} onClick={() => setStatus(tab.status)}
            className={`rounded-full px-4 py-1.5 text-sm font-semibold ${status === tab.status ? 'bg-amber-700 text-white' : 'bg-amber-50 text-amber-800 hover:bg-amber-100'}`}>
            {tab.label}{status === tab.status && rows ? ` (${total})` : ''}
          </button>
        ))}
      </div>

      {message && (
        <p role={message.type === 'err' ? 'alert' : 'status'} className={`rounded-xl px-4 py-3 text-sm font-semibold ${message.type === 'ok' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>{message.text}</p>
      )}

      {pending && rows?.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-100 bg-white p-4 shadow-sm">
          <label className="flex items-center gap-2 text-sm font-semibold text-amber-900">
            <input type="checkbox" checked={allSelected} onChange={() => setSelected(allSelected ? new Set() : new Set(rows.map(r => r.id)))} />
            Pilih semua
          </label>
          <input value={note} onChange={e => setNote(e.target.value)} placeholder="Catatan untuk pengirim (opsional)" className="field min-w-[14rem] flex-1" />
          <button type="button" disabled={busy || !selected.size} onClick={() => review('approve', [...selected])} className="flex items-center gap-1.5 rounded-xl bg-green-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            <Check className="h-4 w-4" /> Setujui ({selected.size})
          </button>
          <button type="button" disabled={busy || !selected.size} onClick={() => review('reject', [...selected])} className="flex items-center gap-1.5 rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            <X className="h-4 w-4" /> Tolak ({selected.size})
          </button>
        </div>
      )}

      {rows === null ? (
        <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-amber-600" /></div>
      ) : rows.length === 0 ? (
        <p className="py-10 text-center text-sm text-gray-500">Tidak ada kiriman di sini.</p>
      ) : (
        <ul className="space-y-3">
          {rows.map(row => (
            <li key={row.id} className="rounded-2xl border border-amber-100 bg-white p-4 shadow-sm">
              {editing?.id === row.id ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <BookMetaFields form={editing.form} subFields={subFields} requireLicense onChange={(key, value) => setEditing(prev => ({ ...prev, form: { ...prev.form, [key]: value } }))} />
                  <div className="flex justify-end gap-2 sm:col-span-2">
                    <button type="button" onClick={() => setEditing(null)} className="rounded-xl px-4 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-50">Batal</button>
                    <button type="button" disabled={busy} onClick={saveEdit} className="rounded-xl bg-amber-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Simpan</button>
                  </div>
                </div>
              ) : (
                <div className="flex gap-4">
                  {pending && (
                    <input type="checkbox" className="mt-1" checked={selected.has(row.id)} onChange={() => toggle(row.id)} aria-label={`Pilih ${row.title}`} />
                  )}
                  {row.cover_url
                    ? <img src={row.cover_url} alt="" className="h-28 w-20 shrink-0 rounded-lg border border-amber-100 object-cover" />
                    : <div className="flex h-28 w-20 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-xs text-amber-400">Tanpa sampul</div>}
                  <div className="min-w-0 flex-1 space-y-1 text-sm">
                    <p className="font-semibold text-amber-900">
                      {row.title} <span className="font-normal text-gray-500">#{row.id}</span>
                      <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-800">{row.kind === 'journal' ? 'Jurnal' : 'Buku'} · {row.content_type === 'epub' ? 'EPUB' : 'PDF'}</span>
                    </p>
                    {row.kind === 'journal' && (row.publication || row.doi) && (
                      <p className="text-gray-600">{row.publication}{row.publication && row.doi ? ' · ' : ''}{row.doi && <>DOI {row.doi}</>}</p>
                    )}
                    <p className="text-gray-600">{row.author || 'Penulis tidak diisi'} · {row.sub_field_name || 'Tanpa kategori'} · {row.language === 'en' ? 'English' : 'Indonesia'}</p>
                    <p><span className="font-semibold text-amber-800">Lisensi:</span> {licenseLabel(row.license) || '—'}</p>
                    <p>
                      <span className="font-semibold text-amber-800">Sumber:</span> {row.source_name || '—'}
                      {row.source_url && <a href={row.source_url} target="_blank" rel="noreferrer noopener" className="ml-2 inline-flex items-center gap-1 text-amber-700 hover:underline">buka <ExternalLink className="h-3 w-3" /></a>}
                    </p>
                    {row.description && <p className="line-clamp-2 text-gray-600">{row.description}</p>}
                    <p className="text-xs text-gray-500">Dikirim oleh {row.submitter_name || row.submitter_email || 'akun terhapus'}{row.review_note ? ` · Catatan: ${row.review_note}` : ''}</p>
                  </div>
                  <div className="flex shrink-0 flex-col gap-2">
                    {row.status !== 'rejected' && (
                      <a href={row.file_url} target="_blank" rel="noreferrer noopener" className="rounded-lg px-3 py-1.5 text-center text-xs font-semibold text-amber-800 hover:bg-amber-50">Lihat file</a>
                    )}
                    {row.content_id && <Link to={`/read/${row.content_id}`} className="rounded-lg px-3 py-1.5 text-center text-xs font-semibold text-amber-800 hover:bg-amber-50">Buka di Reader</Link>}
                    {pending && (
                      <>
                        <button type="button" onClick={() => setEditing({ id: row.id, form: { ...row, sub_field_id: row.sub_field_id ?? '' } })} className="flex items-center justify-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-50"><Pencil className="h-3 w-3" /> Edit</button>
                        <button type="button" disabled={busy} onClick={() => review('approve', [row.id])} className="rounded-lg bg-green-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Setujui</button>
                        <button type="button" disabled={busy} onClick={() => review('reject', [row.id])} className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Tolak</button>
                      </>
                    )}
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
