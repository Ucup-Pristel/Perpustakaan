import { Link } from 'react-router-dom'
import LegalPage from '../components/legal/LegalPage'
import { CONTACT, FULL_ADDRESS } from '../lib/contact'

const Ul = ({ children }) => <ul className="list-disc space-y-1.5 pl-5">{children}</ul>
const Mail = () => (
  <a href={`mailto:${CONTACT.email}`} className="font-medium text-clay-deep hover:underline">{CONTACT.email}</a>
)
const PrivacyLink = () => (
  <Link to="/privasi" className="font-medium text-clay-deep hover:underline">Kebijakan Privasi</Link>
)

const SECTIONS = [
  {
    id: 'penerimaan',
    title: 'Penerimaan ketentuan',
    body: (
      <p>
        Dengan mengakses atau memakai Edulib (edulib.id), kamu menyetujui Syarat &amp; Ketentuan ini dan <PrivacyLink />.
        Bila tidak setuju, mohon tidak memakai layanan ini.
      </p>
    ),
  },
  {
    id: 'layanan',
    title: 'Tentang layanan',
    body: (
      <p>
        Edulib adalah perpustakaan digital gratis yang menyediakan buku, modul, dan jurnal untuk dibaca secara daring.
        Membaca tidak memerlukan akun. Akun dibutuhkan untuk menyimpan progres membaca, catatan, dan favorit, serta
        untuk mengirim buku sebagai anggota Community. Kami dapat menambah, mengubah, atau menghentikan fitur kapan
        saja.
      </p>
    ),
  },
  {
    id: 'akun',
    title: 'Akun',
    body: (
      <Ul>
        <li>Berikan nama dan email yang benar. Satu akun untuk satu orang.</li>
        <li>Kamu bertanggung jawab menjaga kerahasiaan kata sandi dan atas semua aktivitas di akunmu.</li>
        <li>
          Bila masuk dengan Google, akun Google dengan email yang sama dengan akun Edulib yang sudah ada akan
          digabungkan ke akun tersebut.
        </li>
        <li>Anak di bawah 18 tahun sebaiknya memakai Edulib dengan izin dan pendampingan orang tua atau wali.</li>
        <li>Kamu dapat meminta penghapusan akun kapan saja melalui <Mail />.</li>
      </Ul>
    ),
  },
  {
    id: 'penggunaan',
    title: 'Penggunaan yang diperbolehkan',
    body: (
      <>
        <p>Saat memakai Edulib, kamu setuju untuk tidak:</p>
        <Ul>
          <li>melanggar hukum yang berlaku atau hak orang lain, termasuk hak cipta;</li>
          <li>mengunggah materi yang melanggar hak cipta, mengandung malware, pornografi, ujaran kebencian, atau konten ilegal lainnya;</li>
          <li>mencoba mengakses akun, data, atau bagian sistem yang bukan milikmu, atau melewati pembatasan keamanan;</li>
          <li>mengambil isi situs secara massal dengan bot atau scraper, atau membebani server secara berlebihan;</li>
          <li>menyamar sebagai orang lain atau memberi informasi palsu tentang sumber dan lisensi buku.</li>
        </Ul>
      </>
    ),
  },
  {
    id: 'hak-cipta',
    title: 'Hak cipta dan lisensi buku',
    body: (
      <>
        <p>
          Edulib hanya menerbitkan buku yang boleh dibagikan secara legal, misalnya buku domain publik, berlisensi
          Creative Commons, buku terbuka dari pemerintah, atau dengan izin tertulis pemegang hak. Lisensi dan sumber
          setiap buku ditampilkan pada halaman buku.
        </p>
        <p>
          Hak cipta setiap buku tetap milik penulis atau pemegang haknya. Kamu boleh membaca, dan bila lisensinya
          mengizinkan, menyalin atau membagikan buku sesuai syarat lisensi tersebut (misalnya mencantumkan penulis,
          tidak untuk tujuan komersial, atau tanpa perubahan). Tanggung jawab mematuhi lisensi ada pada pengguna.
        </p>
        <p>
          Nama, logo, tampilan, dan kode situs Edulib adalah milik Edulib, kecuali dinyatakan lain.
        </p>
      </>
    ),
  },
  {
    id: 'community',
    title: 'Kiriman Community',
    body: (
      <>
        <p>Bila kamu mengirim buku sebagai anggota Community, kamu menyatakan bahwa:</p>
        <Ul>
          <li>buku tersebut boleh dibagikan secara legal, dan lisensi serta sumber yang kamu isi benar;</li>
          <li>kamu tidak mengirim karya yang hak ciptanya masih dilindungi tanpa izin pemegang hak.</li>
        </Ul>
        <p>
          Kamu memberi Edulib izin untuk menyimpan, menampilkan, dan mendistribusikan buku kirimanmu kepada publik
          sesuai lisensi yang tercantum. Setiap kiriman ditinjau admin sebelum terbit. Admin dapat menolak,
          menyunting metadata, atau menghapus kiriman kapan saja, termasuk setelah terbit. Akun yang berulang kali
          mengirim materi melanggar hak cipta dapat dicabut peran Community-nya atau dinonaktifkan.
        </p>
      </>
    ),
  },
  {
    id: 'laporan',
    title: 'Laporan pelanggaran hak cipta',
    body: (
      <p>
        Bila kamu pemegang hak dan menemukan karyamu di Edulib tanpa izin, kirim email ke <Mail /> berisi judul dan
        tautan buku, bukti kepemilikan hak, dan kontak yang bisa dihubungi. Kami akan menurunkan buku tersebut sambil
        memeriksa laporan, lalu menghapusnya bila laporan terbukti.
      </p>
    ),
  },
  {
    id: 'jaminan',
    title: 'Ketersediaan dan batasan tanggung jawab',
    body: (
      <>
        <p>
          Edulib disediakan &quot;sebagaimana adanya&quot; secara gratis. Kami berusaha menjaga layanan tetap tersedia
          dan isinya akurat, tetapi tidak menjamin layanan selalu bebas gangguan atau bebas kesalahan, dan tidak
          menjamin ketepatan isi buku.
        </p>
        <p>
          Sejauh diizinkan hukum, Edulib tidak bertanggung jawab atas kerugian tidak langsung yang timbul dari
          pemakaian atau ketidakmampuan memakai layanan, termasuk hilangnya catatan atau progres membaca.
        </p>
      </>
    ),
  },
  {
    id: 'penghentian',
    title: 'Penangguhan dan penghentian',
    body: (
      <p>
        Kami dapat menangguhkan atau menghapus akun yang melanggar ketentuan ini atau membahayakan layanan dan pengguna
        lain. Kamu dapat berhenti memakai Edulib kapan saja dan meminta akunmu dihapus.
      </p>
    ),
  },
  {
    id: 'hukum',
    title: 'Hukum yang berlaku',
    body: (
      <p>
        Ketentuan ini diatur oleh hukum Republik Indonesia. Perselisihan akan diupayakan selesai secara musyawarah
        lebih dulu sebelum menempuh jalur hukum.
      </p>
    ),
  },
  {
    id: 'perubahan',
    title: 'Perubahan ketentuan',
    body: (
      <p>
        Kami dapat memperbarui ketentuan ini. Tanggal di bagian atas akan diperbarui, dan untuk perubahan penting kami
        akan memberi tahu lewat situs atau email. Terus memakai Edulib setelah perubahan berarti kamu menyetujuinya.
      </p>
    ),
  },
  {
    id: 'kontak',
    title: 'Kontak',
    body: (
      <p>
        Pertanyaan tentang ketentuan ini: <Mail />, telepon{' '}
        <a href={CONTACT.phoneHref} className="font-medium text-clay-deep hover:underline">{CONTACT.phone}</a>,
        alamat {FULL_ADDRESS}.
      </p>
    ),
  },
]

export default function Terms() {
  return (
    <LegalPage
      title="Syarat & Ketentuan"
      updated="19 Desember 2026"
      intro={
        <p>
          Syarat &amp; Ketentuan ini mengatur pemakaian Edulib, termasuk akun, hak cipta buku, dan kiriman dari
          anggota Community.
        </p>
      }
      sections={SECTIONS}
    />
  )
}
