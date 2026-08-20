/**
 * Gallery View Layer - Incremental Date Grouping, Virtual Grid & Multi-Selection
 */

export class GalleryView {
  /**
   * @param {HTMLElement} containerEl
   * @param {import('./api.js').GalleryAPI} api
   * @param {Object} callbacks
   */
  constructor(containerEl, api, callbacks = {}) {
    this.container = containerEl;
    this.api = api;
    this.callbacks = callbacks;

    this.allItems = [];
    this.filteredItems = [];
    this.selectedIds = new Set();
    this.currentAlbum = 'all';
    this.searchQuery = '';
  }

  setItems(items) {
    this.allItems = items || [];
    this.applyFilters();
  }

  appendItems(newItems) {
    if (!newItems || newItems.length === 0) return;
    
    // De-duplicate by ID
    const existingIds = new Set(this.allItems.map((it) => it.id));
    const uniqueNew = newItems.filter((it) => !existingIds.has(it.id));
    
    this.allItems.push(...uniqueNew);
    this.applyFilters();
  }

  setSearchQuery(query) {
    this.searchQuery = (query || '').toLowerCase().trim();
    this.applyFilters();
  }

  applyFilters() {
    if (!this.searchQuery) {
      this.filteredItems = [...this.allItems];
    } else {
      this.filteredItems = this.allItems.filter((item) => {
        const matchName = item.filename?.toLowerCase().includes(this.searchQuery);
        const matchDate = item.dateFormatted?.toLowerCase().includes(this.searchQuery);
        return matchName || matchDate;
      });
    }

    this.render();
  }

  render() {
    this.container.innerHTML = '';

    if (this.filteredItems.length === 0) {
      this.container.innerHTML = `
        <div class="empty-state">
          <span class="empty-icon">📷</span>
          <h3>No photos or videos found</h3>
          <p>This album is empty or no files match your search query.</p>
        </div>
      `;
      this.callbacks.onSelectionChanged(this.getSelectedItems());
      return;
    }

    // Group items by Date
    const grouped = this._groupByDate(this.filteredItems);

    for (const [dateTitle, groupItems] of Object.entries(grouped)) {
      const section = document.createElement('section');
      section.className = 'date-section';

      // Section Header
      const header = document.createElement('div');
      header.className = 'date-header';
      header.innerHTML = `
        <div class="date-title-group">
          <h2 class="date-heading">${dateTitle}</h2>
          <span class="date-subtext">${groupItems.length} items</span>
        </div>
        <button class="btn-select-date-group">Select Day</button>
      `;

      // Select Day Button Listener
      const selectDayBtn = header.querySelector('.btn-select-date-group');
      selectDayBtn.addEventListener('click', () => {
        const allSelected = groupItems.every((it) => this.selectedIds.has(it.id));
        groupItems.forEach((it) => {
          if (allSelected) {
            this.selectedIds.delete(it.id);
          } else {
            this.selectedIds.add(it.id);
          }
        });
        this.renderSelectionStates();
        this.callbacks.onSelectionChanged(this.getSelectedItems());
      });

      // Grid for this date
      const grid = document.createElement('div');
      grid.className = 'media-grid';

      groupItems.forEach((item) => {
        const card = this._createMediaCard(item);
        grid.appendChild(card);
      });

      section.appendChild(header);
      section.appendChild(grid);
      this.container.appendChild(section);
    }

    this.callbacks.onSelectionChanged(this.getSelectedItems());
  }

  _createMediaCard(item) {
    const card = document.createElement('div');
    card.className = `media-card ${this.selectedIds.has(item.id) ? 'selected' : ''}`;
    card.dataset.id = item.id;

    const isVideo = item.type === 'video' || item.mimeType?.startsWith('video/');
    const thumbUrl = this.api.getThumbnailUrl(item.id);

    card.innerHTML = `
      <div class="card-checkbox-wrapper" title="Select item">
        <span class="card-check-icon">✓</span>
      </div>
      <img class="media-thumbnail loading" src="${thumbUrl}" alt="${item.filename}" loading="lazy" />
      ${
        isVideo
          ? `
        <div class="video-badge">
          <span class="play-icon">▶</span>
          <span>${item.durationFormatted || 'Video'}</span>
        </div>
      `
          : ''
      }
    `;

    const img = card.querySelector('.media-thumbnail');
    img.addEventListener('load', () => img.classList.remove('loading'));

    // Checkbox click
    const checkbox = card.querySelector('.card-checkbox-wrapper');
    checkbox.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleSelection(item.id);
    });

    // Card click -> Open Lightbox
    card.addEventListener('click', () => {
      this.callbacks.onOpenLightbox(item, this.filteredItems);
    });

    return card;
  }

  toggleSelection(id) {
    if (this.selectedIds.has(id)) {
      this.selectedIds.delete(id);
    } else {
      this.selectedIds.add(id);
    }
    this.renderSelectionStates();
    this.callbacks.onSelectionChanged(this.getSelectedItems());
  }

  selectAll() {
    this.filteredItems.forEach((it) => this.selectedIds.add(it.id));
    this.renderSelectionStates();
    this.callbacks.onSelectionChanged(this.getSelectedItems());
  }

  clearSelection() {
    this.selectedIds.clear();
    this.renderSelectionStates();
    this.callbacks.onSelectionChanged(this.getSelectedItems());
  }

  renderSelectionStates() {
    const cards = this.container.querySelectorAll('.media-card');
    cards.forEach((card) => {
      const id = card.dataset.id;
      if (this.selectedIds.has(id)) {
        card.classList.add('selected');
      } else {
        card.classList.remove('selected');
      }
    });
  }

  getSelectedItems() {
    return this.allItems.filter((it) => this.selectedIds.has(it.id));
  }

  _groupByDate(items) {
    const groups = {};
    for (const item of items) {
      const key = item.dateGroupTitle || item.dateFormatted || 'Recent';
      if (!groups[key]) groups[key] = [];
      groups[key].push(item);
    }
    return groups;
  }
}
