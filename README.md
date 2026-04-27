# Yer İzi Planlayıcı (Satellite Ground Track Planner)

Statik bir web uygulaması. NORAD ID ile uydu seçer, [CelesTrak](https://celestrak.org)'tan TLE çeker, [satellite.js](https://github.com/shashwatak/satellite-js) ile SGP4 propagasyonu yapar ve [Leaflet](https://leafletjs.com) haritası üzerinde:

- Uydunun anlık konumunu ve görünüm dairesini (footprint),
- Bir yörünge boyunca yer izini,
- Verilen tarih için yer istasyonundan AOS/LOS geçişlerini

gösterir.

URL parametreleri ile durum paylaşılabilir:
`?sats=25544&gs=39.8911,32.7787,5&date=2026-04-27`

## Yerel olarak çalıştırma

Sunucu gerekmez, `index.html`'i tarayıcıda açmak yeterlidir. CORS için basit bir HTTP sunucusu önerilir:

```bash
python -m http.server 8000
# tarayıcıda: http://localhost:8000
```

## GitHub Pages'te yayınlama (ücretsiz, herkese açık)

1. GitHub'da boş bir repo oluştur (örn. `peyker-mini`).
2. Bu klasörde:
   ```bash
   git init
   git add .
   git commit -m "ilk sürüm"
   git branch -M main
   git remote add origin https://github.com/<KULLANICI>/<REPO>.git
   git push -u origin main
   ```
3. GitHub'da repo → **Settings → Pages** → "Build and deployment" altında
   **Source: Deploy from a branch**, **Branch: main / (root)** seç, kaydet.
4. ~1 dakika sonra site şu adreste yayında olur:
   `https://<KULLANICI>.github.io/<REPO>/`

Bu adresi paylaştığında aynı WiFi'a gerek kalmadan herkes erişebilir.

## Dosyalar

- `index.html` — Sayfa iskeleti
- `style.css` — Stil
- `app.js` — TLE indirme, SGP4, harita çizimi, geçiş tahmini
- Hiçbir build adımı yok; saf HTML+JS.

## Notlar

- TLE verileri günlükçe değişir; her sayfa açılışında CelesTrak'tan tazelenir.
- Geçiş tarama adımı 30 sn — çok kısa (saniyelik) geçişler için kaçırılabilir.
- Sadece eğim > 0° olan geçişler listelenir; gözlem için minimum eğim filtresi eklenebilir.
