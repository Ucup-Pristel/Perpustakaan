import { Link } from 'react-router-dom'
import LegalPage from '../components/legal/LegalPage'
import { CONTACT } from '../lib/contact'

const Ul = ({ children }) => <ul className="list-disc space-y-1.5 pl-5">{children}</ul>
const Mail = () => (
  <a href={`mailto:${CONTACT.email}`} className="font-medium text-clay-deep hover:underline">{CONTACT.email}</a>
)

// Isi kebijakan ini mengikuti data yang benar-benar dikumpulkan kode Edulib
// (backend/routes/auth.js, activity.js, submissions.js, frontend/src/lib/appInsights.js).
// Bila aplikasi mulai mengumpulkan data baru, perbarui halaman ini dan tanggalnya.
const SECTIONS = [
  {
    id: 'pengelola',
    title: 'Siapa kami',
    body: (
      <p>
        Edulib (edulib.id) adalah perpustakaan digital terbuka yang dapat dibaca siapa saja secara gratis. Edulib
        dikelola dari {CONTACT.address}, Indonesia. Untuk semua pertanyaan tentang data pribadi, hubungi <Mail />.
      </p>
    ),
  },
  {
    id: 'data',
    title: 'Data yang kami kumpulkan',
    body: (
      <>
        <p>
          Kamu bisa menjelajah, mencari, dan membaca buku di Edulib tanpa akun. Kami hanya meminta data pribadi saat
          kamu membuat akun atau memakai fitur yang membutuhkannya.
        </p>
        <p><strong>Data akun.</strong></p>
        <Ul>
          <li>Nama lengkap dan alamat email.</li>
          <li>Kata sandi, bila mendaftar dengan email. Kami hanya menyimpan hasil hash (bcrypt), bukan kata sandi aslinya.</li>
          <li>Peran akun (Member, Community, atau Admin) dan tanggal pendaftaran.</li>
        </Ul>
        <p><strong>Data dari Google, bila kamu masuk dengan Google.</strong></p>
        <Ul>
          <li>Nama, alamat email, status verifikasi email, dan ID akun Google kamu (untuk mengenali akun yang sama di login berikutnya).</li>
          <li>
            Kami tidak meminta dan tidak menerima akses ke Gmail, Google Drive, kontak, kalender, atau data Google
            lainnya. Kami juga tidak menyimpan foto profil Google kamu.
          </li>
        </Ul>
        <p><strong>Aktivitas membaca, bila kamu login.</strong></p>
        <Ul>
          <li>Progres membaca: buku yang dibuka, halaman atau posisi terakhir, dan waktu terakhir dibaca (dipakai untuk tombol lanjutkan dan daftar &quot;Baru saja dibaca&quot;).</li>
          <li>Catatan yang kamu tulis saat membaca.</li>
          <li>Buku yang kamu tandai sebagai favorit.</li>
        </Ul>
        <p><strong>Kiriman Community.</strong></p>
        <Ul>
          <li>
            Bila akunmu berperan Community dan mengirim buku, kami menyimpan berkas (PDF atau EPUB), sampul, metadata
            buku (judul, penulis, deskripsi, bahasa, kategori), lisensi, nama dan tautan sumber, serta catatan hasil
            tinjauan admin. Kiriman terhubung dengan akunmu.
          </li>
        </Ul>
        <p><strong>Pemulihan kata sandi.</strong></p>
        <Ul>
          <li>Bila kamu meminta reset kata sandi, kami membuat token sekali pakai yang kedaluwarsa, lalu mengirim tautannya ke emailmu.</li>
        </Ul>
        <p><strong>Data teknis.</strong></p>
        <Ul>
          <li>
            Seperti situs web pada umumnya, server dan jaringan pengiriman kami mencatat alamat IP, jenis peramban,
            waktu, dan alamat halaman yang diminta. Data ini dipakai untuk keamanan (misalnya pembatasan percobaan
            login), mencegah penyalahgunaan, dan memperbaiki gangguan.
          </li>
          <li>
            Kami dapat memakai Microsoft Azure Application Insights untuk mencatat tampilan halaman, kinerja, dan error
            di aplikasi. Sebelum dikirim, parameter di alamat halaman (seperti token reset) dihapus.
          </li>
        </Ul>
      </>
    ),
  },
  {
    id: 'penggunaan',
    title: 'Cara kami memakai data',
    body: (
      <>
        <Ul>
          <li>Membuat dan mengelola akunmu, termasuk login dengan email atau Google.</li>
          <li>Menyimpan progres membaca, catatan, dan favorit supaya bisa kamu lanjutkan dari perangkat mana pun.</li>
          <li>Meninjau, menerbitkan, dan mencantumkan sumber serta lisensi buku kiriman Community.</li>
          <li>Mengirim email yang kamu minta, seperti tautan reset kata sandi.</li>
          <li>Menjaga keamanan layanan, mencegah penyalahgunaan, dan memperbaiki masalah teknis.</li>
        </Ul>
        <p>
          Kami tidak menjual data pribadimu, tidak memakai data untuk iklan, dan tidak menampilkan iklan pihak ketiga.
        </p>
      </>
    ),
  },
  {
    id: 'google',
    title: 'Data pengguna Google',
    body: (
      <p>
        Penggunaan dan pemindahan informasi yang diterima dari Google API oleh Edulib mematuhi{' '}
        <a
          href="https://developers.google.com/terms/api-services-user-data-policy"
          className="font-medium text-clay-deep hover:underline"
          target="_blank"
          rel="noreferrer"
        >
          Google API Services User Data Policy
        </a>
        , termasuk ketentuan Limited Use. Data dari Google (nama, email, ID akun) hanya dipakai untuk login dan
        menampilkan identitas akunmu di Edulib. Data tersebut tidak dibagikan ke pihak lain, tidak dijual, tidak
        dipakai untuk iklan, dan tidak dipakai untuk melatih model kecerdasan buatan.
      </p>
    ),
  },
  {
    id: 'penyimpanan-lokal',
    title: 'Cookie dan penyimpanan di peramban',
    body: (
      <>
        <p>
          Edulib tidak memakai cookie iklan atau pelacak pihak ketiga. Untuk menjaga sesi login, aplikasi menyimpan
          token login dan profil singkat akunmu di localStorage peramban. Aplikasi juga menyimpan preferensi tampilan
          pembaca (misalnya toolbar terbuka atau tertutup). Data ini hilang saat kamu keluar (logout) atau
          membersihkan data situs di peramban.
        </p>
        <p>
          Cloudflare, yang melindungi dan mempercepat situs kami, dapat memasang cookie teknis yang diperlukan untuk
          keamanan. Application Insights, bila aktif, memakai penyimpanan peramban untuk mengelompokkan tampilan
          halaman dalam satu sesi.
        </p>
      </>
    ),
  },
  {
    id: 'pihak-ketiga',
    title: 'Penyedia layanan yang kami pakai',
    body: (
      <>
        <p>Kami memakai penyedia berikut untuk menjalankan Edulib. Mereka memproses data hanya untuk layanan tersebut:</p>
        <Ul>
          <li><strong>Google</strong>: layanan login dengan Google.</li>
          <li><strong>Akamai (Linode)</strong>: server API dan basis data, berlokasi di Singapura.</li>
          <li><strong>Cloudflare</strong>: jaringan pengiriman konten dan perlindungan situs, serta penyimpanan berkas buku dan sampul (Cloudflare R2, media.edulib.id).</li>
          <li><strong>Microsoft Azure</strong>: hosting situs web (Azure Static Web Apps) dan, bila aktif, Application Insights.</li>
          <li><strong>Resend</strong>: pengiriman email reset kata sandi.</li>
        </Ul>
        <p>
          Karena penyedia ini beroperasi secara global, datamu dapat diproses di luar Indonesia, termasuk di Singapura
          dan Amerika Serikat. Kami memilih penyedia yang menerapkan perlindungan keamanan yang memadai.
        </p>
        <p>
          Kami hanya mengungkapkan data pribadi kepada pihak lain bila diwajibkan oleh hukum atau perintah otoritas
          yang berwenang.
        </p>
      </>
    ),
  },
  {
    id: 'publik',
    title: 'Apa yang terlihat publik',
    body: (
      <p>
        Progres membaca, catatan, dan favoritmu bersifat pribadi dan hanya terlihat olehmu. Untuk buku kiriman
        Community yang sudah disetujui, yang tampil publik adalah isi buku dan metadatanya, termasuk penulis, lisensi,
        dan sumber. Email kamu tidak ditampilkan kepada pengguna lain.
      </p>
    ),
  },
  {
    id: 'retensi',
    title: 'Berapa lama data disimpan',
    body: (
      <>
        <Ul>
          <li>Data akun, progres, catatan, dan favorit disimpan selama akunmu aktif.</li>
          <li>Token reset kata sandi kedaluwarsa otomatis dan tidak bisa dipakai ulang.</li>
          <li>Log teknis disimpan dalam jangka waktu terbatas untuk keamanan dan pemecahan masalah, lalu dihapus atau ditimpa.</li>
          <li>
            Saat akunmu dihapus, data akun, progres, catatan, dan favorit ikut dihapus. Buku kiriman yang sudah
            diterbitkan tetap tersedia sesuai lisensinya, tanpa terhubung lagi ke akunmu. Salinan cadangan basis data
            dapat masih memuat datamu sampai cadangan tersebut diganti sesuai jadwal rotasi.
          </li>
        </Ul>
      </>
    ),
  },
  {
    id: 'hak',
    title: 'Hak kamu',
    body: (
      <>
        <p>Sesuai Undang-Undang Nomor 27 Tahun 2022 tentang Pelindungan Data Pribadi, kamu berhak untuk:</p>
        <Ul>
          <li>mendapat informasi tentang data pribadimu dan cara kami memprosesnya;</li>
          <li>mengakses dan meminta salinan data pribadimu;</li>
          <li>memperbaiki data yang tidak akurat;</li>
          <li>meminta penghapusan akun dan data pribadimu;</li>
          <li>menarik persetujuan, misalnya dengan berhenti memakai login Google (kamu juga dapat mencabut akses Edulib di pengaturan Akun Google).</li>
        </Ul>
        <p>
          Kirim permintaan dari alamat email akunmu ke <Mail />. Kami akan menanggapi paling lambat dalam 3 x 24 jam
          dan menyelesaikan permintaan sesuai batas waktu yang ditetapkan peraturan.
        </p>
      </>
    ),
  },
  {
    id: 'keamanan',
    title: 'Keamanan',
    body: (
      <p>
        Semua koneksi ke Edulib memakai HTTPS. Kata sandi disimpan sebagai hash bcrypt, basis data tidak dapat
        diakses langsung dari internet, dan akses administrasi dibatasi. Tidak ada sistem yang sepenuhnya aman, jadi
        jaga kerahasiaan kata sandimu dan beri tahu kami segera bila menduga akunmu disalahgunakan. Bila terjadi
        kegagalan pelindungan data pribadi, kami akan memberi tahu pengguna yang terdampak sesuai ketentuan hukum.
      </p>
    ),
  },
  {
    id: 'anak',
    title: 'Pengguna anak',
    body: (
      <p>
        Edulib terbuka untuk pelajar. Anak di bawah 18 tahun sebaiknya membuat akun dengan izin dan pendampingan orang
        tua atau wali. Bila kamu orang tua atau wali dan ingin data anakmu dihapus, hubungi <Mail />.
      </p>
    ),
  },
  {
    id: 'perubahan',
    title: 'Perubahan kebijakan',
    body: (
      <p>
        Kami dapat memperbarui kebijakan ini bila fitur atau penyedia layanan berubah. Tanggal di bagian atas akan
        diperbarui, dan untuk perubahan penting kami akan memberi tahu lewat situs atau email. Lihat juga{' '}
        <Link to="/ketentuan" className="font-medium text-clay-deep hover:underline">Syarat &amp; Ketentuan</Link>.
      </p>
    ),
  },
  {
    id: 'kontak',
    title: 'Kontak',
    body: (
      <p>
        Pertanyaan, permintaan, atau keluhan tentang privasi: <Mail />, telepon{' '}
        <a href={CONTACT.phoneHref} className="font-medium text-clay-deep hover:underline">{CONTACT.phone}</a>,
        alamat {CONTACT.address}.
      </p>
    ),
  },
]

export default function Privacy() {
  return (
    <LegalPage
      title="Kebijakan Privasi"
      updated="19 Desember 2026"
      intro={
        <p>
          Kebijakan ini menjelaskan data apa yang dikumpulkan Edulib, untuk apa data itu dipakai, dengan siapa data
          dibagikan, dan bagaimana kamu dapat mengatur atau menghapusnya.
        </p>
      }
      sections={SECTIONS}
    />
  )
}
