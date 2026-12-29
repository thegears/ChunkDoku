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
  - `src/state.js` — `chunks` Map, global `"gx,gy"` hücre koordinatları, can/enerji/kombo, aktif chunk takibi ve kayıt bağlantıları.
  - `src/storage.js` — Ayrılmış `localStorage` anahtarları (`chunkdoku_save_v1`, `chunkdoku_settings_v1`, `chunkdoku_flags_v1`).
  - `src/generator.js` — Kısıtlamalı backtracking Sudoku çözücü ve chunk üretici.
  - `src/camera.js` — Pan, zoom, `cubic-bezier(0.22, 1, 0.36, 1)` geçiş animasyonu ve ekran ↔ dünya dönüşümleri.
  - `src/renderer.js` — Frustum culling (sadece görünür chunk'ları çizme), Boss rozeti, hata shake/flash ve görsel stil.
  - `src/fog.js` — Yarım çözünürlüklü offscreen canvas ile tüm viewport'u kaplayan sis/bulut (Fog of War) maskesi ve dağılma animasyonu.
  - `src/input.js` — Fare/dokunmatik ayrımı (tap < 6px, drag > 6px), pinch-zoom, klavye ve input kilidi koruması (`pointercancel`, `touchend`, `blur`, `visibilitychange`).
  - `src/modals.js` — Pause, Ayarlar, etkileşimli Nasıl Oynanır, Game Over / Victory modalları ve `800ms` geçiş kilidi failsafe.
  - `src/devTools.js` — Sadece `window.location.hostname.startsWith("10.")` iken Pause menüsüne eklenen DEV araçları.
  - `src/relics.js` — 5 pasif yadigar, 4 nadirlik seviyesi (`common`/`rare`/`epic`/`legendary`), bölge/Boss ağırlıklı ödül seçimi ve X-Ray aday hesaplayıcı.
  - `src/fx.js` — Blur kullanmayan mobil performanslı efekt yöneticisi (doğru hamle scale-pop, satır/sütun/3×3 glow sweep, kalkan kırılma ve parıltı patlamaları).
  - `src/atlas.js` — Sis arkasındaki deterministik fantezi harita illüstrasyonları (dağ, kule, pusula gülü, deniz yılanı/ejderha, uçan ada, kesik rota), bölge zorluğu köşe mühürleri/pulse aura, vignette ve ambient parçacıklar.
  - `src/meta.js` — Kalıcı yükseltme tanımları (Dayanıklılık, Keskin Göz, Hazine Avcısı, İlk Kalkan), maliyet ve bonus hesaplayıcıları.
  - `src/regions.js` — Nadirliğe göre merkezden uzaklaşan **50** benzersiz keşif bölgesi (`common`/`rare`/`epic`/`legendary`) ve deterministik Voronoi haritalayıcısı.
  - `src/i18n.js` — Anlık `TR | EN` dil değiştirici ve statik DOM çeviri sözlüğü.
  - `src/audio.js` — Web Audio API tabanlı sıfır-bağımlılıklı SFX sentezleyici ve `navigator.vibrate` haptik geri bildirim modülü.
  - `src/pwa.js` — Service Worker kaydı (`sw.js`), `beforeinstallprompt` kurulum yönetimi, standalone algılama ve iOS Safari yönlendirmesi.
  - `src/modes.js` — Deterministik tarih seed'li **Günlük Bulmaca (Daily Chunk)** üreticisi ve günlük biyom seçicisi.
  - `src/hints.js` — Öğretici **Akıllı İpucu (Smart Hint)** analizörü (Tek Aday / Naked Single, Gizli Tek / Hidden Single, En Az Aday).
- **Tek gerçek kaynak (Single Source of Truth):** Global hücre anahtarı `"gx,gy"` (`gx = cx*6 + col`, `gy = cy*6 + row`). Ortak 3x3 köşeler iki chunk tarafından da aynı hücreden okunur/yazılır.
- **Modülerlik yaklaşımı:** Sabit satır sınırı yok. Her dosya tek ve net bir sorumluluğa sahip olmalı; bağlam/hafıza verimliliği için bir dosya birden fazla ilgisiz sorumluluk üstlendiğinde mantıklı alt modüllere böl (örn. `src/storage.js`).
- **Küçük adımlar:** Özellik eklerken sadece ilgili dosyayı düzenle, çalışan diğer modülleri baştan yazma.
- **Geçmiş kaydı:** Bundan sonra yapılan her anlamlı değişikliği bu dosyadaki `Değişiklik Geçmişi` bölümüne kısa ve net bir madde olarak ekle.

## Değişmez Oyun Kuralları
- Adım = **6 hücre** (komşu 9x9 chunk'lar 3x3 köşe çakıştırır).
- Ortada `(0,0)` chunk'ı açık başlar; tamamen doğru çözüldüğünde 4 komşu yön açılır.
- Yeni chunk üretilirken ortak 3x3 köşedeki sayılar `fixed: true` olarak korunur, kalanlar boşaltılır.
- Hatalı girişler kırmızımsı vurguyla gösterilir.

## Hafıza / Durum
- [x] Mimari & isim belirlendi (`ChunkDoku`)
- [x] MVP iskeleti ve çalışan `(0,0)` + komşu genişlemesi
- [x] Mobile-first düzen, `100dvh`, alt tuş takımı ve güvenli alan boşlukları
- [x] Input kilidi koruması (`pointercancel`, `touchend`, `mouseleave`, `blur`, `visibilitychange`, `try/catch` releasePointerCapture, failsafe timeout)
- [x] Pause, Ayarlar, etkileşimli Nasıl Oynanır (`tutorialSeen`) ve `10.*` yerel IP DEV bölümü
- [x] Koyu slate blueprint tema, sis/bulut (Fog of War cutout maskesi) ve `680ms` dağılma animasyonu
- [x] Roguelike HUD (HP, Enerji, Kombo, 3 kilitli Yadigar/Relic slotu), 5. chunk Boss, Victory / Game Over döngüsü
- [x] Aktif kareye dön (`⌖`) butonu (`cubic-bezier(0.22, 1, 0.36, 1)`)
- [x] GitHub deposu bağlandı (`main` → `https://github.com/thegears/ChunkDoku`)
- [x] Yadigar (Relic) slotlarının aktif mekanikleri
- [ ] Mobil cihazda son pinch-zoom & tap/drag hassasiyet ayarı

## Değişiklik Geçmişi
- **2026-12-29 (`abcf793`):** ChunkDoku MVP tüm modüllerle oluşturuldu: mobile-first koyu slate blueprint arayüz, tam viewport bulut/sis (Fog of War) ters kırpma maskesi ve dağılma animasyonu, aktif kareye dön butonu, 3 can / Enerji / Kombo / 5. chunk Boss / Victory & Game Over döngüsü, ayrılmış `localStorage` anahtarları (`save`, `settings`, `flags`), `10.*` DEV test araçları ve `origin/main` push.
- **2026-12-29 (`4a944ae`):** `AGENTS.md` güncellendi; aktif modül listesi, güncel durum ve kalıcı değişiklik geçmişi kuralı eklendi.
- **2026-12-29 (`ae17236`):** Yadigar / Eklenti (Relic) sistemi eklendi (`src/relics.js`): 3 aktif slot, 5 pasif yadigar (Kalkan, Radar, Kombo Ustası, X-Ray, Yedek Can), chunk sonrası Yadigar Seçim Modalı (`z-index: 65`), Pause → Yadigarlar alt ekranı (`z-index: 60`), DEV `"Yadigar Seç"` butonu ve `chunkdoku_save_v1` run kaydı.
- **2026-12-29 (`516c1bf`):** Zorluk / Ödül Bölgeleri (`ZONE_TIERS`) eklendi (`src/constants.js`, `src/state.js`, `src/renderer.js`, `src/storage.js`, `src/main.js`): Standart (`1x`, mavi/cyan), Riskli (`2x`, amber/turuncu, yüksek yadigar şansı) ve Çekirdek/Elit (`Yadigar`, kırmızı/mor, garanti yadigar + 3x ödül). `(0,0)` her zaman Standart, her 5. chunk Boss/Elit.
- **2026-12-29 (`1238358`):** Yadigar Nadirlik Sistemi (`RARITY_TIERS`, bölge/Boss ağırlıklı düşme) ve görsel efekt/juice katmanı (`src/fx.js`) eklendi: Sıradan/Nadir/Epik/Efsanevi renkli glow & rozetler, doğru hamle scale-pop, tamamlanan satır/sütun/3×3 glow sweep, kalkan kırılma ve yadigar/chunk açılış parçacık patlamaları (`prefers-reduced-motion` uyumlu, `filter: blur()` yok).
- **2026-12-29 (`0f9391d`):** Fantezi kartografi / illüstrasyonlu sis estetiği (`src/atlas.js`) eklendi: sis maskesi içine gömülü deterministik sıra dağlar, antik kuleler, pusula gülü, deniz yılanı/ejderha silüeti, uçan adalar ve kesik harita rotaları; zorluğa özel köşe mühürleri/pulse aura (`♛ BOSS`, `◈ YADİGAR`), tahta iç derinlik gölgesi, vignette ve ambient parçacıklar (`prefers-reduced-motion` ve frustum culling uyumlu).
- **2026-12-29 (`d311d02`):** Ana Menü (`z-index: 50`), Kalıcı Yükseltmeler Mağazası (`src/meta.js`, `z-index: 62`) ve Pause → *"Ana Menüye Dön"* akışı eklendi: `metaCurrency` (Öz) & 4 kalıcı geliştirme (Dayanıklılık, Keskin Göz, Hazine Avcısı, İlk Kalkan) `chunkdoku_flags_v1` içinde eski kayıtlarla uyumlu saklanır; yeni run başlatıldığında korunur. DEV menüsüne `"+100 Öz"` testi eklendi.
- **2026-12-29 (`d074371`):** 36 özgün keşif bölgesi/biyom (`src/regions.js`) ve **Keşifler / Atlas** ekranı eklendi (`z-index: 62`): deterministik Voronoi dağılımı, biyom renkli bulutlar (`src/fog.js`), bölgeye özel sis silüetleri (`src/atlas.js`), yeni bölge keşif bildirimi + kalıcı Öz ödülü ve `discoveredRegions` kalıcı kaydı (`chunkdoku_flags_v1`, yeni run'da silinmez).
- **2026-12-29 (`20fc29c`):** Ana Ekran taktiksel koyu kart tasarımıyla yenilendi (üst bilgi şeridi, SVG logo, cyan/mavi gradient **Devam Et** kartı, **Bölgeler/Atlas** & **Yükseltmeler** 2'li kartları, gelecek mod şeridi, 5'li alt ikon menüsü ve **İstatistikler** modalı) ve oyun döngüsü **saf sonsuz keşif (Endless Expansion)** yapısına geçirildi: Victory kesintisi kaldırıldı, her 5. chunk yüksek ödüllü **Dönüm Noktası (`♛ DÖNÜM`)** oldu, `maxDist` / `bestMaxDist` / `runNewRecord` takibi ve Game Over yeni rekor vurgusu eklendi.
- **2026-12-29 (`4b96efb`):** Game Over (Can 0) ekranı detaylı **Keşif Raporu / Run Özeti** haline getirildi: çözülen board sayısı, bu run'da kazanılan kalıcı Öz (`runMetaEarned`), en uzak mesafe (`maxDist`), en yüksek kombo (`maxCombo`), bu run'da keşfedilen bölgelerin renkli rozetleri (`runDiscoveredRegions`) ve toplanan nadirlik renkli yadigarlar.
- **2026-12-29 (`ca866e1`):** Bölge seti nadirliğe göre merkezden uzaklaşan **50 benzersiz biyoma** genişletildi (`src/regions.js`): `12` common (`minDist 0–3`), `14` rare (`4–7`), `14` epic (`8–12`), `10` legendary (`13–20`). Eski `origin_haven` kayıtları otomatik `meadow_origin` olarak taşınır; Atlas modalı (`X/50`) nadirliğe göre gruplanır.
- **2026-12-29 (`12f6c24`):** Taktiksel 4 kartlı **Ayarlar** modalı eklendi (`01 DİL`, `02 SES & HAPTİK`, `03 OYNANIŞ`, `04 GÖRÜNÜM`): anlık `TR | EN` çeviri (`src/i18n.js`), Web Audio SFX + ses slider (`0–100%`) + `navigator.vibrate` haptik (`src/audio.js`), tamamlanan sayıları soldurma (`autoDimDigits`), kronometre (`showTimer`), anında hata kontrolü (`showErrors`), arka plan efektleri toggle (`bgEffects`) ve 2 adımlı **Tüm İlerlemeyi Sıfırla** onayı. Ayarlar `chunkdoku_settings` anahtarında saklanır.
- **2026-12-29 (`7f82a7b`):** Sis içi bölge görselliği yükseltildi (`src/regions.js`, `src/atlas.js`, `src/renderer.js`): `getVisibleRegionCenters(bounds)` ile her Voronoi bölge merkezine özel büyük çok katmanlı illüstrasyonlar (`lightning`+tapınak sütunları, `flame`+volkanik zirve, `trident`+girdap, `moon`, `gate`, `wing`, `spiral`, `sun`, `cloud` vb.) ve sis üstünde `🔒 Uzaklık: X` / `ikon + Bölge Adı` etiketleri eklendi (`bgEffects` kapalıyken gizlenir, frustum culling ve `prefers-reduced-motion` uyumlu).
- **2026-12-29 (`4f29a33`):** Genişleme mantığı **tek yön seçimi (Single-Path Commit)** yapısına geçirildi (`hasExpandedFrom: true`).
- **2026-12-29 (`757447c`):** Genişleme mantığı **Board Başına 1 Genişleme Hakkı (Frontier Selection, `canExpand`)** yapısına çevrildi (`src/state.js`, `src/storage.js`, `src/renderer.js`, `src/main.js`): kalıcı `hasExpandedFrom` kilidi kaldırıldı; `canExpand === true` iken şimdiye kadar çözülmüş tüm chunk'ların boş `+` komşuları açılır, bir yeni chunk seçildiğinde `canExpand = false` olup diğerleri geçici olarak kilitlenir (`chunkdoku_save_v1` içinde saklanır).
- **2026-12-29 (`b126dc8`):** Öğretici (**Nasıl Oynanır**) modalı `TR | EN` uyumlu **5 adımlı görsel stepper** haline getirildi (`src/i18n.js`, `src/modals.js`, `index.html`, `style.css`).
- **2026-12-29 (`568d794`):** Tam `TR | EN` i18n denetimi ve uçtan uca test/debug tamamlandı (`src/i18n.js`, `index.html`, `src/modals.js`, `src/main.js`).
- **2026-12-29 (`c3c83d1`):** **Bölge Atlası** ve **Yadigar Kodeksi** modalları taktiksel **Codex** tasarımına geçirildi (`index.html`, `style.css`, `src/modals.js`, `src/i18n.js`).
- **2026-12-29 (`18a4c15`):** Tam özellikli **PWA** desteği eklendi (`icons/*`, `manifest.webmanifest`, `sw.js`, `src/pwa.js`).
- **2026-12-29 (`537d2e2`):** **İpucu (Hint)** ve **Sabit Can (HP)** ekonomisi güncellendi (`1` ücretsiz + dinamik artan ücret, `extra_life` → `sage_lens`, `sw.js` `v2`).
- **2026-12-29 (`0dcec94`):** **Duraklatma (Pause)** modalı taktiksel koyu slate/cyan Codex tasarımına geçirildi (`index.html`, `style.css`, `src/modals.js`, `src/i18n.js`, `src/main.js`, `sw.js` `v3`).
- **2026-12-29 (`e5b0aa4`):** **Günlük Bulmaca (Daily Chunk)** ve **Serbest Keşif (Zen)** modları aktif edildi (`src/modes.js`, `sw.js` `v4`).
- **2026-12-29:** **İpucu (Hint)** sistemi 2 aşamalı **öğretici (Smart / Guided Hint)** akışına yükseltildi (`src/hints.js`, `src/state.js`, `src/renderer.js`, `src/i18n.js`, `index.html`, `style.css`, `src/main.js`, `sw.js` `v5`): Tek Aday, Gizli Tek (3×3/satır/sütun) ve En Az Aday tespiti, amber tahta vurgusu, kompakt açıklama kartı (**Uygula / Kapat**), ücretin yalnızca kart açılışında kesilmesi ve tam `TR | EN` desteği.
- **2026-12-29:** 3 görsel/his iyileştirmesi (**juice**) eklendi (`src/constants.js`, `src/fx.js`, `src/renderer.js`, `src/audio.js`, `src/i18n.js`, `index.html`, `style.css`, `src/main.js`, `sw.js` `v6`): yüksek kontrastlı seçili sayı vurgusu (cyan ton + ince parlak iç çerçeve + kalın/parlak rakam), satır/sütun/3×3 kutu tamamlamada `35ms` gecikmeli dalga animasyonu (`scale` + `translateY` + glow, `prefers-reduced-motion` uyumlu) ve yeni bölge keşfi kutlaması (`accentColor` şok halkası + parçacık patlaması, üst keşif banner'ı, özel keşif SFX + çift haptik).
