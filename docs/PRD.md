# PRD — Project Requirements Document

## 1. Project Overview & Core Vision
**DFX** adalah platform *Autonomous Trading Intelligence* berbasis web yang dirancang untuk menjembatani trader retail dengan teknologi eksekusi institusional. DFX mengintegrasikan akun MetaTrader 5 (MT5) secara langsung ke dalam ekosistem sinyal pintar yang dilengkapi dengan fitur *auto-execution*, manajemen risiko personal, dan analitik portofolio mendalam.

**Core Vision:** Membangun ekosistem trading premium yang mengubah model *Introducing Broker* (IB) tradisional menjadi sebuah *Intelligence Hub*. DFX bertujuan meningkatkan retensi trader melalui pengalaman *gamified* (seperti *prop-firm*) dan otomatisasi yang memastikan disiplin dalam trading.

## 2. Problem & Solution
**Problem Utama:**
*   **Emosional & Kurang Disiplin:** Trader sering melanggar rencana trading atau gagal mengeksekusi sinyal karena faktor psikologis.
*   **Inaktivitas IB:** Banyak trader mendaftar melalui link IB namun segera tidak aktif karena kehilangan modal atau kurang bimbingan.
*   **Fragmentasi Kontrol:** Trader harus memantau sinyal di Telegram, menganalisa di TradingView, dan eksekusi di MT5 secara manual.
*   **Risk Management yang Buruk:** Kesalahan perhitungan *lot size* dan absennya proteksi *drawdown* harian.

**Solusi DFX:**
*   **Autonomous Execution:** Eksekusi sinyal secara otomatis langsung ke akun MT5 dengan latensi rendah.
*   **Smart Risk Management:** Sistem proteksi berlapis (Daily Loss Limit, Max Drawdown) yang tidak bisa diintervensi oleh emosi trader.
*   **IB Growth Engine:** Validasi otomatis akun di bawah struktur IB guna memastikan akses eksklusif bagi trader aktif.
*   **Gamified Intelligence:** Leaderboard dan sistem badge bergaya *prop-firm* (FTMO/Hyperliquid) untuk memotivasi performa trading yang konsisten.

## 3. Target Users & Personas
1.  **The Busy Professional:** Trader yang memiliki pekerjaan tetap, membutuhkan otomatisasi untuk mengeksekusi sinyal tanpa harus menatap layar.
2.  **The Scalper Alpha:** Trader handal yang mencari platform dengan *risk management* ketat guna menjaga profit tetap konsisten.
3.  **The Social Follower:** Pemula yang ingin mengikuti sinyal dari penyedia elit namun memerlukan *safety net* otomatis.
4.  **The IB Leader:** Pemimpin komunitas yang ingin menyediakan infrastruktur trading modern bagi anggotanya untuk meningkatkan volume trading.

## 4. Main Features & Feature Breakdown
*   **MT5 Bridge & Terminal:** Hub penghubung yang menampilkan data *equity, balance,* dan posisi terbuka secara *real-time* tanpa membuka aplikasi MT5.
*   **Autonomous Signal Engine:** 
    *   *Manual Mode:* Notifikasi sinyal dengan tombol klik-untuk-eksekusi.
    *   *Auto Mode:* Eksekusi instan berdasarkan parameter risiko yang telah diatur user.
*   **Smart Risk Management:** Konfigurasi *Risk per Trade (%)*, *Daily Loss Limit*, *Max Concurrent Trades*, dan *Dynamic Lot Sizing*.
*   **Portfolio Intelligence:** Dashboard analitik yang menampilkan kurva ekuitas, *Winrate*, *Profit Factor*, dan *Risk Exposure Heatmap*.
*   **Competitive Leaderboard:** Peringkat publik berdasarkan ROI, konsistensi, dan kontrol *drawdown* untuk menduduki posisi "Top Analyst".
*   **IB Validation System:** Gateway otomatis yang mengecek *server* dan nomor akun MT5 terhadap database broker mitra sebelum memberikan akses platform.
*   **AI Signal Engine (Advanced):** Modul analisis menggunakan *Liquidity Detection* dan *News Filter* untuk memfilter sinyal yang berisiko tinggi.

## 5. Technical Architecture & Sequence Diagram
**Tech Stack:**
*   **Frontend:** Next.js 14, Tailwind CSS, Framer Motion, shadcn/ui.
*   **Backend:** Node.js (Hono), PostgreSQL (Supabase), Redis for Caching.
*   **Trading Engine:** Python FastAPI, MT5 Manager API, Web API Bridge.
*   **Real-time:** WebSockets (Socket.io) untuk sinkronisasi harga dan posisi.

**Sequence Diagram: Autonomous Signal Execution**
```mermaid
sequenceDiagram
    participant S as Signal Provider / AI
    participant BE as DFX Backend Core
    participant VAL as IB & Risk Validator
    participant MT5 as MT5 Gateway / Bridge
    participant U as User Dashboard

    S->>BE: Generate Signal (XAUUSD BUY @ 2020)
    BE->>VAL: Check User Subscription & IB Status
    VAL-->>BE: Status: Active & Valid
    BE->>VAL: Check Risk Parameters (Daily Loss, Max Lot)
    VAL-->>BE: Risk Check: Passed (Calculate Dynamic Lot)
    BE->>MT5: Send Order Request (Symbol, Lot, TP, SL)
    MT5->>MT5: Execute on Broker Server
    MT5-->>BE: Order Executed Confirmation
    BE->>U: Push Notification: "Autonomous Trade Executed"
    BE->>U: Update Real-time PnL & Equity Curve
```

