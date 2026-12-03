Trong kiến trúc của hệ thống diễn đàn và mạng xã hội thảo luận (như Reddit, Discourse, Facebook Groups), **Space** (còn gọi là Subreddit, Category, Group hoặc Community) là đơn vị tổ chức cộng đồng trung tâm.

Cấu trúc dữ liệu, mối quan hệ của User với Space và các điều kiện vận hành được phân tách theo nguyên tắc MECE thành 3 phần:

### 1. Cấu trúc thông tin của một Space

Một thực thể Space độc lập bao gồm 4 nhóm thuộc tính cốt lõi:

- **Định danh & Hiển thị:** Tên duy nhất (Slug/URL), tên hiển thị, mô tả ngắn, ảnh đại diện (Avatar), ảnh bìa (Banner) và trạng thái hoạt động (Active/Archived).
- **Phân loại & Chủ đề (Topics):**
    - *Chủ đề chính (Primary Topic):* Lĩnh vực cốt lõi của Space (ví dụ: Công nghệ, Tài chính, Nhiếp ảnh).
    - *Bộ thẻ nội bộ (Post Flairs/Tags):* Danh sách các nhãn phân loại con chỉ áp dụng riêng cho các bài viết trong Space đó (ví dụ: `[Hỏi đáp]`, `[Thảo luận]`, `[Tin tức]`).

- **Quy tắc & Cấu hình (Rules & Settings):** Bộ nội quy cộng đồng (Rules), định dạng bài viết cho phép (chỉ văn bản, cho phép ảnh/link), và chế độ kiểm duyệt tự động (Auto-moderation).
- **Chế độ truy cập (Privacy Mode):**
    - *Công khai (Public):* Ai cũng xem và tương tác được.
    - *Hạn chế (Restricted):* Ai cũng xem được, nhưng chỉ thành viên được duyệt mới được đăng bài.
    - *Riêng tư (Private):* Chỉ thành viên được mời/duyệt mới tìm thấy và xem được nội dung.

### 2. Mối quan hệ giữa User và Space

Mối quan hệ này là quan hệ **Nhiều - Nhiều (Many-to-Many)**, được quản lý thông qua một bảng trung gian (`Space_Memberships`) với 4 trạng thái/vai trò tách biệt:

| Cấp độ quan hệ                                           | Bản chất mối quan hệ                                                              | Phạm vi tương tác mặc định                                                                                                  |
| -------------------------------------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **1. Khách / Không tham gia (Guest / Non-member)**       | Chưa nhấn tham gia (Join) hoặc theo dõi (Follow).                                 | Chỉ đọc và tìm kiếm nội dung (nếu Space ở chế độ Public/Restricted). Không nhận thông báo từ Space.                         |
| **2. Thành viên / Người theo dõi (Member / Subscriber)** | Đã nhấn tham gia Space; nội dung từ Space xuất hiện trên bảng tin (Feed) cá nhân. | Đăng bài viết (Post), bình luận (Comment), bình chọn (Upvote/Downvote) và báo cáo vi phạm (Report).                         |
| **3. Điều hành viên (Moderator)**                        | Được chủ sở hữu chỉ định để quản lý vận hành hàng ngày trong phạm vi Space.       | Ghim bài (Pin), khóa bình luận (Lock), xóa bài/bình luận vi phạm, cấm (Ban/Mute) user khỏi Space và duyệt yêu cầu tham gia. |
| **4. Chủ sở hữu / Người tạo (Owner / Creator)**          | Người khởi tạo Space hoặc được chuyển nhượng quyền cao nhất.                      | Toàn quyền của Moderator, cộng thêm quyền sửa thông tin/cài đặt Space, bổ nhiệm/bãi nhiệm Moderator và chuyển quyền sở hữu. |

*(Lưu ý: Ngoài mối quan hệ thành viên, hệ thống còn lưu trạng thái **Restricted/Banned** — đánh dấu user bị cấm tương tác tạm thời hoặc vĩnh viễn trong một Space cụ thể).*

### 3. Điều kiện để Tạo và Tương tác với Space

Để chống spam và đảm bảo chất lượng cộng đồng, hệ thống áp đặt các điều kiện kiểm tra (Gatekeeping Rules) ở 3 giai đoạn:

#### A. Điều kiện tạo Space mới (Space Creation)

- **Định danh hợp lệ:** Tài khoản đã xác thực email/số điện thoại, không trong trạng thái bị khóa toàn hệ thống.
- **Ngưỡng thâm niên (Account Age):** Tài khoản phải được tạo tối thiểu $X$ ngày (ví dụ: 30 ngày) để ngăn tài khoản ảo chiếm dụng tên miền đẹp.
- **Ngưỡng uy tín (Reputation / Karma):** User phải đạt một mức điểm đóng góp tối thiểu từ việc đăng bài/bình luận ở các Space khác.
- **Giới hạn số lượng:** Mỗi user chỉ được tạo tối đa $N$ Space trong một khoảng thời gian nhất định.

#### B. Điều kiện tham gia Space (Joining)

- **Với Space Public:** Không có điều kiện ràng buộc (nhấn nút là thành thành viên ngay lập tức).
- **Với Space Restricted / Private:** User phải gửi yêu cầu tham gia (Request to Join), trả lời câu hỏi sàng lọc (nếu có) và chờ Moderator phê duyệt.
- **Điều kiện loại trừ:** User không nằm trong danh sách đen (Ban list) của Space đó.

#### C. Điều kiện tương tác nội dung (Posting & Commenting)

- **Trạng thái thành viên:** Phải là Member (đối với Space Restricted/Private) hoặc bất kỳ user đã đăng nhập nào (đối với Space Public).
- **Ngưỡng tín nhiệm cục bộ (Space-specific Thresholds):** Moderator có thể thiết lập bộ lọc yêu cầu user phải có tối thiểu $Y$ điểm uy tín hoặc thâm niên mới được đăng bài (thường áp dụng để chặn bot).
- **Tuân thủ định dạng & Nhãn (Flair/Topic):** Bài viết bắt buộc phải gắn ít nhất một Topic/Flair của Space nếu cài đặt Space yêu cầu, và không chứa từ khóa nằm trong danh sách cấm của Space.
- **Hàng đợi kiểm duyệt (Mod Queue):** Với thành viên mới hoặc bài viết chứa liên kết ngoài, bài đăng có thể bị giữ ở trạng thái `Pending` chờ Moderator duyệt trước khi hiển thị công khai.
