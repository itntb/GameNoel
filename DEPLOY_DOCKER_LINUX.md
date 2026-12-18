# 🎄 Hướng Dẫn Triển Khai Docker Trên Linux — Làng Tuyết Nutribiz

Tài liệu hướng dẫn đóng gói và chạy game **Làng Tuyết Nutribiz** (~50 người chơi đồng thời) bằng **Docker Compose** trên máy chủ Linux (Ubuntu / Debian / CentOS / Rocky Linux).

---

## 1. Yêu Cầu Trên Máy Chủ Linux

Đảm bảo máy chủ đã cài **Docker** và **Docker Compose plugin**:

```bash
docker --version
docker compose version
```

Nếu chưa cài trên Ubuntu/Debian, có thể cài nhanh bằng:
```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER
# Đăng xuất và đăng nhập lại SSH để áp dụng nhóm docker
```

---

## 2. Đưa Mã Nguồn Lên Máy Chủ Linux

### Cách A: Copy trực tiếp từ máy Windows bằng `scp` (PowerShell)
*(Không cần copy `node_modules` và `dist` vì Docker sẽ tự build sạch bên trong container — có sẵn `.dockerignore`)*

```powershell
# Tạo thư mục đích trên server Linux trước:
ssh user@IP_MAY_CHU "mkdir -p ~/Game_Noel"

# Copy mã nguồn lên server (bỏ qua node_modules và dist cho nhẹ):
cd "C:\Users\locnp1\OneDrive - VITADAIRY\Desktop\Game_Noel"
tar --exclude=node_modules --exclude=dist --exclude=data -czf Game_Noel.tar.gz .
scp Game_Noel.tar.gz user@IP_MAY_CHU:~/Game_Noel/
ssh user@IP_MAY_CHU "cd ~/Game_Noel && tar -xzf Game_Noel.tar.gz && rm Game_Noel.tar.gz"
```

### Cách B: Dùng Git
Push thư mục `Game_Noel` lên GitHub/GitLab nội bộ rồi `git clone` về máy chủ Linux.

---

## 3. Cấu Hình Trước Khi Chạy

Mở tệp `docker-compose.yml` trên máy chủ Linux:

```bash
cd ~/Game_Noel
nano docker-compose.yml
```

Chỉnh lại các thông số nếu cần:
* **`ADMIN_PIN`**: Đổi mã PIN mặc định `2026` thành mã bí mật của ban tổ chức (dùng để đăng nhập trang `/admin` và chế độ Chỉ Xem).
* **`ports`**: Mặc định là `"3000:3000"`. Nếu muốn chạy trực tiếp cổng `80` (không dùng Nginx), đổi thành `"80:3000"`.

---

## 4. Build & Khởi Chạy Container

```bash
cd ~/Game_Noel
docker compose up -d --build
```

Kiểm tra trạng thái container (đợi khoảng 10 giây sẽ hiện `healthy`):
```bash
docker compose ps
docker compose logs -f
```

Kiểm tra healthcheck nội bộ:
```bash
curl http://127.0.0.1:3000/api/health
# Kết quả mong đợi: {"ok":true,"status":"snowball-plaza-ready"}
```

---

## 5. Mở Cổng Tường Lửa (Firewall)

Nếu truy cập trực tiếp qua `http://<IP-MAY-CHU>:3000`:

* **Ubuntu/Debian (`ufw`):**
  ```bash
  sudo ufw allow 3000/tcp
  sudo ufw reload
  ```
* **CentOS/Rocky/RHEL (`firewalld`):**
  ```bash
  sudo firewall-cmd --permanent --add-port=3000/tcp
  sudo firewall-cmd --reload
  ```

---

## 6. Cấu Hình Nginx Reverse Proxy + WebSocket + HTTPS (Khuyên Dùng)

Nếu bạn gắn tên miền (VD: `noel.vitadairy.vn`) và HTTPS qua Nginx, **BẮT BUỘC** cấu hình chuyển tiếp WebSocket cho `/socket.io/` để 50 điện thoại chơi mượt không bị rớt kết nối:

```nginx
server {
    listen 80;
    server_name noel.yourdomain.com;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;

        # Hỗ trợ WebSocket cho Socket.IO
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";

        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        proxy_read_timeout 86400;
        proxy_send_timeout 86400;
    }
}
```

Sau đó bật HTTPS bằng Certbot (Let's Encrypt):
```bash
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d noel.yourdomain.com
```

---

## 7. Các Lệnh Quản Trị Container Thường Dùng

```bash
# Xem log trực tiếp
docker compose logs -f

# Khởi động lại server (xóa toàn bộ phòng chơi & reset về đầu)
docker compose restart

# Cập nhật khi có code mới
docker compose up -d --build

# Dừng và tắt container
docker compose down
```

---

## 8. Checklist Trước Giờ G (Sự Kiện 50 Người)

1. Mở trang quản trị **`https://noel.yourdomain.com/admin`** (hoặc `http://<IP>:3000/admin`), đăng nhập bằng `ADMIN_PIN`.
2. Kiểm tra ô **Đường dẫn cho điện thoại quét** trong mục **📱 Mã QR Mời Người Chơi** đã đúng link công khai chưa → bấm **`🖥️ Chiếu QR Lớn`** lên màn hình chính.
3. Dùng điện thoại thật (bật 4G/Wi-Fi) quét mã QR, kiểm tra vào game mượt cả màn hình dọc & ngang.
4. Bấm **`👁️ Vào Bản Đồ Chỉ Xem`** trên trang `/admin` nếu muốn chiếu màn hình toàn cảnh 60fps lên máy chiếu (kéo chuột / `WASD` / cuộn chuột zoom / bấm 9 nút khu vực).
5. Khi mọi người giao lưu, trang trí cây thông, mở hộp quà phối đồ xong → ở trang `/admin`, chỉnh thời gian ván đấu mong muốn rồi bấm **`❄️ Bắt Đầu Đại Chiến`**!
6. Hết giờ Đại Chiến, trao quà cho **🏆 TOP 3 Người Chơi Thật** ngay trên màn hình tổng kết (hoặc khung TOP 3 trên `/admin`).
