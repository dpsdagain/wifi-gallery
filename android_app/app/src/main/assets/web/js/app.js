/**
 * Main Web Application Coordinator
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

    this._bindUI();
    this.init();
  }

  async init() {
    await this.loadDeviceInfo();
    await this.loadAlbums();
    await this.loadMedia('all');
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
      console.warn('Could not load album list', err);
    }
  }

  async loadMedia(albumName = 'all') {
    const spinner = document.getElementById('loading-spinner');
    spinner.classList.remove('hidden');

    try {
      const mediaList = await this.api.getMedia(albumName);
      spinner.classList.add('hidden');

      this.galleryView.setItems(mediaList);
      document.getElementById('media-total-badge').textContent = `${mediaList.length} items`;
    } catch (err) {
      spinner.innerHTML = `
        <span style="font-size: 2.5rem;">⚠️</span>
        <h3>Could not load gallery</h3>
        <p>Make sure your phone server is running and on the same Wi-Fi.</p>
      `;
    }
  }

  _bindUI() {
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

        this.loadMedia(album);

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
      this.loadMedia(this.currentAlbum);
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
