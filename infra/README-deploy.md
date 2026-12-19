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

## 1. Setup di VPS (sekali)

Login ke VPS sebagai admin biasa.

**a. User khusus deploy** (tanpa password, tidak bisa login interaktif):

```bash
sudo adduser --disabled-password --gecos "" edulib-deploy
```

**b. Pasang wrapper** dari checkout production:

```bash
sudo install -m 0755 -o root -g root /opt/edulib/prod-source/infra/deploy/edulib-deploy /usr/local/sbin/edulib-deploy
```

Wrapper hanya perlu dipasang ulang kalau file `infra/deploy/edulib-deploy` berubah. Langkah deploy lain dibaca dari repo setiap kali.

Catatan: setelah PR ini di-merge, `prod-source` belum punya file ini sampai deploy pertama. Untuk pemasangan pertama ambil langsung dari GitHub:

```bash
curl -fsSL https://raw.githubusercontent.com/Ucup-Pristel/Perpustakaan/main/infra/deploy/edulib-deploy -o /tmp/edulib-deploy
less /tmp/edulib-deploy        # baca dulu
sudo install -m 0755 -o root -g root /tmp/edulib-deploy /usr/local/sbin/edulib-deploy
```

**c. Sudo hanya untuk wrapper itu:**

```bash
echo 'edulib-deploy ALL=(root) NOPASSWD: /usr/local/sbin/edulib-deploy' | sudo tee /etc/sudoers.d/edulib-deploy
sudo chmod 0440 /etc/sudoers.d/edulib-deploy
sudo visudo -c
```

**d. Rapikan dua checkout.** Harus bersih (tanpa perubahan lokal) dan remote `origin` ke GitHub:

```bash
for d in /opt/edulib/source /opt/edulib/prod-source; do
  sudo git -C "$d" remote -v
  sudo git -C "$d" status --short     # harus kosong
done
sudo chown -R root:root /opt/edulib/source /opt/edulib/prod-source
```

Kalau `status` tidak kosong, cek dulu isinya. Jangan dihapus sebelum tahu itu apa.

## 2. SSH key untuk GitHub (sekali)

Buat **dua** key di laptop, satu per environment. Key staging tidak bisa dipakai untuk production, karena di VPS tiap key dipaku ke satu target.

```bash
ssh-keygen -t ed25519 -N "" -C gha-edulib-staging -f edulib-deploy-staging
ssh-keygen -t ed25519 -N "" -C gha-edulib-prod    -f edulib-deploy-prod
```

Di VPS, isi `authorized_keys` user deploy (ganti `AAAA...` dengan isi file `.pub` masing-masing):

```bash
sudo install -d -m 0700 -o edulib-deploy -g edulib-deploy /home/edulib-deploy/.ssh
sudo tee /home/edulib-deploy/.ssh/authorized_keys > /dev/null <<'KEYS'
restrict,command="sudo -n /usr/local/sbin/edulib-deploy staging \"$SSH_ORIGINAL_COMMAND\"" ssh-ed25519 AAAA... gha-edulib-staging
restrict,command="sudo -n /usr/local/sbin/edulib-deploy prod \"$SSH_ORIGINAL_COMMAND\"" ssh-ed25519 AAAA... gha-edulib-prod
KEYS
sudo chown edulib-deploy:edulib-deploy /home/edulib-deploy/.ssh/authorized_keys
sudo chmod 0600 /home/edulib-deploy/.ssh/authorized_keys
```

`restrict` mematikan port forwarding, agent, dan TTY. `command=` membuat key itu hanya bisa menjalankan wrapper, apa pun yang dikirim.

Tes aman dari laptop (tidak men-deploy apa-apa, harus keluar `ERROR expected a full 40-character commit SHA`):

```bash
ssh -i edulib-deploy-staging edulib-deploy@<IP-VPS> test
```

**Host key** (untuk secret `DEPLOY_KNOWN_HOSTS`):

```bash
ssh-keyscan -t ed25519 <IP-VPS>                      # di laptop
sudo ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub # di VPS: fingerprint harus sama dengan
ssh-keyscan -t ed25519 <IP-VPS> | ssh-keygen -lf -   # di laptop
```

Pakai **IP VPS**, bukan `api.edulib.id`: domain itu lewat proxy Cloudflare yang tidak meneruskan SSH. Kalau SSH bukan port 22, pakai `ssh-keyscan -p <port>` (hasilnya berbentuk `[IP]:port ...`).

**Firewall.** Runner GitHub punya IP yang berganti-ganti, jadi port SSH harus bisa diakses dari internet. Pastikan dulu login password mati:

```bash
sudo sshd -T | grep -E '^(passwordauthentication|permitrootlogin|kbdinteractiveauthentication)'
# harus: passwordauthentication no, kbdinteractiveauthentication no, permitrootlogin no (atau prohibit-password)
```

Baru setelah itu buka port SSH untuk semua IP di Linode Cloud Firewall. Port 80/443 tetap seperti sekarang, port lain tetap tertutup. Jangan ubah firewall sebelum memastikan key admin kamu sendiri bisa login.

## 3. Setup di GitHub (sekali)

Repo → **Settings → Environments**:

- **New environment `staging`**: Deployment branches → *Selected branches* → `main`. Tanpa reviewer.
  - Environment secret `DEPLOY_SSH_KEY` = isi file `edulib-deploy-staging` (private key, seluruh isi termasuk baris BEGIN/END).
- **New environment `production`**: centang **Required reviewers** → `Ucup-Pristel`. Biarkan **Prevent self-review** tidak dicentang (kamu sendiri yang merge dan approve). Deployment branches → `main`.
  - Environment secret `DEPLOY_SSH_KEY` = isi file `edulib-deploy-prod`.

Repo → **Settings → Secrets and variables → Actions**:

- Tab **Secrets** (repository secrets):
  - `DEPLOY_HOST` = IP VPS
  - `DEPLOY_USER` = `edulib-deploy`
  - `DEPLOY_KNOWN_HOSTS` = hasil `ssh-keyscan` di atas (satu baris)
  - `DEPLOY_PORT` = hanya kalau SSH bukan port 22
- Tab **Variables**: `DEPLOY_ENABLED` = `true` (terakhir, setelah semua di atas siap).

Setelah dua private key tersimpan di GitHub, hapus file key dari laptop (`edulib-deploy-staging`, `edulib-deploy-prod`, dan `.pub`-nya boleh disimpan).

Secret lama `VPS_HOST`, `VPS_USERNAME`, `VPS_PASSWORD` hanya dipakai job legacy PM2. Tidak dipakai alur baru.

## 4. Deploy pertama (fase 4–8 naik ke server)

1. Actions → **Deploy Backend to VPS** → **Run workflow** di `main`, isi `deploy docker`.
2. Tunggu staging hijau (build Rust pertama bisa 10–20 menit, dan memakai CPU VPS yang sama dengan production).
3. Buka run itu → **Review deployments** → centang `production` → **Approve and deploy**.
4. Cek: `https://api.edulib.id/api/health`, buka edulib.id, buka satu buku.

Migrasi fase 4–8 jalan otomatis, setelah backup otomatis.

## 5. Setelah deploy production pertama: pindahkan URL media lama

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
