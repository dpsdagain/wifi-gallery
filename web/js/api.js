/**
 * API Client for Phone Media Server with Token Auth & Pagination
 */

export class GalleryAPI {
  constructor(baseUrl = '') {
    this.baseUrl = baseUrl;
    this.token = localStorage.getItem('wifi_gallery_token') || '';
  }

  setToken(token) {
    this.token = token;
    if (token) {
      localStorage.setItem('wifi_gallery_token', token);
    } else {
      localStorage.removeItem('wifi_gallery_token');
    }
  }

  getAuthHeaders() {
    const headers = { 'Accept': 'application/json' };
    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }
    return headers;
  }

  /**
   * Authenticates with 6-digit PIN
   * @param {string} pin
   */
  async loginWithPin(pin) {
    try {
      const res = await fetch(`${this.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pin.trim() }),
      });

      const data = await res.json();
      if (res.ok && data.authenticated && data.token) {
        this.setToken(data.token);
        return { success: true, token: data.token };
      } else {
        return {
          success: false,
          error: data.error || 'Incorrect PIN',
          locked: data.locked || res.status === 429,
        };
      }
    } catch (err) {
      return { success: false, error: 'Network error connecting to phone' };
    }
  }

  /**
   * Fetches phone device info and storage status
   */
  async getDeviceInfo() {
    try {
      const res = await fetch(`${this.baseUrl}/api/device-info`, {
        headers: this.getAuthHeaders(),
      });
      if (res.status === 401) throw new Error('UNAUTHORIZED');
      if (!res.ok) throw new Error(`HTTP Error: ${res.status}`);
      return await res.json();
    } catch (err) {
      if (err.message === 'UNAUTHORIZED') throw err;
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
    const res = await fetch(`${this.baseUrl}/api/albums`, {
      headers: this.getAuthHeaders(),
    });
    if (res.status === 401) throw new Error('UNAUTHORIZED');
    if (!res.ok) throw new Error(`Failed to fetch albums: ${res.status}`);
    return await res.json();
  }

  /**
   * Fetches paginated media items (photos & videos) for an album
   * @param {string} albumName - 'all' or album name
   * @param {number} limit
   * @param {number} offset
   */
  async getMedia(albumName = 'all', limit = 100, offset = 0) {
    const url = `${this.baseUrl}/api/media?album=${encodeURIComponent(
      albumName
    )}&limit=${limit}&offset=${offset}`;
    const res = await fetch(url, { headers: this.getAuthHeaders() });
    if (res.status === 401) throw new Error('UNAUTHORIZED');
    if (!res.ok) throw new Error(`Failed to fetch media: ${res.status}`);
    
    const data = await res.json();
    // Handle both array response and paginated object structure
    if (Array.isArray(data)) {
      return { items: data, total: data.length, hasMore: false, offset: 0, limit: data.length };
    }
    return data;
  }

  /**
   * Returns thumbnail URL for a media item
   * @param {string|number} id
   */
  getThumbnailUrl(id) {
    const tokenParam = this.token ? `&token=${encodeURIComponent(this.token)}` : '';
    return `${this.baseUrl}/api/thumbnail?id=${encodeURIComponent(id)}${tokenParam}`;
  }

  /**
   * Returns full-resolution original file URL for streaming / downloading
   * @param {string|number} id
   */
  getFileUrl(id) {
    const tokenParam = this.token ? `&token=${encodeURIComponent(this.token)}` : '';
    return `${this.baseUrl}/api/file?id=${encodeURIComponent(id)}${tokenParam}`;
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
