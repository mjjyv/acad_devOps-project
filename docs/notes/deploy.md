
```
Tổng hợp quy trình chạy ứng dụng local. Các hướng deploy của dự án va trạng thái deploy.
```

Analyzed package.json:L1-30
Analyzed manage-homelab.sh:L1-90
Analyzed cd.yml:L1-90
Ran check live local service and container status
Analyzed manage-homelab.sh:L230-277

Dưới đây là tổng hợp **quy trình chạy ứng dụng local**, **các hướng deploy của dự án** và **trạng thái hiện tại** theo cấu hình thực tế trong repo:

---

### 1. Quy trình chạy ứng dụng Local

Dự án được điều phối tập trung qua [`scripts/manage-homelab.sh`](file:///home/debv/Documents/100_academy/acad_it_devOps/acad_devOps_project/scripts/manage-homelab.sh) (dùng **Podman Rootless** cho Postgres 16 + Redis 7 và **systemd user services** cho API + Web):

1. **Khởi động hạ tầng dữ liệu & dịch vụ (`start`)**:
   ```bash
   ./scripts/manage-homelab.sh start
   ```
   - Tự động khởi tạo/chạy container `acad-postgres` (`postgres:16-alpine`, port `5432`, lưu tại `.data/postgres`) và `acad-redis` (`redis:7-alpine`, port `6379`, lưu tại `.data/redis`).
   - Chờ Postgres & Redis sẵn sàng, chạy SQL migrations (`deploy/migrations/*.up.sql` theo bảng `schema_migrations`).
   - Khởi động `acad-api.service` (port `10000`) và `acad-web.service` (port `3000`).
2. **Nạp dữ liệu mẫu lần đầu (nếu DB mới)**:
   ```bash
   ./scripts/manage-homelab.sh migrate
   ./scripts/manage-homelab.sh seed
   ```
3. **Các lệnh vận hành & kiểm tra nhanh**:
   - Kiểm tra trạng thái & health: `./scripts/manage-homelab.sh status`
   - Xem log realtime: `./scripts/manage-homelab.sh logs-api` / `logs-web`
   - Build, test tích hợp & cập nhật bản chạy local: `./scripts/manage-homelab.sh deploy`
   - Dừng / khởi động lại: `./scripts/manage-homelab.sh stop` / `restart`
4. **Kiểm thử thủ công theo workspace**:
   - Lint & format: `pnpm run lint` / `pnpm run format`
   - Typecheck & build: `pnpm run typecheck` / `pnpm run build`
   - Unit / Integration / Playwright E2E: `pnpm test`, `pnpm run test:integration`, `pnpm run test:e2e`

---

### 2. Các hướng Deploy của dự án

1. **Self-Hosted Homelab (Debian + Podman + Systemd User)**:
   - Thực thi qua `./scripts/manage-homelab.sh deploy`: chạy đồng bộ migrations $\rightarrow$ `pnpm install` $\rightarrow$ `lint` $\rightarrow$ `typecheck` $\rightarrow$ `build` (8 workspace projects, Next.js `11/11` pages) $\rightarrow$ `test:integration` $\rightarrow$ restart `acad-api.service` & `acad-web.service`.
   - Có hỗ trợ kiểm tra tên miền public qua Cloudflare Tunnel: `./scripts/manage-homelab.sh verify-domain <domain>`.
2. **CI/CD qua GitHub Actions (Container Registry & Production Hooks)**:
   - **CI ([`.github/workflows/ci.yml`](file:///home/debv/Documents/100_academy/acad_it_devOps/acad_devOps_project/.github/workflows/ci.yml))**: Tự động chạy khi `push`/`pull_request` vào `main` hoặc `develop` (Cổng 1 Lint Biome, Cổng 2 Build + Typecheck, Cổng 3 Unit & Integration Tests).
   - **CD ([`.github/workflows/cd.yml`](file:///home/debv/Documents/100_academy/acad_it_devOps/acad_devOps_project/.github/workflows/cd.yml))**: Tự động chạy sau khi CI trên `main` pass (hoặc khi push tag `v*` / `workflow_dispatch`):
     - Build & push Docker image API (`deploy/docker/Dockerfile.api.prod`) lên **GitHub Container Registry** (`ghcr.io/<owner>/acad-core-api`).
     - Chạy migration idempotent lên `PRODUCTION_DATABASE_URL` (khi bật biến `ENABLE_CD_MIGRATIONS == 'true'`).

---

### 3. Trạng thái Deploy hiện tại

- **Local Homelab (kiểm tra trực tiếp)**:
  - `acad-api.service`: **`active`** (`http://127.0.0.1:10000`)
  - `acad-web.service`: **`active`** (`http://127.0.0.1:3000`)
- **GitHub (`origin/main`)**:
  - Mã nguồn đã được push lên `github.com:mjjyv/acad_devOps-project.git` tại commit `471973a` để kích hoạt luồng CI/CD trên GitHub Actions *(máy hiện chưa cài `gh` CLI nên cần xem trực tiếp trạng thái job trên tab Actions của repository GitHub)*.

Cập nhật bổ sung từ kết quả kiểm tra sức khỏe dịch vụ (`task-8434`):

- `acad-api.service`: `active` nhưng `GET http://127.0.0.1:10000/healthz` trả về **`504`** (khả năng container `acad-postgres` hoặc `acad-redis` chưa chạy sau khi khởi động lại).
- `acad-web.service`: `active` và `GET http://127.0.0.1:3000/` trả về **`200 OK`**.

Bạn có thể chạy `./scripts/manage-homelab.sh start` (hoặc `./scripts/manage-homelab.sh status`) để khởi động lại Podman containers và kiểm tra lại `/healthz`.

```
Self-Hosted Homelab và CI/CD qua GitHub Actions là hai hướng khác nhau?
Tôi có đang chạy cả 2 không?
```

**Đúng, đây là 2 hướng tách biệt nhau**, và **hiện tại bạn đang dùng cả 2** nhưng cho hai vai trò khác nhau:

### 1. Sự khác nhau giữa 2 hướng
- **Self-Hosted Homelab ([`scripts/manage-homelab.sh`](file:///home/debv/Documents/100_academy/acad_it_devOps/acad_devOps_project/scripts/manage-homelab.sh))**:
  - Chạy trực tiếp trên máy Debian local của bạn bằng **Podman Rootless** (`acad-postgres`, `acad-redis`) + **Systemd User** (`acad-api` `:10000`, `acad-web` `:3000`).
  - Đây là môi trường **chạy ứng dụng thực tế** (cả Backend + Frontend + DB).
- **CI/CD qua GitHub Actions ([`ci.yml`](file:///home/debv/Documents/100_academy/acad_it_devOps/acad_devOps_project/.github/workflows/ci.yml) & [`cd.yml`](file:///home/debv/Documents/100_academy/acad_it_devOps/acad_devOps_project/.github/workflows/cd.yml))**:
  - Chạy trên máy chủ cloud của GitHub mỗi khi bạn `push` lên `main`.
  - `ci.yml` chạy kiểm định (Lint, Typecheck, Build, Unit & Integration Tests).
  - `cd.yml` build & push Docker image của API lên **GitHub Container Registry (`ghcr.io`)** (và chỉ chạy migration lên DB production nếu bạn cấu hình `PRODUCTION_DATABASE_URL` + `ENABLE_CD_MIGRATIONS == 'true'`).

### 2. Bạn có đang chạy cả 2 không?
- **Có**:
  1. Máy của bạn đang chạy **Self-Hosted Homelab** (`acad-api.service` + `acad-web.service`).
  2. Bạn cũng đã đẩy code (`471973a`) lên `origin/main` nên **GitHub Actions** cũng được kích hoạt trên GitHub.
- **Lưu ý**: Hiện tại 2 luồng này **không nối vào nhau** — GitHub Actions chỉ kiểm định và đẩy image lên `ghcr.io`, chứ **không** tự động SSH/deploy ngược về máy Homelab của bạn (Homelab vẫn cập nhật qua `./scripts/manage-homelab.sh deploy`).