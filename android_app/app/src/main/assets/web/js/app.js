/**
 * Main Web Application Coordinator with PIN Pairing & Infinite Scroll
 */

import { GalleryAPI } from './api.js';
import { GalleryView } from './galleryView.js';
import { Lightbox } from './lightbox.js';
import { Downloader } from './downloader.js';

export class GalleryApp {
  constructor() {
    this.api = new GalleryAPI();
    this.lightbox = new Lightbox(this.api);
    this.downloader = new Downloader(this.api);

    const gridContainer = document.getElementById('gallery-grid');
    this.galleryView = new GalleryView(gridContainer, this.api, {
      onSelectionChanged: (selectedItems) => this.downloader.updateSelection(selectedItems),
      onOpenLightbox: (item, allItems) => this.lightbox.open(item, allItems),
    });

    this.currentAlbum = 'all';
    this.offset = 0;
    this.limit = 50;
    this.hasMore = true;
    this.isLoadingPage = false;

    this.pinModal = document.getElementById('pin-modal');
    this.pinInput = document.getElementById('pin-input');
    this.pinError = document.getElementById('pin-error-msg');
    this.pinForm = document.getElementById('pin-form');

    this._bindUI();
    this._setupInfiniteScroll();
    this.init();
  }

  async init() {
    // 1. Check if PIN passed in URL (e.g. from QR code scan ?pin=123456)
    const urlParams = new URLSearchParams(window.location.search);
    const pinFromUrl = urlParams.get('pin');
    if (pinFromUrl) {
      const loginRes = await this.api.loginWithPin(pinFromUrl);
      if (loginRes.success) {
        // Clean URL query
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    }

    try {
      await this.loadDeviceInfo();
      await this.loadAlbums();
      await this.loadMedia(this.currentAlbum, true);
    } catch (err) {
      if (err.message === 'UNAUTHORIZED' || !this.api.token) {
        this.showPinModal();
      }
    }
  }

  showPinModal() {
    this.pinModal.classList.remove('hidden');
    this.pinInput.value = '';
    this.pinInput.focus();
  }

  hidePinModal() {
    this.pinModal.classList.add('hidden');
  }

  async loadDeviceInfo() {
    const info = await this.api.getDeviceInfo();
    document.getElementById('device-model').textContent = info.model || 'Android Phone';

    if (info.storageTotalGB && info.storageUsedGB) {
      const percent = Math.round((info.storageUsedGB / info.storageTotalGB) * 100);
      document.getElementById('storage-bar').style.width = `${percent}%`;
      document.getElementById('storage-text').textContent = `${info.storageUsedGB} GB / ${info.storageTotalGB} GB`;
    }
  }

  async loadAlbums() {
    try {
      const albums = await this.api.getAlbums();
      let totalCount = 0;

      albums.forEach((alb) => {
        totalCount += alb.count || 0;
        const countEl = document.getElementById(`count-${alb.id.toLowerCase()}`);
        if (countEl) countEl.textContent = String(alb.count || 0);
      });

      const allCountEl = document.getElementById('count-all');
      if (allCountEl) allCountEl.textContent = String(totalCount);
    } catch (err) {
      if (err.message === 'UNAUTHORIZED') throw err;
      console.warn('Could not load album list', err);
    }
  }

  async loadMedia(albumName = 'all', reset = false) {
    if (this.isLoadingPage) return;
    if (reset) {
      this.offset = 0;
      this.hasMore = true;
      this.galleryView.clearSelection();
      document.getElementById('loading-spinner').classList.remove('hidden');
    }

    if (!this.hasMore && !reset) return;

    this.isLoadingPage = true;
    try {
      const res = await this.api.getMedia(albumName, this.limit, this.offset);
      document.getElementById('loading-spinner').classList.add('hidden');

      const items = res.items || [];
      this.hasMore = res.hasMore !== undefined ? res.hasMore : false;
      this.offset += items.length;

      if (reset) {
        this.galleryView.setItems(items);
        document.getElementById('media-total-badge').textContent = `${res.total || items.length} items`;
      } else {
        this.galleryView.appendItems(items);
      }
    } catch (err) {
      document.getElementById('loading-spinner').classList.add('hidden');
      if (err.message === 'UNAUTHORIZED') {
        this.showPinModal();
      }
    } finally {
      this.isLoadingPage = false;
    }
  }

  _setupInfiniteScroll() {
    const sentinel = document.getElementById('infinite-scroll-sentinel');
    if (!sentinel) return;

    const observer = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting && this.hasMore && !this.isLoadingPage) {
        this.loadMedia(this.currentAlbum, false);
      }
    }, { rootMargin: '200px' });

    observer.observe(sentinel);
  }

  _bindUI() {
    // PIN Submission
    this.pinForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const pin = this.pinInput.value.trim();
      if (!pin) return;

      this.pinError.classList.add('hidden');
      const res = await this.api.loginWithPin(pin);

      if (res.success) {
        this.hidePinModal();
        await this.loadDeviceInfo();
        await this.loadAlbums();
        await this.loadMedia(this.currentAlbum, true);
      } else {
        this.pinError.textContent = res.error || 'Incorrect PIN';
        this.pinError.classList.remove('hidden');
      }
    });

    // Album list clicks
    const albumItems = document.querySelectorAll('.album-item');
    albumItems.forEach((item) => {
      item.addEventListener('click', () => {
        albumItems.forEach((i) => i.classList.remove('active'));
        item.classList.add('active');

        const album = item.dataset.album;
        this.currentAlbum = album;

        const albumTitle = item.querySelector('.album-name').textContent;
        document.getElementById('current-album-title').textContent = albumTitle;

        this.loadMedia(album, true);

        // Close sidebar on mobile
        document.getElementById('sidebar').classList.remove('open');
      });
    });

    // Search input
    const searchInput = document.getElementById('search-input');
    searchInput.addEventListener('input', (e) => {
      this.galleryView.setSearchQuery(e.target.value);
    });

    // Select All button
    document.getElementById('btn-select-all').addEventListener('click', () => {
      this.galleryView.selectAll();
    });

    // Clear Selection button
    document.getElementById('btn-clear-selection').addEventListener('click', () => {
      this.galleryView.clearSelection();
    });

    // Refresh button
    document.getElementById('btn-refresh').addEventListener('click', () => {
      this.loadMedia(this.currentAlbum, true);
      this.loadAlbums();
    });

    // Mobile menu toggle
    document.getElementById('btn-toggle-sidebar').addEventListener('click', () => {
      document.getElementById('sidebar').classList.toggle('open');
    });

    // Theme toggle
    const themeBtn = document.getElementById('btn-theme-toggle');
    themeBtn.addEventListener('click', () => {
      const html = document.documentElement;
      const isDark = html.getAttribute('data-theme') === 'dark';
      const newTheme = isDark ? 'light' : 'dark';
      html.setAttribute('data-theme', newTheme);
      themeBtn.innerHTML = isDark ? '☀️ Light Mode' : '🌙 Dark Mode';
    });
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.galleryApp = new GalleryApp();
});
