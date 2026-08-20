/**
 * Full-Screen Media Lightbox & Video Player Layer
 */

export class Lightbox {
  /**
   * @param {import('./api.js').GalleryAPI} api
   */
  constructor(api) {
    this.api = api;
    this.modalEl = document.getElementById('lightbox-modal');
    this.backdropEl = document.getElementById('lightbox-backdrop');
    this.imgEl = document.getElementById('lightbox-img');
    this.videoEl = document.getElementById('lightbox-video');
    this.filenameEl = document.getElementById('lb-filename');
    this.metaEl = document.getElementById('lb-meta');
    this.infoDrawerEl = document.getElementById('lightbox-info-drawer');
    this.infoListEl = document.getElementById('lb-info-list');

    this.items = [];
    this.currentIndex = -1;
    this._keyListener = this._handleKeyDown.bind(this);

    this._bindEvents();
  }

  _bindEvents() {
    this.backdropEl.addEventListener('click', () => this.close());
    document.getElementById('btn-lb-close').addEventListener('click', () => this.close());

    document.getElementById('btn-lb-prev').addEventListener('click', () => this.prev());
    document.getElementById('btn-lb-next').addEventListener('click', () => this.next());

    document.getElementById('btn-lb-download').addEventListener('click', () => {
      const current = this.items[this.currentIndex];
      if (current) this.api.downloadSingleFile(current);
    });

    document.getElementById('btn-lb-info').addEventListener('click', () => {
      this.infoDrawerEl.classList.toggle('hidden');
    });
  }

  _handleKeyDown(e) {
    if (this.modalEl.classList.contains('hidden')) return;

    if (e.key === 'Escape') {
      this.close();
    } else if (e.key === 'ArrowLeft') {
      this.prev();
    } else if (e.key === 'ArrowRight') {
      this.next();
    }
  }

  open(item, allItems = []) {
    this.items = allItems;
    this.currentIndex = this.items.findIndex((it) => it.id === item.id);
    if (this.currentIndex === -1) {
      this.items = [item];
      this.currentIndex = 0;
    }

    this.modalEl.classList.remove('hidden');
    this.infoDrawerEl.classList.add('hidden');
    document.addEventListener('keydown', this._keyListener);
    this._renderCurrent();
  }

  close() {
    this.modalEl.classList.add('hidden');
    document.removeEventListener('keydown', this._keyListener);
    
    // Release video and image buffers cleanly
    this.videoEl.pause();
    this.videoEl.removeAttribute('src');
    this.videoEl.load();
    this.videoEl.style.display = 'none';
    this.imgEl.src = '';
    this.imgEl.style.display = 'none';
  }

  prev() {
    if (this.currentIndex > 0) {
      this.currentIndex--;
      this._renderCurrent();
    }
  }

  next() {
    if (this.currentIndex < this.items.length - 1) {
      this.currentIndex++;
      this._renderCurrent();
    }
  }

  _renderCurrent() {
    const item = this.items[this.currentIndex];
    if (!item) return;

    const isVideo = item.type === 'video' || item.mimeType?.startsWith('video/');
    const fileUrl = this.api.getFileUrl(item.id);

    this.filenameEl.textContent = item.filename || `File_${item.id}`;
    this.metaEl.textContent = `${item.dateFormatted || ''} • ${item.sizeFormatted || ''} • ${
      item.dimensions || ''
    }`;

    // Previous / Next button visibility
    document.getElementById('btn-lb-prev').style.display = this.currentIndex > 0 ? 'flex' : 'none';
    document.getElementById('btn-lb-next').style.display =
      this.currentIndex < this.items.length - 1 ? 'flex' : 'none';

    if (isVideo) {
      this.imgEl.style.display = 'none';
      this.videoEl.style.display = 'block';
      this.videoEl.src = fileUrl;
      this.videoEl.play().catch(() => {});
    } else {
      this.videoEl.pause();
      this.videoEl.style.display = 'none';
      this.imgEl.style.display = 'block';
      this.imgEl.src = fileUrl;
    }

    this._renderInfoDrawer(item);
  }

  _renderInfoDrawer(item) {
    this.infoListEl.innerHTML = `
      <li><span>Filename</span><span>${item.filename || 'N/A'}</span></li>
      <li><span>Date Taken</span><span>${item.dateFormatted || 'N/A'}</span></li>
      <li><span>File Size</span><span>${item.sizeFormatted || 'N/A'}</span></li>
      <li><span>Dimensions</span><span>${item.dimensions || 'N/A'}</span></li>
      <li><span>MIME Type</span><span>${item.mimeType || 'N/A'}</span></li>
      <li><span>Album</span><span>${item.album || 'Camera'}</span></li>
      <li><span>Phone Path</span><span>${item.path || 'Internal Storage'}</span></li>
    `;
  }
}
