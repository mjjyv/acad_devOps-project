# Ma Trận Kiểm Soát 8 Phân Hệ & Đối Chiếu MECE (`functions.md`) v3.0

> **Mã tài liệu:** `ROADMAP-MODULES-MATRIX`  
> **Dự án:** Acad DevOps Fullstack Monorepo (**SYNAPSE Engine v3.0.0**)  
> **Khung chuẩn đối chiếu:** [`SYSTEM ANALYSIS & DESIGN LIFECYCLE FRAMEWORK.md`](file:///home/debv/Documents/100_academy/acad_it_devOps/acad_devOps_project/docs/SYSTEM%20ANALYSIS%20%26%20DESIGN%20LIFECYCLE%20FRAMEWORK.md) · [`docs/notes/functions.md`](file:///home/debv/Documents/100_academy/acad_it_devOps/acad_devOps_project/docs/notes/functions.md)  
> **Sổ tay Quy tắc & Edge-Cases:** [`05_business_rules_edge_cases_and_bugfix_ledger.md`](file:///home/debv/Documents/100_academy/acad_it_devOps/acad_devOps_project/docs/03_standards_and_contracts/05_business_rules_edge_cases_and_bugfix_ledger.md)  
> **Skill nghiệm thu bắt buộc:** [`.agents/skills/real-user-e2e-verification/SKILL.md`](file:///home/debv/Documents/100_academy/acad_it_devOps/acad_devOps_project/.agents/skills/real-user-e2e-verification/SKILL.md)

---

## 1. MA TRẬN HIỆN TRẠNG THỰC TẾ THEO 6 TIÊU CHUẨN

*(Chú thích: `[x]` Đạt qua kiểm thử thực tế | `[/]` Đã có nền nhưng cần mở rộng thêm ở Waves R1–R4 | `[ ]` Chưa triển khai)*

| Phân Hệ (Modules) | C1: DB & Consistency | C2: API Contract | C3: Security | C4: SAD Diagrams | C5: Real-User E2E | C6: UI/UX | Trạng Thái & Ghi Chú Xác Minh |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **M1: Identity, Auth & User Search** | `[x]` | `[x]` | `[x]` | `[x]` | `[x]` | `[x]` | `pg_trgm`, `authRateLimiter` tách bạch, `authGuard` kiểm tra live revocation/status (`Wave R0`); Wave R1 mở rộng Profile Edit, Password Reset, 2FA TOTP & `SPACE_MOD` |
| **M2: Spaces, Explore & Threads** | `[x]` | `[x]` | `[x]` | `[x]` | `[x]` | `[x]` | `000008` hỗ trợ `MEDIA` thật, Markdown GFM + `/submit` Preview (`Wave R0`); Wave R2 mở rộng Edit/Revisions, Draft/Schedule, Poll & Category/Tags |
| **M3: Nested Comments (`ltree`)** | `[x]` | `[x]` | `[x]` | `[x]` | `[x]` | `[x]` | Trigger `000007` trừ `comment_count` khi soft-delete, `MarkdownContent` trên comment (`Wave R0`); Wave R3 thêm Accepted Answer, Reactions & Sort |
| **M4: Atomic Voting & Karma** | `[x]` | `[x]` | `[x]` | `[x]` | `[x]` | `[x]` | 100% vote thật Lua + Redis live overlay `resolveViewerThreadState`; Wave R4 nối `karma_score` vào ngưỡng đặc quyền |
| **M5: Feeds (`Home`/`Popular`) & Discovery** | `[x]` | `[x]` | `[x]` | `[x]` | `[x]` | `[x]` | `Home` / `Popular` / `/explore`; Wave R3 bổ sung Full-Text Search `tsvector` (`/search`), Follow & Hệ thống Thông báo SSE |
| **M6: Realtime Chat & Requests** | `[x]` | `[x]` | `[x]` | `[x]` | `[x]` | `[x]` | Kênh `DIRECT`/`GROUP`, `NewChatModal`, `ChatRequests` (Incoming & Sent), gửi ảnh thật, UI `/chat` mở rộng 1240px & `f3_realtime_chat.spec.ts` Pass |
| **M7: Moderation & Admin Console** | `[x]` | `[x]` | `[x]` | `[x]` | `[x]` | `[x]` | `/admin` 5-tabs RBAC, Inline Mod Toolbar, My Reports, `audit_logs` bất biến & `f4_admin_moderation.spec.ts` Pass; Wave R4 bổ sung Auto-Mod & Auto-Hide |
| **M8: Homelab & Playwright E2E Gate** | `[x]` | `[x]` | `[x]` | `[x]` | `[x]` | N/A | Suite `f0_f1_shell`, `f2_community_media`, `f3_realtime_chat`, `f4_admin_moderation` + đối soát Postgres/Redis `leftover_probes = 0` |