## 6. Reputation & Leaderboard System (Prop-Firm Style)
**Ranking Metrics:**
*   **ROI (%):** Persentase pertumbuhan modal dalam periode tertentu.
*   **Consistency Score:** Nilai berdasarkan distribusi profit harian yang stabil.
*   **Drawdown Control:** Poin tambahan bagi trader yang mampu menjaga *max drawdown* di bawah 5%.

**Badges:**
*   **Elite Trader:** Profit konsisten selama 3 bulan.
*   **Risk Master:** Tidak pernah menyentuh *daily stop loss* dalam 30 hari.
*   **Sniper:** Memiliki *winrate* di atas 80% dengan minimum 50 trades.

## 7. IB Validation & Onboarding Flow
1.  **Register:** User membuat akun DFX & verifikasi email.
2.  **IB Identification:** User memasukkan nomor akun MT5 dan Server Broker.
3.  **Verification:** Sistem melakukan *API call* ke dashboard broker (atau pengecekan database) untuk memvalidasi apakah akun di bawah referral DFX.
    *   *Success:* Akses ke Autonomous Engine dibuka.
    *   *Failed:* User diarahkan ke landing page broker untuk mendaftar ulang/pindah IB.
4.  **Connect MT5:** User memasukkan *Investor Password* (untuk monitoring) atau *Master Password* (untuk eksekusi otomatis) yang tersimpan secara terenkripsi (AES-256).

## 8. UI/UX Direction & Design Inspiration
**Aesthetic:** *Institutional Dark Mode*. Menggunakan palet Deep Navy (#05070A), Electric Blue untuk aksen, dan Emerald Green untuk indikator profit. 
**Design Principles:**
*   **High Information Density:** Seperti Terminal Bloomberg namun tetap bersih (Clean UI).
*   **Glassmorphism:** Kartu PnL yang transparan dengan efek blur di atas chart.
*   **Micro-interactions:** Animasi halus saat angka profit berubah atau saat posisi ditutup.
*   **Inspirasi:** Apple (Kebersihan), Stripe (Tipografi & Animasi), Hyperliquid (Data Real-time).

## 9. Risk Management Framework
*   **Hard Stop:** Sistem akan otomatis menutup semua posisi dan menonaktifkan eksekusi jika *Daily Loss Limit* (misal: 3% dari balance) tercapai.
*   **Equity Protector:** Proteksi saldo jika modal turun di bawah angka nominal yang ditentukan.
*   **News Filter (Phase 4):** Menangguhkan eksekusi 5 menit sebelum dan sesudah berita *High Impact* (NFP, CPI).

## 10. Monetization Strategy
*   **Tier 1 (Free):** Khusus user di bawah IB DFX. Akses manual signal & basic portfolio analytics.
*   **Tier 2 (Pro - $29/mo):** Akses Autonomous Execution, Advance Risk Management, dan Premium Badges.
*   **Tier 3 (Institutional):** Profit sharing model untuk akun dengan saldo >$50k, akses ke AI Signal Engine eksklusif.
*   **Rebate Revenue:** Pendapatan utama dari komisi trading yang dihasilkan oleh volume trader aktif di bawah IB.

## 11. Roadmap: MVP to Scaling
**Phase 1: Foundation (Bulan 1-2)**
*   Landing page premium & sistem registrasi.
*   Validasi IB otomatis dan integrasi awal MT5 (Read-only).
*   Sistem pengiriman sinyal manual via dashboard & Telegram.

**Phase 2: Autonomous Engine (Bulan 3-4)**
*   Peluncuran fitur *Autonomous Trade Execution*.
*   Modul manajemen risiko (Daily Loss & Dynamic Lot).
*   Dashboard Portofolio dasar (Equity Curve).

**Phase 3: Gamification (Bulan 5-6)**
*   Leaderboard sistem kompetisi terbuka.
*   Sistem Badge & Achievement.
*   Monthly trading contest dengan *sponsored prizes*.

**Phase 4: AI Intelligence (Bulan 7-12)**
*   AI Sentiment & News Filter integration.
*   Social Copy Trading (Copying top traders on leaderboard).
*   Native Mobile App (iOS/Android).

## 12. Security & Safeguards
*   **Encryption:** Semua akun/password MT5 dienkripsi menggunakan tingkat standar militer (AES-256-GCM) dan disimpan di *vault* terpisah.
*   **API Security:** Penggunaan JWT (JSON Web Tokens) dengan masa berlaku pendek dan 2FA (Two-Factor Authentication).
*   **Execution Safety:** Log audit untuk setiap eksekusi guna melacak latensi dan akurasi harga saat *entry*.

## 13. Landing Page Copywriting
**Headline:** Trade Smarter with Autonomous Intelligence.
**Sub-headline:** Hubungkan akun MT5 Anda, aktifkan eksekusi sinyal otomatis, dan kelola risiko secara profesional dalam satu ekosistem elit.
**Primary CTA:** [Connect MT5 Account]
**Secondary CTA:** [Join DFX Ecosystem]
**Key Pillars:**
*   🚀 **Autonomous Execution:** Hilangkan keraguan, biarkan sistem mengeksekusi alpha untuk Anda.
*   🛡️ **Smart Risk Management:** Proteksi modal dari drawdown berlebih secara otomatis.
*   📊 **Verified Leaderboard:** Tunjukkan performa Anda dan bersaing dengan trader top dunia.

## 14. Support & Infrastructure
*   **Notification Engine:** Integrasi Telegram Bot untuk sinyal dan *Push Notifications* browser untuk status eksekusi.
*   **Admin Panel:** Monitoring user aktif, validasi IB secara massal, manajemen *Signal Provider*, dan pengaturan pengumuman sistem.

---
**DFX** bertujuan menjadi standar emas baru dalam ekosistem IB Forex dan CFD, memberikan nilai tambah nyata bagi trader melalui teknologi, bukan sekadar janji profit.