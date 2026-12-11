# Bất Động Sản USA (batdongsanusa.com)

Trang tiếng Việt (mặc định) với bản tiếng Anh — nút VI / EN trên đầu mỗi trang — và giao diện dùng tốt trên điện thoại, tại [batdongsanusa.com](https://batdongsanusa.com). Giản lược, theo dõi đấu giá chứng thư thuế (tax deed) tại năm khu vực:

- Pinellas
- Hillsborough
- Pasco
- Sarasota
- Spring Hill (Hernando) — nhãn khu vực là Spring Hill; danh sách mặc định gồm toàn bộ quận Hernando, có bộ lọc thành phố Spring Hill

Đây là bản rút gọn của site toàn tiểu bang, dành cho việc theo dõi gần nhà. Thư mục gốc `/workspace/vn-taxdeeds-site` không bị sửa.

## Chạy cục bộ

```bash
python3 scripts/serve.py
```

Mở http://127.0.0.1:8766/

## Cập nhật dữ liệu

Lấy dữ liệu mới nhất từ Researcher (`/workspace/tax-deed-data/`) và chỉ giữ năm quận trên:

```bash
python3 scripts/rebuild_local.py
```

Hoặc gọi trực tiếp bộ chuyển đổi:

```bash
python3 scripts/convert_listings.py \
  --listings /workspace/tax-deed-data/master_listings.json \
  --counties /workspace/tax-deed-data/counties.json
# (toàn bang: cả 67 quận; thêm --slugs a,b,c chỉ khi muốn thử vài quận)
```
