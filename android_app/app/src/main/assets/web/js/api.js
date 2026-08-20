/**
 * API Client for Phone Media Server
 */

export class GalleryAPI {
  constructor(baseUrl = '') {
    this.baseUrl = baseUrl;
  }

  /**
   * Fetches phone device info and storage status
   */
  async getDeviceInfo() {
    try {
      const res = await fetch(`${this.baseUrl}/api/device-info`);
      if (!res.ok) throw new Error(`HTTP Error: ${res.status}`);
      return await res.json();
    } catch (err) {
      console.warn('[API] Failed to get device info, using fallback', err);
      return {
        model: 'Android Phone',
        storageUsedGB: 45.2,
        storageTotalGB: 128.0,
        batteryPercent: 82,
      };
    }
  }

  /**
   * Fetches list of albums with counts
   */
  async getAlbums() {
    const res = await fetch(`${this.baseUrl}/api/albums`);
    if (!res.ok) throw new Error(`Failed to fetch albums: ${res.status}`);
    return await res.json();
  }

  /**
   * Fetches list of media items (photos & videos) for an album
   * @param {string} albumName - 'all' or album name
   */
  async getMedia(albumName = 'all') {
    const url = `${this.baseUrl}/api/media?album=${encodeURIComponent(albumName)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to fetch media: ${res.status}`);
    return await res.json();
  }

  /**
   * Returns thumbnail URL for a media item
   * @param {string|number} id
   */
  getThumbnailUrl(id) {
    return `${this.baseUrl}/api/thumbnail?id=${encodeURIComponent(id)}`;
  }

  /**
   * Returns full-resolution original file URL for streaming / downloading
   * @param {string|number} id
   */
  getFileUrl(id) {
    return `${this.baseUrl}/api/file?id=${encodeURIComponent(id)}`;
  }

  /**
   * Triggers a download of a single file
   * @param {Object} item
   */
  downloadSingleFile(item) {
    const url = this.getFileUrl(item.id);
    const a = document.createElement('a');
    a.href = url;
    a.download = item.filename || `media_${item.id}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }
}
