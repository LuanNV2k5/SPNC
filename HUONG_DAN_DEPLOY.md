# Demo công khai tạm thời

## Bật / tắt

1. Mở `D:\SPNC\KHOI_DONG.bat`. Lần đầu script build image production và khởi động dịch vụ.
2. Mở URL `trycloudflare.com` được in ra; đăng nhập bằng tài khoản trong `D:\SPNC\TAI_KHOAN_DEMO.txt`.
3. Khi xong, chạy `D:\SPNC\DUNG.bat`. Script dừng tunnel và container, nhưng giữ nguyên volume database/object storage.

Chỉ web/reverse proxy được bind `127.0.0.1:38180`; API, PostgreSQL, Redis, MinIO và metrics không publish cổng host. Không mở cổng Windows Firewall hoặc router. Tunnel đi ra Cloudflare; URL quick tunnel tạm thời, thay đổi khi khởi động lại và bất kỳ ai có URL đều có thể truy cập màn hình đăng nhập. Chỉ dùng dữ liệu demo.

`D:\SPNC\.env.production` và `D:\SPNC\TAI_KHOAN_DEMO.txt` chứa bí mật, bị Git ignore và giới hạn ACL cho tài khoản máy này, SYSTEM và Administrators. Không gửi file env lên chat/repo. Không xóa volume bằng `docker compose down -v`.

Quick Tunnel chỉ dành cho kiểm thử, không có SLA. [Tài liệu chính thức Cloudflare](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/).
