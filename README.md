# 📱 Wi-Fi Phone Gallery Viewer & Downloader

Browse all photos and videos on your Android phone and download them directly to your laptop over your home Wi-Fi at **50–100 MB/s** — with **$0 cloud cost**, **zero cables**, and **100% privacy**.

---

## 📁 Project Structure

```
wifi_gallery/
├── web/                       # Google Photos-style Laptop Web Dashboard
│   ├── index.html             # Web gallery interface
│   ├── css/                   # Styles (Main layout, gallery grid, lightbox, downloader)
│   └── js/                    # Core modules (API client, gallery view, lightbox, downloader)
│
├── server_simulator/          # Local PC Test Simulator (Python)
│   └── run_simulator.py       # Mimics phone server so you can test on PC right away!
│
└── android_app/               # Complete Android Studio Phone App
    └── app/src/main/
        ├── AndroidManifest.xml# Permissions & background foreground service
        ├── java/              # Kotlin server (MainActivity, GalleryServerService, MediaStoreManager)
        └── assets/web/        # Embedded web dashboard files served to laptop
```

---

## 🚀 Quick Start: Test on Your Laptop (10 Seconds)

You can test the entire laptop web gallery right now on your computer using the built-in simulator:

1. Open a terminal in the project directory and run:
   ```bash
   python wifi_gallery/server_simulator/run_simulator.py
   ```
2. Open your browser to:
   ```
   http://localhost:8080
   ```
3. You can now browse sample albums (*Camera, WhatsApp, Screenshots, Videos, Downloads*), click photos for full-screen zoom, play videos, and test multi-selection and ZIP downloads!

---

## 📱 How to Build & Run on Your Android Phone

1. Open **Android Studio**.
2. Click **Open** $\rightarrow$ select the `wifi_gallery/android_app` folder.
3. Connect your Android phone via USB (or use Wi-Fi debugging).
4. Click **Run (▶)** to install the app on your phone.
5. On your phone:
   * Tap **"Start Server"**.
   * Grant permission to access Photos & Videos.
   * Look at the URL displayed on your phone (e.g. `http://192.168.1.45:8080`).
6. On your laptop (connected to the same Wi-Fi):
   * Open Chrome/Edge and go to `http://192.168.1.45:8080`.
   * All your phone's real photos and videos will appear instantly!

---

## ✨ Features Included

* **Google Photos / Apple Photos-style UI:** Modern layout with Light/Dark mode and album filtering.
* **Date Grouping:** Media organized chronologically (*Today, Yesterday, Month/Year*).
* **High-Speed Transfers:** Streams at direct Wi-Fi speed (50MB/s to 100MB/s).
* **Multi-Selection & Batch ZIP:** Select any number of photos/videos and download them bundled in a `.zip` archive.
* **Full-Screen Lightbox:** Full-resolution image zoom, metadata viewer (resolution, date, file size), and in-browser video playback.
* **Zero Internet / Zero Cloud:** 100% private. Files never leave your local home Wi-Fi network.
