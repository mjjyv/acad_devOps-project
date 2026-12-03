# Sổ Tay Quy Tắc Nghiệp Vụ, Edge-Cases & Lịch Sử Sửa Lỗi (SYNAPSE v3.0.0 Canonical Ledger)

> **Mã tài liệu:** `STD-LEDGER-05`  
> **Phiên bản:** `v3.0.0` (Đồng bộ codebase từ Phase B0–B5, Media Support `000008`, Web F0–F4 & Wave R0)  
> **Đối chiếu phạm vi chức năng:** [`docs/notes/functions.md`](file:///home/debv/Documents/100_academy/acad_it_devOps/acad_devOps_project/docs/notes/functions.md)  
> **Mục đích:** Tài liệu chuẩn duy nhất lưu giữ toàn bộ **Quy tắc nghiệp vụ (Business Rules)**, **Trường hợp biên (Edge-Cases)**, **Lịch sử sửa lỗi thực tế (Bugfix Ledger)** và **Ranh giới Đóng băng Kiến trúc (Architectural Freeze)**.

---

## CHƯƠNG 1: DANH MỤC QUY TẮC NGHIỆP VỤ (BUSINESS RULES LEDGER)

### 1.1. Nhóm Định Danh, Phiên & Phân Quyền (`BR-AUTH-*`)
- **`BR-AUTH-01` (Quy chuẩn mật khẩu & Username):** `username` dài 3–32 ký tự khớp `/^[a-zA-Z0-9_]+$/`; `password` dài 8–128 ký tự bắt buộc chứa tối thiểu 1 chữ hoa, 1 chữ thường và 1 chữ số; băm bằng Node `crypto.scrypt` kèm salt ngẫu nhiên (`PasswordHasher`).
- **`BR-AUTH-02` (Dual-Token Rotation & 30s Grace Period):** Access Token dùng JWT HS256 (TTL `900s` = 15 phút); Refresh Token là chuỗi CSPRNG lưu dưới dạng SHA-256 hash trong `user_sessions` (PostgreSQL) + Redis `session:{userId}:{sessionId}` (TTL `7d`). Khi làm mới (`/auth/refresh`), hệ thống xoay vòng token mới và giữ `previousTokenHash` trong cửa sổ **30 giây** (`GRACE_PERIOD_RENEWED`) để tránh lỗi khi đa tab cùng refresh.
- **`BR-AUTH-03` (Phát hiện Token Reuse Attack):** Nếu `previousTokenHash` bị dùng lại *sau khi* hết 30s Grace Period hoặc ở phiên đã bị thu hồi, `TokenRotationService` phát hiện `TOKEN_REUSE_DETECTED`, trả `401` và **cưỡng chế thu hồi toàn bộ phiên** trên cả Redis lẫn PostgreSQL (`revokeAllUserSessions`).
- **`BR-AUTH-04` (Kiểm soát Trạng thái Tài khoản & Thu hồi Tức thì):** Tài khoản trạng thái `SUSPENDED` hoặc `DELETED` bị từ chối đăng nhập (`403 AccountSuspendedError`). Ở tầng Gateway, `authGuard` kiểm tra `AccessContextVerifier` (trạng thái `isRevoked` của `sessionId` trong Redis/SessionStore và `status` user) để chặn ngay lập tức các Access Token 15m còn hạn sau khi bị thu hồi phiên hoặc khóa tài khoản.
- **`BR-AUTH-05` (Bảo vệ PII Tuyệt đối — Zero PII Leak):** Tất cả endpoint công khai (`GET /auth/users/:username`, `GET /auth/users/search`) dùng `PublicUserProfileSchema` (`UserProfileSchema.omit({ email: true })`), tuyệt đối không trả `email` hay `passwordHash`.
- **`BR-AUTH-06` (Phân tầng RBAC):** Vai trò gồm `GUEST`, `USER`, `SPACE_MOD`, `GLOBAL_MOD`, `ADMIN`. Chỉ `ADMIN` và `GLOBAL_MOD` vượt qua `adminGuard` (`/api/v1/admin/*`). Người dùng thường truy cập `/admin` trên Web hoặc API bị chặn `403`.

### 1.2. Nhóm Không Gian & Tổ Chức Nội Dung (`BR-SPACE-*`, `BR-THREAD-*`)
- **`BR-SPACE-01` (Slug & Chủ đề):** `space.slug` dài 3–64 ký tự khớp `/^[a-z0-9_-]+$/`, duy nhất toàn hệ thống (`409 DuplicateSlugError`). `spaces.topic` dùng cho phân loại & lọc `/explore`.
- **`BR-SPACE-02` (Quyền Riêng Tư Không Gian):** Space `isPrivate = true` ẩn hoàn toàn khỏi người chưa gia nhập (`listSpaces`, `getSpaceBySlug` trả `403`), không cho phép tự `/join` nếu chưa có membership, và chặn xem/tạo bài/bình luận bên trong (`assertSpaceMembershipIfPrivate`).
- **`BR-SPACE-03` (Bảo vệ Người Tạo Space):** `creatorId` tự động có vai trò `CREATOR` khi tạo Space và **không được phép tự rời Space** (`leaveSpace` trả `403 InsufficientSpacePermissionError`).
- **`BR-SPACE-04` (Quản trị Flair):** Chỉ thành viên có vai trò `CREATOR` hoặc `MODERATOR` của Space mới có quyền gọi `POST /spaces/:slug/flairs`.
- **`BR-SPACE-05` (Phân tầng Visibility & Lưu trữ Space — Migration `000010`):** Hỗ trợ 3 chế độ `visibility_mode`: `PUBLIC` (ai cũng xem & tự tham gia/đăng), `RESTRICTED` (ai cũng xem, chỉ thành viên đã duyệt mới đăng/comment), `PRIVATE` (ẩn nội dung, duyệt thành viên qua `space_join_requests`). Trạng thái `ARCHIVED` chuyển Space sang chỉ đọc.
- **`BR-SPACE-06` (Gatekeeping, Mod Space & Lệnh Cấm — Migration `000010`):** Thực thi kiểm soát đầu vào (`require_flair`, `allowed_thread_types`, `min_karma_to_post`, `min_account_age_days_to_post`, `banned_keywords`, và giới hạn tạo Space qua env vars); `CREATOR` bổ nhiệm/gỡ `MODERATOR` hoặc chuyển nhượng quyền sở hữu (`transferOwnership`); `MODERATOR`/`CREATOR` điều phối Pin/Lock/Delete inline và áp `space_bans` (`BANNED`/`MUTED`).
- **`BR-THREAD-01` (SEO Slug & Phân loại Thread):** Mỗi thread sinh SEO slug bằng Unicode NFD $\rightarrow$ không dấu ASCII + hậu tố 6 hex bytes chống trùng. `threadType` (`TEXT | LINK | MEDIA`) tự suy xuất nếu client không gửi tường minh (`mediaUrls.length > 0` $\rightarrow$ `MEDIA`, `linkUrl` $\rightarrow$ `LINK`, mặc định `TEXT`).
- **`BR-THREAD-02` (Khóa Bình Luận & Shadowban):** Khi `thread.isLocked = true`, mọi thao tác tạo bình luận mới trả `403 ThreadLockedError`. Bài viết của tác giả `SHADOWBANNED` bị ẩn khỏi tất cả người xem khác (`getThreadById`/`getThreadBySlug` trả `404`), **chỉ hiển thị với chính tác giả**.

### 1.3. Nhóm Bình Luận Đa Tầng, Biểu Quyết & Bảng Tin (`BR-COMMENT-*`, `BR-VOTE-*`, `BR-FEED-*`)
- **`BR-COMMENT-01` (Materialized Path `ltree` Base36 & Capped Depth 8):** Đường dẫn phân cấp mã hóa Base36 4 ký tự mỗi bậc (`[0-9a-z]{4}`), cho phép tối đa $36^4 = 1,679,616$ bình luận con trực tiếp trên mỗi node. Từ bậc 8 trở đi (`depth >= 8`), bình luận trả lời được làm phẳng (Flat Reply giữ nguyên `depth = 8`, `path = parent.path`) và tự động chèn tiền tố `@parentAuthorUsername ` nếu nội dung chưa có.
- **`BR-COMMENT-02` (Soft Delete Bảo Toàn Cây):** Xóa bình luận bởi tác giả chỉ thực hiện Soft Delete (`is_deleted = TRUE`), giữ nguyên cấu trúc nhánh con và tự động cập nhật `threads.comment_count` & `thread_counters.comment_count` qua trigger `000007` (`AFTER INSERT OR DELETE OR UPDATE OF is_deleted`).
- **`BR-VOTE-01` (Biểu Quyết Nguyên Tử Redis Lua & Overlay Live):** Mọi vote (+1 / -1 / toggle 0 / flip $\pm 2$) chạy nguyên tử $\mathcal{O}(1)$ trong Lua script `deploy/redis/execute_vote.lua`, đánh dấu vào tập `dirty:votes`, xả định kỳ 5s qua `VoteFlushWorker` xuống bảng HOT `thread_counters` (`fillfactor = 70`), đồng thời `resolveViewerThreadState` đọc chồng bộ đếm live từ Redis khi render feed/chi tiết để triệt tiêu độ trễ 5s.
- **`BR-FEED-01` (Tách Bạch Feed & Sắp Xếp):**
  - `Home Feed` (`/feed/home`): Chỉ lấy bài viết thuộc các Spaces người dùng đã tham gia (nếu là khách chưa đăng nhập thì fallback sang `Popular`).
  - `Popular Feed` (`/feed/popular`): Toàn cục (tôn trọng `isPrivate` và `SHADOWBANNED`).
  - Các chế độ sắp xếp: `hot` (Gravity Decay $G=1.8$), `best` (Wilson Score $z=1.96$), `top` (`net_score`), `new` (`created_at`), phân trang bằng Keyset Cursor Base64URL.

### 1.4. Nhóm Realtime Chat & Media Storage (`BR-CHAT-*`, `BR-MEDIA-*`)
- **`BR-CHAT-01` (Hàng Đợi Người Lạ & Chống Quấy Rối):** Nhắn tin 1-1 (`POST /chat/channels/direct`) cấm chat với chính mình (`400`), tạo `chat_requests` ở trạng thái `PENDING` nếu chưa có kênh chung; nếu đối phương nhắn ngược lại khi đang có `PENDING` thì tự động `ACCEPTED` và mở kênh. Nếu trạng thái là `BLOCKED`, mọi nỗ lực gửi tiếp bị chặn `403 UserBlockedError`. Kênh nhóm (`GROUP`) yêu cầu tối thiểu 1 thành viên khác ngoài người tạo (`400 CannotCreateSoloGroupError`).
- **`BR-CHAT-02` (Tin Nhắn Thuần Ảnh & SSE RFC 8895):** Migration `000008` cho phép `chat_messages` chỉ có ảnh đính kèm mà không cần văn bản (`chk_chat_message_content_or_attachment`). SSE stream (`/chat/events`) phát `: ping\n\n` mỗi 15s, Presence TTL 15s & Typing TTL 5s.
- **`BR-CHAT-03` (Thứ Tự Thời Gian & Đồng Thuận Nhóm — Migration `000009`):** `ChatService.listMessages` đảo mảng query `DESC` về `ASC` (`cũ -> mới`) trước khi trả cho client; `createGroupChannel` chỉ thêm người tạo (`OWNER`) và phát `chat_group_invites` (`PENDING`) cho thành viên được mời, chặn re-invite khi `BLOCKED` và cho phép `leaveChannel`.
- **`BR-MEDIA-01` (Zero-Hop Storage & Magic Bytes):** Upload ảnh cho phép `image/png`, `image/jpeg`, `image/webp`, `image/gif` tối đa `10MB`; hỗ trợ hai chế độ AWS SigV4 (S3/R2) và Local Disk HMAC-signed ticket; kiểm tra chữ ký nhị phân thật (magic bytes) ở server và chặn `../` path traversal.

### 1.5. Nhóm Kiểm Duyệt & Quản Trị (`BR-MOD-*`)
- **`BR-MOD-01` (Chống Spam Báo Cáo Trùng):** Mỗi người dùng chỉ có tối đa 1 báo cáo trạng thái `PENDING` trên cùng `(target_type, target_id)` — gửi lặp trả `409 DuplicateReportError` (cưỡng chế cả trong service và partial unique index DB).
- **`BR-MOD-02` (Audit Logs Bất Biến):** Bảng `audit_logs` chỉ cho phép `INSERT`; trigger DB `trg_audit_logs_immutability` chặn mọi `UPDATE`/`DELETE`, và khóa ngoại `actor_id` đặt `ON DELETE RESTRICT` để bảo toàn dấu vết pháp lý. Mọi thao tác quản trị (Resolve report, đổi Role/Status, thu hồi phiên, Pin/Lock/Delete thread, Delete space) đều phải ghi Audit Log kèm IP & User-Agent.

---

## CHƯƠNG 2: DANH MỤC EDGE-CASES & CƠ CHẾ PHÒNG VỆ (`EC-*`)

| Mã Edge-Case | Mô Tả Tình Huống Biên | Cơ Chế Phòng Vệ / Cách Xử Lý |
| :--- | :--- | :--- |
| **`EC-01`** | Đa tab / đa component đồng thời nhận `401` làm mới token gây **Thundering Herd** và kích nhầm Token Reuse Attack | `AcadClient` dùng `TokenRefreshMutex` (single-flight lock) + Server giữ `previousTokenHash` trong 30s Grace Period (`TokenRotationService`). |
| **`EC-02`** | Gateway trả `429 Too Many Requests` hoặc `503` khi client đang `initSession()` | Phân biệt rạch ròi `AuthRefreshRevokedError` (`401/403`) mới được gọi `clearTokens()`/`resetApiClient()`; `429/503` giữ nguyên token không đá văng user. |
| **`EC-03`** | Cửa sổ `authRateLimiter` (10 req/60s) áp nhầm lên `GET /auth/me` khi reload trang | `authRateLimiter` chỉ đếm `POST /login`, `POST /register`, `POST /refresh`; mọi API đọc như `/me`, `/users/search` đi qua `globalRateLimiter` (`180 req/60s`). |
| **`EC-04`** | Access Token JWT còn hạn (< 15 phút) tiếp tục dùng được sau khi Admin khóa/thu hồi phiên | `authGuard` xác thực kèm `AccessContextVerifier` kiểm tra `session.isRevoked` & `user.status` ngay trên Redis/UserRepo (`Wave R0`). |
| **`EC-05`** | Express Router nhầm `/users/search` với `/users/:username` | Đăng ký mọi route tĩnh (`/users/search`, `/spaces/topics`) **trước** route param động (`/:username`, `/:slug`). |
| **`EC-06`** | Độ trễ 5s giữa Redis Vote Lua và `VoteFlushWorker` khi người dùng reload trang `/threads/[id]` | `resolveViewerThreadState` đọc overlay live `target:{id}:upvotes/downvotes` từ Redis ghi đè lên giá trị snapshot từ PostgreSQL. |
| **`EC-07`** | Soft-delete bình luận (`is_deleted = TRUE`) nhưng `comment_count` không giảm và phá cây con | Trigger `000007` lắng nghe `AFTER INSERT OR DELETE OR UPDATE OF is_deleted ON comments`; UI vẫn render placeholder `[Bình luận đã bị tác giả xóa]` cho nhánh con. |
| **`EC-08`** | Client gửi `slug` SEO thay vì `UUID` vào endpoint vote/save/comments | Helper `resolveThreadId` kiểm tra `UUID_REGEX`, tự động phân giải sang UUID qua `getThreadBySlug` trước khi gọi Vote/Comment engine. |
| **`EC-09`** | Chuyển tab hoặc phòng chat trống bị đọng danh sách `messages` cũ hoặc reconnect SSE liên tục | `ChatProvider` dùng `selectedChannelIdRef` giữ kết nối `EventSource` ổn định và xóa/nạp lại state tin nhắn theo đúng `channelId` đang chọn. |
| **`EC-10`** | Đọc sai field JSON API (`data.sessions` vs mảng trực tiếp, `thread.commentCount` vs `commentsCount`) | Đồng bộ DTO Zod trong `@acad/contracts`; định nghĩa `AdminThreadItem` riêng cho response từ `adminListThreads`. |
| **`EC-11`** | Cache `.tsbuildinfo` làm `tsc -b` trong Docker image bỏ qua bước emit file `.js` trong `dist/` | Loại trừ `**/*.tsbuildinfo` trong `.dockerignore` và chạy build sạch theo thứ tự Project References. |
| **`EC-12`** | Đụng khóa ngoại khi dọn dữ liệu test có `audit_logs` (`ON DELETE RESTRICT`) hoặc sai tên bảng `reports` / cột `receiver_id` | Trong mọi script/test `afterAll`, không bao giờ xóa `admin_pro` hay `audit_logs`; chỉ xóa dữ liệu probe theo đúng tên bảng (`reports`, `chat_requests.receiver_id`) và chạy `reconcile_platform_counters()`. |

---

## CHƯƠNG 3: LỊCH SỬ SỬA LỖI THỰC TẾ (BUGFIX LEDGER)

| Mã Bug | Thời Điểm / Log Tham Chiếu | Triệu Chứng & Nguyên Nhân Gốc | Cách Khắc Phục Đã Áp Dụng |
| :--- | :--- | :--- | :--- |
| **`BUG-01`** | `2026-10-30` (`LOG-005`) | GitHub Actions CI lỗi do lệch `pnpm-lock.yaml` và phiên bản Node. | Đồng bộ lockfile `--frozen-lockfile` và cố định Node 22 LTS + `pnpm@10.15.0`. |
| **`BUG-02`** | `aecba4d` / `a0006ab` | Lỗi `NetworkError` khi đăng nhập qua domain Tunnel; vote/comment theo SEO slug bị 400. | Cấu hình Next.js same-origin rewrites (`/auth/*`, `/api/*` $\rightarrow$ `127.0.0.1:10000`), `resolveThreadId` hỗ trợ slug & lazy-seed Redis vote. |
| **`BUG-03`** | `2026-11-12` (`LOG-E2E-001`) | Reload nhanh bị đăng xuất oan (`initSession` xóa token khi `429`), `authRateLimiter` chặn `GET /auth/me`, số vote chậm 5s sau reload, đổi sang tab chat rỗng còn sót tin cũ. | Phân biệt `AuthRefreshRevokedError`, tách `authRateLimiter` chỉ áp lên POST auth, thêm Redis vote overlay và reset message state theo channel. |
| **`BUG-04`** | `2026-11-12` (`LOG-V3-MEDIA-CICD`) | `Dockerfile.api.prod` chạy `tsc -b` không tạo `dist/` và thiếu `deploy/redis/execute_vote.lua`. | Thêm `**/*.tsbuildinfo` vào `.dockerignore`, copy thư mục `deploy/redis/`, bật Local Disk + S3 dual-mode trong `ZeroHopStorageService`. |
| **`BUG-05`** | `2026-11-12` (`LOG-V3-F0F1`) | Trang `/settings/sessions` crash/trống do đọc trực tiếp array thay vì `{ sessions }`. | Sửa unwrap `{ sessions }` chuẩn API contract. |
| **`BUG-06`** | `2026-11-13` (`LOG-V3-F4`) | Hook `afterAll` của `f4_admin_moderation.spec.ts` viết nhầm bảng `mod_reports`; test kiểm tra quyền dùng `page.request` thiếu `Authorization: Bearer`. | Đổi sang bảng `reports`, bắt Bearer token thực & verify `refreshToken` trả `401` + login `SUSPENDED` trả `403`. |
| **`BUG-07`** | `2026-11-13` (`471973a`) | Nội dung bài viết hiển thị raw Markdown; trang `/chat` & `/admin` bị ép vào cột `680px`. | Tích hợp `MarkdownContent` (`react-markdown` + `remark-gfm`), thêm `wide` shell (`1240px`) cho `/chat` & `/admin`, nâng cấp Dark Mode `Obsidian Indigo` & logo mới. |
| **`BUG-08`** | `2026-11-27` (`Wave R0`) | `authGuard` không chặn Access Token 15m còn hạn sau thu hồi/khóa; `CommentNode` render raw text chưa có Markdown; `f3_realtime_chat.spec.ts` `afterAll` viết nhầm cột `recipient_id` thay vì `receiver_id`. | Bổ sung `AccessContextVerifier` vào `authGuard`, dùng `MarkdownContent` cho `CommentNode` + `urlTransform` chống XSS, thêm Preview `/submit`, thống nhất `SessionsList` và sửa `receiver_id`. |
| **`BUG-09`** | `2026-11-27` (`Wave S1 / Fix-01`) | Tin nhắn gốc trong Chat trả về theo thứ tự `DESC` nên hiển thị đúng lúc gửi live nhưng bị đảo ngược thứ tự khi reload trang; DM không hydrate `otherMember`. | Đảo mảng root messages sang `ASC` (`cũ -> mới`) trong `ChatService.listMessages`, giữ offset scroll khi tải thêm tin cũ, và hydrate `otherMember` trên kênh `DIRECT`. |
| **`BUG-10`** | `2026-11-27` (`Wave S1 / Fix-02`) | Tạo nhóm chat ép thêm trực tiếp mọi thành viên vào `chat_members` không qua sự đồng ý (cả Admin lẫn User). | Bổ sung bảng `chat_group_invites` (`000009`), luồng mời `PENDING -> ACCEPTED/DECLINED/BLOCKED`, SSE `group_invite:*` và cơ chế rời nhóm. |
| **`BUG-11`** | `2026-11-27` (`Wave S1 / Update-01`) | `/submit?space=<slug>` vẫn hiện dropdown 50 Space (không scale khi có 1.000+ Space), `LeftSidebar` cắt tại 30 Space, và chọn ảnh tab `MEDIA` rồi chuyển về `TEXT` làm mất ảnh đính kèm. | Khóa ngữ cảnh Space khi có `?space=<slug>`, Searchable picker & `?joined=true` cho 1.000+ Space, giữ nguyên `uploadedMedia` xuyên suốt chuyển tab `MEDIA -> TEXT` kèm khay `attached-media-tray`. |

---

## CHƯƠNG 4: RANH GIỚI ĐÓNG BĂNG KIẾN TRÚC (ARCHITECTURAL FREEZE)

Mọi đợt tái cấu trúc cuốn chiếu (`R0` $\rightarrow$ `R4`) **bắt buộc giữ nguyên** 6 trụ cột sau:
1. **Workspace & Build Graph:** `packages/contracts` $\rightarrow$ `packages/auth-client` / `services/*` $\rightarrow$ `apps/api` & `apps/web` trên `tsc -b` và Biome.
2. **Gateway Boundary & RFC 7807:** Next.js Rewrites same-origin $\rightarrow$ Express `:10000`, validate Zod từ `@acad/contracts`, lỗi chuẩn `application/problem+json`.
3. **Auth & Session Invariants:** `scrypt` + Dual-Token Rotation + 30s Grace + Reuse Auto-Revoke + Client Mutex + live Redis revocation check.
4. **DB & Redis Core:** Migration-only forward-only (`000009`+), bảo toàn `ltree` Base36 Depth-8, `execute_vote.lua`, `audit_logs` immutability trigger và hàm `reconcile_platform_counters()`.
5. **Security & Rate Limiting:** Security headers, magic-byte upload guard, zero PII leak, tách `authRateLimiter` / `globalRateLimiter` / `interactionRateLimiter`.
6. **Cổng Nghiệm Thu:** Không đóng Wave nếu chưa đạt 100% `lint`, `typecheck`, `build`, `pnpm test`, `test:integration`, `./scripts/manage-homelab.sh deploy`, Playwright blank-user E2E và `leftover_probes = 0`.
