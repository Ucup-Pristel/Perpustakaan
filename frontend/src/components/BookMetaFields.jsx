import { LICENSES } from '../lib/licenses'

/**
 * Field metadata buku yang sama untuk upload admin, kiriman Community, dan
 * edit di antrean review. `form` + `onChange(key, value)`.
 */
export default function BookMetaFields({ form, onChange, subFields, requireLicense = false }) {
  const set = key => e => onChange(key, e.target.value)
  const label = 'block text-xs font-semibold text-amber-800 mb-1'
  return (
    <>
      <div>
        <label className={label}>Judul <span className="text-red-500">*</span></label>
        <input value={form.title} onChange={set('title')} placeholder="Judul buku" className="field" />
      </div>
      <div>
        <label className={label}>Penulis</label>
        <input value={form.author || ''} onChange={set('author')} placeholder="Nama penulis" className="field" />
      </div>
      <div className="sm:col-span-2">
        <label className={label}>Deskripsi</label>
        <textarea value={form.description || ''} onChange={set('description')} rows={3} placeholder="Deskripsi singkat" className="field resize-none" />
      </div>
      <div>
        <label className={label}>Bidang / Sub-bidang</label>
        <select value={form.sub_field_id || ''} onChange={set('sub_field_id')} className="field">
          <option value="">{subFields.length ? '— Pilih Sub-bidang —' : '— Memuat sub-bidang… —'}</option>
          {subFields.map(sf => <option key={sf.id} value={sf.id}>{sf.field_name} → {sf.name}</option>)}
        </select>
      </div>
      <div>
        <label className={label}>Bahasa</label>
        <select value={form.language || 'id'} onChange={set('language')} className="field">
          <option value="id">Indonesia</option>
          <option value="en">English</option>
        </select>
      </div>
      <div>
        <label className={label}>Lisensi {requireLicense && <span className="text-red-500">*</span>}</label>
        <select value={form.license || ''} onChange={set('license')} className="field">
          <option value="">— Pilih lisensi —</option>
          {LICENSES.map(l => <option key={l.code} value={l.code}>{l.label}</option>)}
        </select>
      </div>
      <div>
        <label className={label}>Nama sumber</label>
        <input value={form.source_name || ''} onChange={set('source_name')} placeholder="mis. Project Gutenberg" className="field" />
      </div>
      <div className="sm:col-span-2">
        <label className={label}>URL sumber</label>
        <input type="url" value={form.source_url || ''} onChange={set('source_url')} placeholder="https://…" className="field" />
      </div>
    </>
  )
}
