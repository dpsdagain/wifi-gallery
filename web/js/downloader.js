/**
 * Batch Media Downloader & ZIP Packager Layer
 */

export class Downloader {
  /**
   * @param {import('./api.js').GalleryAPI} api
   */
  constructor(api) {
    this.api = api;
    this.selectionBar = document.getElementById('selection-bar');
    this.countEl = document.getElementById('selection-count');
    this.sizeEl = document.getElementById('selection-size');
    this.btnDlCount = document.getElementById('btn-dl-count');

    this.progressModal = document.getElementById('progress-modal');
    this.progressTitle = document.getElementById('progress-title');
    this.progressSubtitle = document.getElementById('progress-subtitle');
    this.progressBar = document.getElementById('dl-progress-bar');
    this.speedText = document.getElementById('dl-speed');
    this.percentText = document.getElementById('dl-percent');
    this.isCancelled = false;

    this.selectedItems = [];

    this._bindEvents();
  }

  _bindEvents() {
    document.getElementById('btn-download-selected').addEventListener('click', () => {
      this.downloadIndividualFiles(this.selectedItems);
    });

    document.getElementById('btn-download-zip').addEventListener('click', () => {
      this.downloadAsZip(this.selectedItems);
    });

    document.getElementById('btn-cancel-dl').addEventListener('click', () => {
      this.isCancelled = true;
      this.hideProgress();
    });
  }

  updateSelection(items) {
    this.selectedItems = items || [];
    const count = this.selectedItems.length;

    if (count === 0) {
      this.selectionBar.classList.add('hidden');
      return;
    }

    this.selectionBar.classList.remove('hidden');
    this.countEl.textContent = `${count} ${count === 1 ? 'item' : 'items'} selected`;
    this.btnDlCount.textContent = String(count);

    const totalBytes = this.selectedItems.reduce((sum, it) => sum + (it.sizeBytes || 0), 0);
    this.sizeEl.textContent = `(${this._formatBytes(totalBytes)})`;
  }

  /**
   * Downloads selected files one by one
   * @param {Array} items
   */
  async downloadIndividualFiles(items) {
    for (let i = 0; i < items.length; i++) {
      this.api.downloadSingleFile(items[i]);
      // Small delay between downloads to prevent browser popup block
      await new Promise((r) => setTimeout(r, 200));
    }
  }

  /**
   * Bundles all selected files into a client-side ZIP archive with live Wi-Fi speed tracking
   * @param {Array} items
   */
  async downloadAsZip(items) {
    if (!items || items.length === 0) return;
    if (typeof JSZip === 'undefined') {
      alert('JSZip library is loading. Please try again in a moment.');
      return;
    }

    this.isCancelled = false;
    this.showProgress('Creating ZIP Archive...', `Fetching 0 of ${items.length} files from phone`);

    const zip = new JSZip();
    const startTime = Date.now();
    let totalLoadedBytes = 0;

    for (let i = 0; i < items.length; i++) {
      if (this.isCancelled) return;

      const item = items[i];
      const url = this.api.getFileUrl(item.id);

      try {
        const res = await fetch(url);
        const blob = await res.blob();

        zip.file(item.filename || `file_${i + 1}`, blob);
        totalLoadedBytes += blob.size;

        const percent = Math.round(((i + 1) / items.length) * 85); // 0-85% for downloading
        const elapsedSec = (Date.now() - startTime) / 1000;
        const speedMBps = elapsedSec > 0 ? (totalLoadedBytes / 1024 / 1024 / elapsedSec).toFixed(1) : 0;

        this.updateProgress(
          `Fetching ${i + 1} of ${items.length} files...`,
          percent,
          `Speed: ${speedMBps} MB/s`
        );
      } catch (err) {
        console.error(`Failed to fetch file: ${item.filename}`, err);
      }
    }

    if (this.isCancelled) return;

    this.updateProgress('Compressing into .zip archive...', 90, 'Finalizing...');

    const zipBlob = await zip.generateAsync(
      { type: 'blob' },
      (metadata) => {
        const p = 85 + Math.round(metadata.percent * 0.15);
        this.updateProgress('Generating .zip file...', p, 'Finalizing...');
      }
    );

    const zipFilename = `Phone_Gallery_${new Date().toISOString().slice(0, 10)}.zip`;
    saveAs(zipBlob, zipFilename);

    this.hideProgress();
  }

  showProgress(title, subtitle) {
    this.progressTitle.textContent = title;
    this.progressSubtitle.textContent = subtitle;
    this.progressBar.style.width = '0%';
    this.percentText.textContent = '0%';
    this.progressModal.classList.remove('hidden');
  }

  updateProgress(subtitle, percent, speed) {
    this.progressSubtitle.textContent = subtitle;
    this.progressBar.style.width = `${percent}%`;
    this.percentText.textContent = `${percent}%`;
    if (speed) this.speedText.textContent = speed;
  }

  hideProgress() {
    this.progressModal.classList.add('hidden');
  }

  _formatBytes(bytes) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  }
}
