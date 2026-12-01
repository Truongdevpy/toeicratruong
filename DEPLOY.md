# Deploy TOEIC Ra Trường AI

## 1. Chuẩn bị VPS Ubuntu 22.04 LTS

Trỏ DNS `A` của domain về IPv4 của VPS. Chỉ thêm `AAAA` khi VPS đã chạy IPv6. Mở cổng TCP 80/443 trên firewall và giữ cổng SSH đang sử dụng. Cài Docker và Docker Compose plugin. Các lệnh Compose bên dưới dùng `sudo` để đọc `.env.production` do root quản lý.

```sh
sudo apt update
sudo apt install -y ca-certificates curl openssl caddy
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
printf 'deb [arch=%s signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu jammy stable\n' "$(dpkg --print-architecture)" | sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
sudo docker compose version
```

Nếu VPS đã có Docker Engine và `docker compose` hoạt động, dùng bản đang cài. Trên VPS cài mới, dùng kho Docker cho Ubuntu 22.04 như trên. [Docker Engine cho Ubuntu](https://docs.docker.com/engine/install/ubuntu/)

Nếu commit chuẩn bị phát hành còn ở máy Windows, tạo gói mã từ đúng commit rồi chuyển sang VPS. Gói này đủ cho hai Docker build và không mang theo lịch sử Git hay kho dữ liệu runtime.

```powershell
python scripts/package-vps-release.py 'C:\release\toeic-ubuntu'
```

Chuyển `toeic-source.tar.gz`, `toeic-course-content.tar`, `SHA256SUMS` và `RELEASE.txt` lên VPS qua SSH. Hai gói loại trừ lịch sử Git, cấu hình riêng tư và SQLite. Dùng snapshot SQLite riêng ở mục 4 nếu cần giữ tài khoản và tiến độ học.

Phiên bản cũ trên `origin/main` từng chứa SQLite có dữ liệu tài khoản. Dùng gói phát hành hoặc một checkout của commit đã kiểm tra cho VPS. Nếu lịch sử cũ từng được chia sẻ, xử lý quyền truy cập và đặt lại mật khẩu cho các tài khoản bị ảnh hưởng trước khi mở hệ thống.

## 2. Cấu hình và khởi động

Từ thư mục nhận file trên VPS, xác minh cả hai gói và giải nén.

```sh
sha256sum -c SHA256SUMS || exit 1
sudo install -d -m 0755 /srv/toeic/app
sudo tar -xzf toeic-source.tar.gz -C /srv/toeic/app
sudo install -d -o 10001 -g 10001 -m 0750 /srv/toeic/content
sudo tar -xf toeic-course-content.tar --no-same-owner -C /srv/toeic/content
sudo chown -R 10001:10001 /srv/toeic/content
cd /srv/toeic/app
```

Tại thư mục mã trên VPS, tạo `.env.production` ở lần cài đầu tiên. Đặt `FRONTEND_URL`, `PUBLIC_BASE_URL` và `ALLOWED_ORIGINS` thành `https://` + domain thực. Điền cấu hình SMTP/Resend, AI và thanh toán theo dịch vụ đang dùng. `VITE_API_BASE_URL` để trống khi frontend và API dùng chung Nginx. Biến `VITE_*` được đóng vào bản build và hiển thị được trong trình duyệt.

```sh
sudo sh -c 'if [ ! -e .env.production ] && [ ! -L .env.production ]; then
  install -m 600 deploy/production.env.example .env.production
fi'
sudo nano .env.production
sudo docker compose --env-file .env.production -f docker-compose.prod.yml config --quiet
```

Ở lần cài đầu, chạy `openssl rand -hex 48` và điền kết quả vào `JWT_SECRET`. Giữ tệp `.env.production` và cùng khóa JWT qua các lần cập nhật. `TOEIC_CONTENT_DIR` trỏ tới kho nội dung ngoài thư mục mã. Chuyển cùng phiên bản `web_ready`, `media` và `dautoeic` từ máy có dữ liệu đã kiểm tra sang VPS. Catalog và thư mục `web_ready/mock_tests` phải đi cùng nhau. Các tệp bổ sung như `master_practice_supplement.json` cũng nằm trong kho nội dung này.

Nếu máy chủ từng dùng khóa JWT mặc định cũ của dự án, thay bằng khóa mới trước khi khởi động phiên bản này. Người dùng cần đăng nhập lại sau khi đổi khóa ký.

Nếu chuyển DB từ máy khác, nhập snapshot ở mục 4 trước lần chạy đầu. Nếu dùng SQLite crawler, cung cấp bản chụp `crawler.db` trong thư mục SQLite của backend và đặt `CRAWLER_DB_PATH=/app/backend/state/crawler.db`.

```sh
sudo docker compose --env-file .env.production -f docker-compose.prod.yml build &&
sudo docker compose --env-file .env.production -f docker-compose.prod.yml run --rm --no-deps backend python -B -m production_content &&
sudo docker compose --env-file .env.production -f docker-compose.prod.yml up -d --wait --wait-timeout 300 &&
curl -fsS -H 'X-Forwarded-Proto: https' http://127.0.0.1:8080/api/ready
```

Đặt `TOEIC_CONTENT_DIR=/srv/toeic/content` khi dùng gói ở trên. Kiểm tra trước khi chạy thử quyền ghi thư mục avatar, cache, kho đề, SQLite và backup bằng đúng UID và volume của backend. Nếu báo lỗi quyền ghi sau khi chuyển kho nội dung, kiểm tra quyền sở hữu của đường dẫn được in ra. `/api/ready` trả 503 nếu kho đề thiếu hoặc rỗng. Compose dùng `FRONTEND_URL` để dựng Open Graph, sitemap và robots cho domain thật. Nếu đổi `TOEIC_HTTP_PORT`, dùng cổng đó trong lệnh curl kiểm tra cục bộ.

Với DB mới, sau khi bật HTTPS theo mục 3, đăng ký tài khoản thật rồi cấp vai trò Admin ngay trên VPS. Thay `owner@example.com` bằng đúng email vừa đăng ký.

```sh
sudo docker compose --env-file .env.production -f docker-compose.prod.yml exec backend python -c 'import sys; from sqlalchemy import update; from database import SessionLocal; from models import User; db=SessionLocal(); result=db.execute(update(User).where(User.email == sys.argv[1], User.is_active.is_(True)).values(role="admin")); assert result.rowcount == 1, "Không tìm thấy đúng một tài khoản đang hoạt động"; db.commit()' owner@example.com
```

Đăng xuất rồi đăng nhập để nhận vai trò mới. Nếu bật Google OAuth, thêm domain HTTPS vào Authorized JavaScript origins và đặt cùng Client ID ở `VITE_GOOGLE_CLIENT_ID` và `GOOGLE_OAUTH_CLIENT_ID`.

## 3. Domain và HTTPS với Caddy

Sau khi trỏ DNS cho `toeicratruong.top`, thêm khối sau vào `/etc/caddy/Caddyfile`. Nếu đổi `TOEIC_HTTP_PORT`, sửa cổng đích tương ứng. Caddy cấp và tự gia hạn chứng chỉ HTTPS.

```caddyfile
toeicratruong.top {
    reverse_proxy 127.0.0.1:8080
}
```

```sh
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
curl -fsS https://toeicratruong.top/api/ready
curl -fsS 'https://toeicratruong.top/api/tests?limit=1'
curl -fsSI https://toeicratruong.top/
curl -fsSI https://toeicratruong.top/og-toeic.jpg
```

Đăng ký webhook thanh toán theo URL hiển thị ở **Admin → Ngân hàng**. URL `/api/payments/webhook/bank-transfer` dùng `PUBLIC_BASE_URL` và `BANK_WEBHOOK_SECRET`. Tích hợp cũ dùng `/api/payments/webhook` với cấu hình xác thực tương ứng. Link đặt lại mật khẩu và website trong email lấy từ `FRONTEND_URL`. Ảnh chuyển khoản VietQR do `img.vietqr.io` tạo.

Trước khi mở các tính năng tương ứng, thử nhận email đặt lại mật khẩu, gọi AI và hoàn tất một đơn VietQR thử. Mở thử đề và ảnh trên domain thật, rồi chạy `curl -fsS -H 'Range: bytes=0-1023' -D - -o /dev/null '<URL MP3 của đề>'` để xác nhận HTTP 206.

## 4. Dữ liệu, cập nhật và sao lưu

- Compose giữ SQLite và các file WAL trong `sqlite_data`, ZIP trong `backups` và log trong `app_logs`. Media, avatar và kho đề đã chỉnh sửa nằm trong `TOEIC_CONTENT_DIR`. Giữ tên dự án Compose `toeic-production` và đường dẫn nội dung qua các lần cập nhật. `docker compose down -v` sẽ xóa các named volume của dự án.
- Với dữ liệu có sẵn, tạo ZIP bằng Admin trên máy nguồn và giải nén `platform.db` vào thư mục `import` trên VPS. Khi chưa có DB đích, dùng lệnh nhập bên dưới. Để chuyển cả media và kho đề đã chỉnh sửa, chuyển các thư mục tương ứng sang `TOEIC_CONTENT_DIR`.
- Với bản cập nhật, tải một bản sao lưu qua **Admin → Sao lưu (.zip)** trước khi lấy mã mới. Giải nén riêng gói mã. Nếu có đề hoặc media mới, đồng bộ các mục mới có chủ đích vào `TOEIC_CONTENT_DIR` để bảo toàn chỉnh sửa của Admin. Chạy lại chuỗi build, kiểm tra nội dung và khởi động ở mục 2. Sau khi chỉ cập nhật media mà image vẫn giữ nguyên, chạy `sudo docker compose --env-file .env.production -f docker-compose.prod.yml restart backend` để backend đọc lại kho vừa gắn. Giữ một replica backend với SQLite và dùng đĩa cục bộ hỗ trợ WAL.
- Backend mặc định tạo snapshot SQLite mỗi 24 giờ bằng Online Backup API. `SQLITE_BACKUP_INTERVAL_HOURS` nhận số giờ nguyên, với `0` để tắt lịch tự động. Nếu Admin tải ZIP khi một bản sao lưu đang chạy, hệ thống sẽ báo thử lại. Thư mục backup giữ 7 ZIP mới nhất, gồm `platform.db` và `tests_catalog.json` nếu danh mục tồn tại. ZIP chứa dữ liệu tài khoản, vì vậy hãy lưu bản cần giữ lâu ở nơi riêng tư ngoài VPS. Sao lưu thêm `TOEIC_CONTENT_DIR` nếu cần phục hồi upload và toàn bộ nội dung đề. Các thay đổi pool AI từ Admin nằm trong `sqlite_data/ai-settings.env` và cần lưu riêng ở nơi riêng tư nếu muốn di chuyển chúng.
- Để phục hồi vào môi trường đã có dữ liệu, dừng `backend` để đóng kết nối, sao lưu hiện trạng và khôi phục vào volume mới hoặc chuyển DB cũ cùng các tệp journal (`-wal`, `-shm`, `-journal`) ra khỏi đường dẫn chạy trước khi nhập bản chụp. Lệnh nhập kiểm tra tính toàn vẹn và bảng tài khoản trước khi đặt DB vào volume. Đưa danh mục đính kèm vào `TOEIC_CONTENT_DIR/web_ready` nếu cần khôi phục cùng phiên bản đề.

Nếu VPS đã có kho đề và media, đóng gói riêng mã của commit hiện tại từ Windows.

```powershell
python scripts/package-vps-release.py 'C:\release\toeic-update' --source-only
```

Chuyển `toeic-source.tar.gz`, `SHA256SUMS` và `RELEASE.txt` vào một thư mục nhận riêng trên VPS. Xác minh bằng `sha256sum -c SHA256SUMS`, giải nén gói mã vào `/srv/toeic/app`, rồi chạy các lệnh build và khởi động ở mục 2. Kiểm tra nội dung sẽ dùng lại `TOEIC_CONTENT_DIR` hiện có.

### Nhập snapshot SQLite

```sh
sudo chown 10001:10001 import import/platform.db
sudo chmod 0700 import
sudo chmod 0600 import/platform.db
sudo docker compose --env-file .env.production -f docker-compose.prod.yml build backend &&
sudo docker compose --env-file .env.production -f docker-compose.prod.yml run --rm --no-deps -v "$PWD/import:/import:ro" backend python -B -m sqlite_backup /import/platform.db
```

```sh
sudo docker compose --env-file .env.production -f docker-compose.prod.yml logs --tail=80 backend frontend
sudo docker compose --env-file .env.production -f docker-compose.prod.yml exec backend tail -n 80 /app/backend/logs/app.log
sudo docker compose --env-file .env.production -f docker-compose.prod.yml exec backend ls -lh /app/backend/backups
```

## Cloud có hỗ trợ containers

Dùng hai Dockerfile với build context là thư mục gốc. Đặt backend thành service private, bật ingress HTTPS cho Nginx và cấu hình các mount theo Compose. Khi DNS nội bộ khác Docker Compose, đặt `NGINX_BACKEND_UPSTREAM` thành `host:port` của API và `NGINX_BACKEND_RESOLVER` thành địa chỉ DNS resolver của nền tảng. Chỉ cho ingress đã tin cậy gửi `X-Forwarded-*`. Với PostgreSQL, cấu hình DB và driver phù hợp với nền tảng, rồi dùng dịch vụ sao lưu của PostgreSQL. Nút ZIP trong Admin dành cho SQLite trên đĩa.
