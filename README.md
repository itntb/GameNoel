# ❄️ Ngôi Làng Tuyết & Đại Chiến Noel (50 Người Chơi Online)

Game web online multiplayer 2D thời gian thực dành cho tiệc Giáng Sinh (~50 người chơi cùng lúc trong **1 Ngôi Làng chung duy nhất**), tối ưu cho cả **điện thoại** (quét mã QR vào chơi ngay) và **PC**.

## Tính Năng Nổi Bật

1. **Bản Đồ Rộng `3200 × 2400` với 9 Khu Vực Lễ Hội & Mini-map:**
   - 🎄 **Quảng Trường Cây Thông Khổng Lồ** & **🎁 Rương Quà Bí Mật**
   - ⛸️ **Hồ Băng Trượt Khổng Lồ** (trượt có quán tính)
   - 🔥 **Trại Lửa Ấm Áp**
   - 🎁 **Xưởng Quà Santa**
   - 🦌 **Bãi Xe Tuần Lộc**
   - ⛄ **Công Viên Người Tuyết**
   - 🍬 **Rừng Kẹo Gậy**
   - ☕ **Quán Cacao Nóng**
   - 🎆 **Đồi Pháo Hoa Ngắm Sao** (bắn pháo hoa nhanh gấp đôi!)
2. **Đố Vui Giáng Sinh Nhanh Khi Nhặt Đồ Trang Trí:**
   - Chạm vào món đồ trang trí rải rác khắp làng sẽ hiện 1 trong **25 câu hỏi Giáng Sinh siêu dễ**; trả lời đúng để nhặt mang về trang trí Cây Thông Khổng Lồ!
3. **🎁 Bốc Thăm Con Số Quà Bí Mật (Tự Đăng Ký Khi Vào Game):**
   - Lúc mới vào game, người **có chuẩn bị quà bên ngoài** chỉ cần nhập **Nickname + Số dán trên hộp quà của mình**.
   - Người **không chuẩn bị quà** chỉ cần nhập **Nickname** (để trống ô số quà) để vào chơi thẳng và nhận **Lời Chúc Giáng Sinh**.
   - Khi mọi người vào đủ, Admin (PIN mặc định `2026`) bấm **🔀 Khóa & Xáo Trộn (Mở Bốc Thăm)** — thuật toán **Derangement** đảm bảo **100% không ai bốc trúng số quà của chính mình** và kết quả hiển thị **riêng tư tuyệt đối** trên màn hình từng người.
4. **📱 Quét Mã QR & Chơi Mượt Trên Điện Thoại:**
   - Nút **📱 QR** tạo mã QR ngay tại màn hình sảnh chờ và trong game để mọi người quét camera điện thoại vào chơi ngay.
   - Joystick cảm ứng, nút hành động lớn, nút bật/tắt Chat & Biểu cảm gọn gàng.
5. **❄️ Đại Chiến Ném Tuyết & Bot Tuyết AI:**
   - Chủ phòng có thể chuyển giữa **Quảng Trường Noel** và **Đại Chiến Ném Tuyết** (Đội Đỏ vs Đội Xanh, 3 HP, đóng băng/rã đông, 4 Power-ups, hỗ trợ `+ Bot` / `- Bot`).

---

## Triển Khai Bằng Docker

1. Đổi `ADMIN_PIN` trong `docker-compose.yml` (mặc định `2026`).
2. Chạy lệnh:
   ```bash
   docker compose up -d --build
   ```
3. Mở `http://<IP-MAY-CHU>:3000`, bấm **📱 Hiện Mã QR Mời Bạn** chiếu lên màn hình để mọi người quét vào chơi!

## Chạy Cục Bộ (Local)

```powershell
npm.cmd install
npm.cmd run build
node dist/server/server/index.js
```
Truy cập **http://localhost:3000**.
