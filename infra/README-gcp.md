# Google Cloud: backup offsite dan uptime check (gratis)

Dua pemakaian Google Cloud yang memang dibutuhkan Edulib dan masuk free tier:

1. **Backup offsite**: salinan terenkripsi dari setiap `pg_dump` harian di Cloud Storage. Backup yang cuma ada di VPS ikut hilang kalau VPS-nya hilang (lihat `README-portable.md` bagian 5).
2. **Uptime check**: Cloud Monitoring mengecek `https://api.edulib.id/api/health` dari beberapa negara dan mengirim email kalau API mati.

Akun: `admin@edulib.id`. Billing account harus punya `admin@edulib.id` sebagai *Billing Account Administrator*.

Batas gratis yang dipakai: Cloud Storage Standard 5 GB per bulan di `us-central1`, `us-east1` atau `us-west1`. Uptime check dan alert email juga gratis. Cek ukuran dump (`ls -lh /var/backups/edulib`): dengan retensi 60 hari, totalnya harus tetap di bawah 5 GB.

## 1. Bucket (Console, sekali saja)

1. [console.cloud.google.com](https://console.cloud.google.com), lalu buat project `edulib`.
2. **Cloud Storage → Buckets → Create**:
   - Name: `edulib-backup-<acak>` (nama bucket berlaku global)
   - Location type **Region**, **us-central1**
   - Storage class **Standard**
   - **Prevent public access**: aktif. Access control: **Uniform**
   - Soft delete policy: **matikan** (supaya file yang dihapus tidak ikut dihitung biaya)
3. Buka bucket, lalu **Lifecycle → Add rule**: *Delete object* dengan kondisi *Age 60 days*. Retensi diatur di sini, bukan di VPS, sehingga kunci yang bocor tidak bisa menghapus riwayat backup.

## 2. Kunci tulis saja (Console)

1. **IAM & Admin → Service Accounts → Create**: `edulib-backup-writer`, tanpa role di level project.
2. Kembali ke bucket, buka **Permissions → Grant access**: principal `edulib-backup-writer@<project>.iam.gserviceaccount.com`, role **Storage Object Creator**. Role ini cuma bisa menulis file baru, tidak bisa membaca atau menghapus.
3. **Cloud Storage → Settings → Interoperability → Service account HMAC → Create a key for a service account**, lalu pilih `edulib-backup-writer`. Catat **Access key** dan **Secret**. Secret hanya ditampilkan sekali.

## 3. VPS (copy-paste)

```bash
# Passphrase enkripsi. SIMPAN JUGA DI PASSWORD MANAGER: tanpa ini backup offsite tidak bisa dibuka.
sudo sh -c 'openssl rand -hex 32 > /opt/edulib/offsite.pass && chmod 600 /opt/edulib/offsite.pass'
sudo cat /opt/edulib/offsite.pass   # salin ke password manager

sudo tee /opt/edulib/offsite.env > /dev/null <<'ENV'
OFFSITE_BUCKET=edulib-backup-GANTI
OFFSITE_LOCATION=us-central1
OFFSITE_HMAC_ID=GANTI_ACCESS_KEY
OFFSITE_HMAC_SECRET=GANTI_SECRET
OFFSITE_PASSPHRASE_FILE=/opt/edulib/offsite.pass
ENV
sudo chmod 600 /opt/edulib/offsite.env
sudo nano /opt/edulib/offsite.env   # isi tiga nilai GANTI

cd /opt/edulib/prod-source
sudo env OFFSITE_ENV_FILE=/opt/edulib/offsite.env scripts/backup-offsite.sh check
```

Kalau `check` menulis `OK`, ganti cron backup harian supaya setiap dump langsung dikirim offsite:

```bash
sudo tee /etc/cron.d/edulib-backup > /dev/null <<'CRON'
15 2 * * * root { cd /opt/edulib/prod-source && F="$(EDULIB_ENV_FILE=/opt/edulib/prod.env scripts/pg-portable.sh backup)" && OFFSITE_ENV_FILE=/opt/edulib/offsite.env scripts/backup-offsite.sh upload "$F"; } >> /var/log/edulib-backup.log 2>&1
CRON

# Jalankan sekali sekarang, lalu cek file-nya muncul di bucket (folder postgres/).
cd /opt/edulib/prod-source
F="$(sudo env EDULIB_ENV_FILE=/opt/edulib/prod.env scripts/pg-portable.sh backup)"
sudo env OFFSITE_ENV_FILE=/opt/edulib/offsite.env scripts/backup-offsite.sh upload "$F"
```

## 4. Memulihkan dari backup offsite

Unduh `postgres/<nama>.sql.gz.enc` dan `<nama>.sha256` dari Console (pakai akun `admin@edulib.id`, bukan kunci HMAC yang hanya bisa menulis). Lalu, di mesin yang punya file passphrase:

```bash
OFFSITE_PASSPHRASE_FILE=./offsite.pass scripts/backup-offsite.sh decrypt <nama>.sql.gz.enc <nama>.sql.gz
sha256sum <nama>.sql.gz   # harus sama dengan isi <nama>.sha256
```

Setelah itu ikuti `README-portable.md`: `verify`, lalu `restore`.

## 5. Uptime check (Console, 2 menit)

1. **Monitoring → Uptime checks → Create uptime check**.
2. Protocol **HTTPS**, resource type **URL**, hostname `api.edulib.id`, path `/api/health`, frekuensi 5 menit.
3. Response validation: status **2xx**.
4. Alert: buat notification channel **Email** ke `admin@edulib.id`.

Buat juga satu check kedua untuk `edulib.id`, path `/`.
