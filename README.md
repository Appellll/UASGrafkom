# Orbit 560 km

Animasi 3D interaktif untuk UAS Grafika Komputer, dibuat dengan [Three.js](https://threejs.org) r188.
Dua astronot memperbaiki teleskop di ruang kargo pesawat ulang-alik saat awan puing satelit datang.
Film berjalan 2 menit 7 detik dalam satu gerakan kamera tanpa potongan. Sesudahnya kamera bisa dipakai bebas.

## Menjalankan

Modul JavaScript perlu server lokal, jadi `index.html` tidak bisa dibuka langsung dengan klik dua kali.

- VS Code: pasang ekstensi Live Server, klik kanan `index.html`, pilih **Open with Live Server**.
- Atau dengan Python: `python -m http.server 8000`, lalu buka `http://localhost:8000`.

Semua library ada di `vendor/`, jadi tidak perlu `npm install` atau internet.

## Kontrol

| Tombol | Fungsi |
|---|---|
| Spasi | Putar atau jeda |
| R | Ulang film dari awal |
| V / F / O | Kamera film / bebas / orbit |
| W A S D, Q E | Gerak maju, kiri, mundur, kanan, turun, naik (Shift: lebih cepat) |
| Seret mouse atau panah | Pitch dan yaw |
| Z / C | Roll |
| Roda mouse, + / - | Zoom in dan zoom out |
| 1 sampai 9, 0, T, Y | Nyalakan atau matikan 12 teknik render |
| J K L G | Ambient, diffuse, specular, transparency |
| M | Suara nyala atau mati |
| H | Sembunyikan panel (untuk merekam) |

## Isi folder

| Lokasi | Isi |
|---|---|
| `src/main.js` | Renderer, cahaya, planar reflection, mode kamera, antarmuka |
| `src/features.js` | Saklar tiap teknik, arah matahari dan bumi, fungsi noise |
| `src/sky.js` | Bintang, matahari, bumi, laut, awan, atmosfer |
| `src/materials.js` | Shader tambahan untuk material PBR, tekstur prosedural |
| `src/world.js` | Shuttle, ruang kargo, teleskop, lengan robot, astronot, puing |
| `src/rig.js` | Pose tulang dan inverse kinematics lengan |
| `src/story.js` | Jalur kamera, gerak tokoh, tumbukan, teks |
| `src/audio.js` | Memutar `assets/audio/film.wav` mengikuti waktu film. File itu tidak ada di repository, tanpa file itu film berjalan tanpa suara |
| `src/post.js` | Ambient occlusion, kabut volumetrik, bloom, ACES, efek lensa |
| `src/camera.js` | Kamera bebas, kamera orbit, collision |
| `assets/` | Model 3D, sumber dan lisensinya ada di [assets/CREDITS.md](assets/CREDITS.md) |

Penjelasan tiap poin penilaian ada di [LAPORAN.md](LAPORAN.md).
