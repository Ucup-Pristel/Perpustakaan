# Deploy backend otomatis (GitHub Actions → VPS)

Alur setelah setup ini selesai:

1. PR di-merge ke `main` → job `test` jalan seperti biasa.
2. Kalau `test` hijau → **deploy-staging** jalan otomatis.
3. Kalau staging sukses → **deploy-production** menunggu **persetujuan Owner** di tab Actions (environment `production`). Setelah di-approve, production di-deploy.

Deploy ulang tanpa commit baru: **Actions → Deploy Backend to VPS → Run workflow** di `main`, isi `deploy docker`.

Selama variable `DEPLOY_ENABLED` belum `true`, kedua job deploy dilewati. Jadi workflow aman di-merge sebelum setup selesai.

## Apa yang dikerjakan di VPS

GitHub hanya mengirim SHA commit lewat SSH. Di VPS, `/usr/local/sbin/edulib-deploy` (salinan `infra/deploy/edulib-deploy`) memeriksa SHA itu, lalu menjalankan `scripts/deploy-docker.sh` dari commit tersebut.

| | Staging | Production |
| --- | --- | --- |
| Checkout | `/opt/edulib/source` | `/opt/edulib/prod-source` |
| Env | `/opt/edulib/staging.env` | `/opt/edulib/prod.env` |
| Compose | `infra/compose.staging.yaml` | `infra/compose.prod.yaml` |
| Urutan | fetch + checkout SHA → build `api reader` → `migrate-staging.js latest` (`CONFIRM_STAGING_DB=edulib_staging`) → `up -d --wait` | fetch + checkout SHA → build `api reader` (tag `edulib-api:<sha>`, `edulib-reader:<sha>`) → backup `pg-portable.sh` → `migrate-prod.js latest` (`CONFIRM_PROD_DB=edulib`) → tulis tag baru ke `prod.env` → `up -d --wait --force-recreate api reader` |

Pengaman:

- Build selalu **sebelum** migrasi. Build gagal = database tidak disentuh, container lama tetap jalan.
- Migrasi gagal = Knex rollback satu batch, `prod.env` tidak diubah, container lama tetap jalan.
- SHA yang bukan ujung `main` lagi (misalnya approve run lama) dilewati, jadi server tidak pernah mundur versi.
- Satu deploy per target dalam satu waktu (`flock`).
- Kalau `infra/nginx/*.conf` berubah, nginx dites (`nginx -t`) lalu di-recreate.
- Image lama dibersihkan, 3 release terakhir disimpan untuk rollback.
- Riwayat tag image production: `/opt/edulib/deploy-history.log`. Release terakhir yang sukses: `/opt/edulib/deployed-<staging|prod>.sha`.

## 1. Setup di VPS (satu perintah)

Di VPS, dari checkout production:

```bash
sudo bash /opt/edulib/prod-source/infra/deploy/setup-vps.sh
```

Kalau checkout itu belum punya file ini (masih commit lama), ambil dari GitHub dulu:

```bash
curl -fsSL https://raw.githubusercontent.com/Ucup-Pristel/Perpustakaan/main/infra/deploy/edulib-deploy -o /tmp/edulib-deploy
curl -fsSL https://raw.githubusercontent.com/Ucup-Pristel/Perpustakaan/main/infra/deploy/setup-vps.sh -o /tmp/setup-vps.sh
sudo bash /tmp/setup-vps.sh
```

Skrip ini membuat user `edulib-deploy` (tanpa password), memasang `/usr/local/sbin/edulib-deploy`, aturan sudo yang hanya mengizinkan wrapper itu, dan dua SSH key (staging dan prod). Tiap key dipaku ke satu target, jadi key staging tidak bisa men-deploy production. Di akhir, skrip mencetak semua nilai untuk GitHub (bagian 2). Private key tidak disimpan di VPS. Menjalankan ulang skrip = key baru, jadi secret `DEPLOY_SSH_KEY` di GitHub juga harus diganti.

Kedua checkout (`/opt/edulib/source`, `/opt/edulib/prod-source`) harus bersih: `sudo git -C <dir> status --short` kosong.

**Firewall.** Runner GitHub punya IP yang berganti-ganti, jadi port SSH harus terbuka untuk semua IP di Linode Cloud Firewall. Itu aman kalau login password mati. Skrip akan memberi PERINGATAN kalau belum. Cek manual:

```bash
sudo sshd -T | grep -E '^(passwordauthentication|permitrootlogin|kbdinteractiveauthentication)'
# harus: no / no (atau prohibit-password) / no
```

Port 80/443 tetap, port lain tetap tertutup.

Tes dari laptop tidak wajib. Kalau mau, pakai private key staging yang dicetak skrip, simpan sebagai file `k`, lalu jalankan `chmod 600 k && ssh -i k edulib-deploy@<IP-VPS> test`. Hasilnya harus `ERROR expected a full 40-character commit SHA`, dan setelah itu hapus file `k`.

## 2. Setup di GitHub (sekali)

Repo → **Settings → Environments**:

