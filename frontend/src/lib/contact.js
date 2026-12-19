// Kontak dan identitas resmi Edulib. Satu sumber untuk footer, halaman Tentang,
// Institusi, dan halaman legal. Hanya data nyata: jangan tambah klaim di sini.
export const CONTACT = {
  email: 'rasyidaulia@edulib.id',
  phone: '+62 813 8565 5971',
  phoneHref: 'tel:+6281385655971',
  address: 'Jl. Tapir Raya No.30 N-1',
  locality: 'Jayamukti, Kec. Cikarang Pusat',
  region: 'Kabupaten Bekasi, Jawa Barat',
  postalCode: '17530',
  country: 'Indonesia',
  website: 'https://edulib.id',
}

export const FULL_ADDRESS = `${CONTACT.address}, ${CONTACT.locality}, ${CONTACT.region} ${CONTACT.postalCode}, ${CONTACT.country}`

// Tahun Edulib mulai dibangun (commit pertama repositori: September 2026).
export const FOUNDED = { year: 2026, month: { id: 'September 2026', en: 'September 2026' } }

export const FOUNDER = {
  name: 'Rasyid Aulia',
  role: { id: 'Founder & pengembang', en: 'Founder & developer' },
  linkedin: 'https://www.linkedin.com/in/rasyid-aulia/',
  photo: '/founder.jpg',
  bio: {
    id: 'Memulai Edulib pada 2026 karena ingin bacaan berkualitas bisa dijangkau siapa saja. Membangun Edulib sendiri dari nol: produk, desain, backend, sampai infrastruktur.',
    en: 'Started Edulib in 2026 to make quality reading reachable for everyone. Builds Edulib end to end: product, design, backend and infrastructure.',
  },
}
