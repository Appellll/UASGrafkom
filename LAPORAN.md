# Laporan Pengerjaan UAS Grafika Komputer

- Judul: Orbit 560 km
- Link scene: _(isi setelah scene dipasang di web)_
- Link GitHub: https://github.com/Appellll/UASGrafkom
- Link YouTube: _(isi setelah video diunggah)_

Waktu di bawah adalah waktu di dalam film (angka di samping tombol Putar).

## Kamera

| Poin | Penerapan | Muncul di |
|---|---|---|
| Zoom in, zoom out | Sudut pandang (FOV) menyempit dari 44 ke 23 derajat ke wajah Spesialis, lalu melebar lagi. Di mode bebas memakai roda mouse. | 00:45 - 00:55 |
| Rotate: roll, pitch, yaw | Roll sampai 24 derajat, pitch menengok ke bumi, yaw menyapu ke ruang hampa. Di mode bebas: Z/C, panah atau mouse. | 00:55 - 01:02 (roll), 00:35 - 00:45 (pitch), 01:42 - 01:46 (yaw) |
| Orbit rotate | Kamera memutari Spesialis. Di mode orbit kamera mengelilingi teleskop. | 00:28 - 00:40 |
| Collision | Kamera dianggap bola berjari-jari 0,45 m yang didorong keluar dari kapsul dan kotak penghalang. Di akhir film kamera terlempar dan tertahan lantai ruang kargo. | 02:04 - 02:07 |
| Cinematography | Satu take tanpa potongan, rasio 2.39:1, kurva Hermite antar kunci, guncangan saat tumbukan, pantulan lensa. | Seluruh film |

## Lighting

| Poin | Penerapan | Muncul di |
|---|---|---|
| Ambient, diffuse, specular | Ambient dari `AmbientLight` dan environment map langit; diffuse dan specular dari `DirectionalLight` lewat material PBR. Tiap komponen bisa dimatikan dengan J, K, L. | Seluruh film |
| Shadow | Shadow map 2048 dengan tepi lembut (PCF). Bayangan astronot jatuh di badan teleskop. | 00:24 - 00:37 |
| Transparency | Kaca helm Spesialis dan jendela kokpit. | 00:00 - 00:20, 00:45 - 00:52 |
| Setting lighting sesuai tema | Satu matahari keras tanpa udara, sisi gelap diisi cahaya biru pantulan bumi, lampu ruang kargo sebagai emissive. | Seluruh film |
| Environment | Bumi, laut, awan, atmosfer, bintang, dan matahari dihitung di shader langit; hasilnya juga dipakai sebagai environment map. | 00:35 - 00:55, 01:25 - 02:07 |

## Teknik render

| Teknik | Penerapan di scene |
|---|---|
| Procedural noise | Noda dan variasi permukaan logam, erosi awan, riak laut, kabut |
| Normal mapping | Paku keling dan sambungan panel teleskop, kerutan foil emas |
| Roughness map | Pantulan foil dan panel yang tidak rata |
| Ambient occlusion | Dihitung dari depth buffer (12 sampel), menggelapkan celah rak dan lipatan baju |
| Soft directional shadows | Bayangan matahari dengan tepi lembut |
| Subsurface scattering | Cahaya menembus kain baju, kulit wajah, dan panel surya |
| Planar reflection | Meja mengilap di ruang kargo memantulkan teleskop dan bumi (kamera cermin) |
| Water caustics | Jaring cahaya di laut dangkal, pantulannya merambat di badan pesawat |
| Fresnel rim light | Garis cahaya di tepi baju, helm, dan atmosfer bumi |
| Volumetric fog | Partikel es di ruang kargo dan semburan jetpack, tersinari lewat shadow map |
| Emissive bloom | Lampu ruang kargo, percikan tumbukan, matahari |
| ACES filmic tone mapping | Pass terakhir, mengubah HDR ke warna layar |

## Suara

Efek suara dibangkitkan dengan Web Audio di `src/audio.js` dari kejadian yang sama dengan gambarnya, tanpa file rekaman.
Hanya musik latar di video yang memakai rekaman, sumbernya ditulis di bawah tabel.
Di ruang hampa bunyi tidak merambat, jadi yang terdengar hanya lewat helm, radio, dan getaran badan.

| Suara | Sumber di scene |
|---|---|
| Napas dan detak jantung | Makin cepat saat puing datang (01:45 - 02:05) |
| Desis dan bip radio | Mengikuti teks percakapan |
| Jetpack | Mengikuti kekuatan semburan komandan |
| Perkakas, pegangan, motor lengan robot | Mengikuti gerak tangan dan lengan robot |
| Dentuman dan getaran logam | Lima tumbukan puing (01:56 - 02:03) |
| Benturan kamera | Mengikuti collision kamera, juga di mode bebas |
| Musik latar | Audio film dari file lokal. Tanpa file itu: nada rendah buatan kode yang menebal lalu sumbang menjelang tumbukan |

Musik latar di video diambil dari pembuka film *Gravity* (2013, musik oleh Steven Price), 00:00 - 02:03, dengan dialog diredam.
Hak ciptanya milik pemegang hak film dan dipakai hanya untuk tugas kuliah ini. File audionya tidak disertakan di repository.

## Geometri dan gerak

- Kurva 3D: tali pengaman Catmull-Rom yang dihitung ulang tiap frame, jalur kamera Hermite.
- Permukaan putar dan sapuan: badan teleskop, antena parabola, pintu ruang kargo.
- Transformasi hierarkis: lengan robot (bahu, siku, pergelangan, pijakan) dan tulang astronot.
- Inverse kinematics dua ruas untuk tangan yang memegang panel dan pegangan.
- Rotasi pada sumbu bebas (quaternion) saat Spesialis terlempar.

## Pembagian tugas

| Nama | NRP | Tugas |
|---|---|---|
| _(isi)_ | _(isi)_ | _(isi)_ |
| _(isi)_ | _(isi)_ | _(isi)_ |
| _(isi)_ | _(isi)_ | _(isi)_ |

## Sumber dan alat bantu

- Model 3D dari Sketchfab, lisensi CC-BY 4.0, daftar lengkap di [assets/CREDITS.md](assets/CREDITS.md).
- Teleskop, ruang kargo, dan lengan robot utama dibuat dengan kode di `src/world.js`.
- Three.js r188 (lisensi MIT).
- Penulisan kode dibantu Claude Code.
- Referensi suasana dan gerak kamera: https://www.youtube.com/watch?v=vKW-Gd_S_xc (00:00 - 02:03).