- **New environment `staging`**: Deployment branches → *Selected branches* → `main`. Tanpa reviewer.
  - Environment secret `DEPLOY_SSH_KEY` = private key staging dari output skrip (seluruhnya, termasuk baris BEGIN/END).
- **New environment `production`**: centang **Required reviewers** → `Ucup-Pristel`. Biarkan **Prevent self-review** tidak dicentang (kamu sendiri yang merge dan approve). Deployment branches → `main`.
  - Environment secret `DEPLOY_SSH_KEY` = private key production dari output skrip.

Repo → **Settings → Secrets and variables → Actions**:

- Tab **Secrets** (repository secrets):
  - `DEPLOY_HOST` = IP VPS
  - `DEPLOY_USER` = `edulib-deploy`
  - `DEPLOY_KNOWN_HOSTS` = baris dari output skrip (`<IP> ssh-ed25519 AAAA...`)
  - `DEPLOY_PORT` = hanya kalau SSH bukan port 22
- Tab **Variables**: `DEPLOY_ENABLED` = `true` (terakhir, setelah semua di atas siap).

Secret lama `VPS_HOST`, `VPS_USERNAME`, `VPS_PASSWORD` hanya dipakai job legacy PM2. Tidak dipakai alur baru.

## 3. Deploy pertama (fase 4–8 naik ke server)

1. Actions → **Deploy Backend to VPS** → **Run workflow** di `main`, isi `deploy docker`.
2. Tunggu staging hijau (build Rust pertama bisa 10–20 menit, dan memakai CPU VPS yang sama dengan production).
3. Buka run itu → **Review deployments** → centang `production` → **Approve and deploy**.
4. Cek: `https://api.edulib.id/api/health`, buka edulib.id, buka satu buku.

Migrasi fase 4–8 jalan otomatis, setelah backup otomatis.

## 4. Setelah deploy production pertama: pindahkan URL media lama

`R2_PUBLIC_URL` di `prod.env` sudah `https://media.edulib.id`, tapi baris lama di database masih menunjuk `https://pub-<hash>.r2.dev`. Jalankan di VPS:

```bash
cd /opt/edulib/prod-source
DC="sudo docker compose --env-file /opt/edulib/prod.env -f infra/compose.prod.yaml"

# a. Dry-run: hanya menampilkan berapa baris yang akan diubah
$DC run --rm api node scripts/rewrite-media-urls.js --from https://pub-<hash>.r2.dev

# b. Kalau angkanya masuk akal, tulis ke database
$DC run --rm api node scripts/rewrite-media-urls.js --from https://pub-<hash>.r2.dev --apply
```

`<hash>` ada di URL r2.dev lama (lihat dashboard R2 bucket atau URL sampul buku sekarang). Jawaban API yang di-cache hilang dalam beberapa menit. Setelah library dan reader jalan dari `media.edulib.id`, matikan **Public Development URL** (r2.dev) di bucket. Detail: `infra/README-portable.md` bagian 10a; bot buku: bagian 10c.

## 5. Pindah VPS

1. Siapkan VPS baru dan pindahkan database: `infra/README-portable.md` bagian 1–3 dan 6 (backup/restore, env file, TLS).
2. Di VPS baru: `sudo bash /opt/edulib/prod-source/infra/deploy/setup-vps.sh`.
3. Di GitHub, ganti 4 secret dengan output skrip: `DEPLOY_HOST`, `DEPLOY_KNOWN_HOSTS`, dan `DEPLOY_SSH_KEY` di environment `staging` dan `production`.
4. Buka port SSH di firewall VPS baru, lalu Run workflow `deploy docker`.

## 6. Kalau gagal / rollback

- **Job gagal di build atau migrasi**: production tidak berubah. Baca log job di Actions, perbaiki lewat PR baru. Merge berikutnya otomatis mencoba lagi.
- **Job gagal di `up` atau health check**: cek di VPS:
  ```bash
  cd /opt/edulib/prod-source
  DC="sudo docker compose --env-file /opt/edulib/prod.env -f infra/compose.prod.yaml"
  $DC ps
  $DC logs --tail 100 api reader nginx
  ```
- **Rollback kode production** (release baru jalan tapi rusak):
  ```bash
  sudo tail -5 /opt/edulib/deploy-history.log     # kolom api=/reader= = tag sebelumnya
  sudo sed -i 's|^EDULIB_API_IMAGE=.*|EDULIB_API_IMAGE=edulib-api:<sha-lama>|' /opt/edulib/prod.env
  sudo sed -i 's|^EDULIB_READER_IMAGE=.*|EDULIB_READER_IMAGE=edulib-reader:<sha-lama>|' /opt/edulib/prod.env
  $DC up -d --wait --force-recreate api reader
  ```
  Kalau release itu menjalankan migrasi yang tidak cocok dengan kode lama, rollback butuh restore backup sebelum deploy (`/var/backups/edulib/`, lihat `infra/README-portable.md` bagian 5–6). Itu menghapus tulisan sejak deploy, jadi putuskan dulu.
- **Matikan deploy otomatis sementara**: ubah variable `DEPLOY_ENABLED` jadi `false`.
