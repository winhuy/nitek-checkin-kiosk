# NITEK Facepass Kiosk Bridge (3A Hardware & Anti-Spoof Acceleration)

Dịch vụ Python chạy cục bộ trên máy Kiosk (PC có camera Windows Hello IR hoặc Seeed reTerminal DM CSI), cung cấp tăng tốc nhận diện **Facepass SFace 128-D + YuNet**, chống giả mạo 2D/Moiré/điện thoại và hỗ trợ Windows Hello IR.

> Dịch vụ này hoàn toàn độc lập với hệ thống điểm danh lớp học gốc. Web NITEK tự động ưu tiên Bridge nếu có ở `http://127.0.0.1:5055`, hoặc chạy thuần WebAssembly nếu chưa bật Bridge.

## Cài đặt & Chạy

```bash
cd facepass-bridge
pip install -r requirements.txt
cp .env.example .env   # (hoặc điền khóa Supabase của dự án NITEK)
python server.py
```

### Tùy chọn dòng lệnh
- `--port 5055` — đổi cổng HTTP (mặc định `5055`).
- `--camera` — bật vòng lặp camera phần cứng trực tiếp (hỗ trợ cả RGB + Windows Hello IR nếu có) để xuất `/api/facepass/stream.mjpg`.

## API Endpoints
- `GET /api/facepass/health` — Kiểm tra trạng thái bridge, số template đã nạp, chế độ IR.
- `POST /api/facepass/reload` — Tải lại template từ Supabase `facepass_profiles` / `club_members`.
- `POST /api/facepass/analyze-frame` — Nhận ảnh JPEG base64, trả về danh sách khuôn mặt kèm kết quả nhận diện & cảnh báo gian lận.
