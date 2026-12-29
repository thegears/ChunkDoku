# ChunkDoku — AGENTS.md

## Proje Özeti
**ChunkDoku**, sonsuza genişleyen (Samurai mantığı, 3x3 köşe çakışmalı) modüler bir Sudoku web oyunudur.

## Teknoloji & Kısıtlar
- **Yığın:** Vanilla HTML5, CSS3, JS (ES Modules). Sıfır dış kütüphane.
- **Render:** Tek tam ekran `<canvas>`.
- **Hedef:** Masaüstü + mobil dokunmatik (`touch-action: none`).

## Mimari & Modülerlik Kuralları (KESİN)
- **Tek dosyada kod toplama.** Her sorumluluk kendi modülünde kalır:
  - `index.html` — Sadece Canvas, HUD butonları ve 1-9 tuş takımı iskeleti.
  - `style.css` — Tema, mobil düzen, `touch-action: none`.
  - `src/main.js` — Uygulama başlatma, döngü ve modüller arası köprü.
  - `src/state.js` — `chunks` Map, global `"gx,gy"` hücre koordinatları, `localStorage` kayıt/yükleme.
  - `src/generator.js` — Kısıtlamalı backtracking Sudoku çözücü ve chunk üretici.
  - `src/camera.js` — Pan, zoom ve ekran ↔ dünya koordinat dönüşümleri.
  - `src/renderer.js` — Frustum culling (sadece görünür chunk'ları çizme) ve görsel stil.
  - `src/input.js` — Fare/dokunmatik ayrımı (tap < 6px, drag > 6px), pinch-zoom ve klavye.
- **Tek gerçek kaynak (Single Source of Truth):** Global hücre anahtarı `"gx,gy"` (`gx = cx*6 + col`, `gy = cy*6 + row`). Ortak 3x3 köşeler iki chunk tarafından da aynı hücreden okunur/yazılır.
- **Modülerlik yaklaşımı:** Sabit satır sınırı yok. Her dosya tek ve net bir sorumluluğa sahip olmalı; bağlam/hafıza verimliliği için bir dosya birden fazla ilgisiz sorumluluk üstlendiğinde mantıklı alt modüllere böl (örn. `src/storage.js`).
- **Küçük adımlar:** Özellik eklerken sadece ilgili dosyayı düzenle, çalışan diğer modülleri baştan yazma.

## Değişmez Oyun Kuralları
- Adım = **6 hücre** (komşu 9x9 chunk'lar 3x3 köşe çakıştırır).
- Ortada `(0,0)` chunk'ı açık başlar; tamamen doğru çözüldüğünde 4 komşu yön açılır.
- Yeni chunk üretilirken ortak 3x3 köşedeki sayılar `fixed: true` olarak korunur, kalanlar boşaltılır.
- Hatalı girişler kırmızımsı vurguyla gösterilir.

## Hafıza / Durum
- [x] Mimari & isim belirlendi (`ChunkDoku`)
- [x] MVP iskeleti ve çalışan `(0,0)` + komşu genişlemesi
- [ ] Mobil pinch-zoom & tap/drag hassasiyet ayarı
