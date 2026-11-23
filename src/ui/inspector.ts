import type { Citizen, Parcel } from '../types';
import { SimulationEngine } from '../engine/simulation';

/**
 * The HUD (clock, bell, pause, fullscreen, the chronicle line) and the registry inspector.
 * The inspector (needs, schedule, Track Citizen) is a developer tool: only the debug hash
 * `inspect=` opens it (debug-hooks.ts); the player gets the citizen card (src/game/ui).
 */
export class UIController {
  private sim: SimulationEngine;
  /** Citizen tracked by the inspector's Track button (debug). */
  private following: Citizen | null = null;

  // DOM elements
  private clockEl!: HTMLElement;
  private bellNameEl!: HTMLElement;
  private playPauseBtn!: HTMLElement;
  private inspectorPanel!: HTMLElement;
  private inspectorContent!: HTMLElement;
  private eventTickerEl!: HTMLElement;
  private mobilePlayBtn: HTMLElement | null = null;
  public onFollowToggle?: (c: Citizen | null) => void;

  constructor(sim: SimulationEngine) {
    this.sim = sim;
    this.bindDOMElements();
    this.setupEventListeners();
  }

  private bindDOMElements(): void {
    this.clockEl = document.getElementById('hud-time')!;
    this.bellNameEl = document.getElementById('hud-bell-name')!;
    this.playPauseBtn = document.getElementById('btn-play-pause')!;
    this.mobilePlayBtn = document.getElementById('btn-mobile-play');
    this.inspectorPanel = document.getElementById('inspector-panel')!;
    this.inspectorContent = document.getElementById('inspector-content')!;
    this.eventTickerEl = document.getElementById('event-ticker-text')!;
  }

  private setupEventListeners(): void {
    // Play / Pause (Desktop & Mobile buttons)
    const togglePlayHandler = () => {
      const isPaused = this.sim.togglePause();
      this.playPauseBtn.textContent = isPaused ? '▶ Resume' : '⏸ Pause';
      this.playPauseBtn.classList.toggle('active', !isPaused);
      if (this.mobilePlayBtn) {
        this.mobilePlayBtn.textContent = isPaused ? '▶' : '⏸';
        this.mobilePlayBtn.classList.toggle('active', !isPaused);
      }
    };
    this.playPauseBtn.addEventListener('click', togglePlayHandler);
    this.mobilePlayBtn?.addEventListener('click', togglePlayHandler);

    // Close Inspector
    document.getElementById('btn-close-inspector')?.addEventListener('click', () => {
      this.closeInspector();
    });

    // Fullscreen toggle for smartphones
    document.getElementById('btn-fullscreen')?.addEventListener('click', () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    });
  }

  private shownClock = '';
  private shownBell = '';

  public updateHUD(): void {
    // Format hour and minute
    const hours = Math.floor(this.sim.simTimeHours);
    const mins = Math.floor((this.sim.simTimeHours % 1) * 60);
    const hh = String(hours).padStart(2, '0');
    const mm = String(mins).padStart(2, '0');

    // Write only on change: assigning textContent replaces the text node and dirties layout.
    const clock = `${hh}:${mm}`, bell = this.sim.currentBellInfo.name;
    if (clock !== this.shownClock) this.clockEl.textContent = this.shownClock = clock;
    if (bell !== this.shownBell) this.bellNameEl.textContent = this.shownBell = bell;
  }

  public showEventNotification(text: string): void {
    if (this.eventTickerEl) {
      this.eventTickerEl.textContent = text;
      this.eventTickerEl.parentElement?.classList.add('flash');
      setTimeout(() => {
        this.eventTickerEl.parentElement?.classList.remove('flash');
      }, 3000);
    }
  }

  public inspectCitizen(c: Citizen): void {
    this.sim.selectedCitizen = c;
    this.sim.selectedParcel = null;

    const isFollowing = this.following === c;

    const homeP = this.sim.parcelMap.get(c.homeParcelId);
    const workP = this.sim.parcelMap.get(c.workParcelId);

    // Today so far (M7: the day comes from needs and bells), newest last, then the needs.
    const mind = this.sim.mindOf(c);
    const hhmm = (h: number) => h < 0 ? '--:--'
      : `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
    const diary = mind?.diary ?? [];
    const needBar = (label: string, v: number) => `
        <div class="schedule-item">
          <span class="sched-hour">${label}</span>
          <span class="sched-task"><span style="display:inline-block;width:${Math.round(v * 100)}%;max-width:100%;height:6px;border-radius:3px;background:${v > 0.7 ? '#c0503a' : v > 0.4 ? '#c8a040' : '#6a9a5a'}"></span></span>
        </div>`;
    const scheduleRows = diary.map((item, k) => `
        <div class="schedule-item ${k === diary.length - 1 ? 'active-schedule' : ''}">
          <span class="sched-hour">${hhmm(item.h)}</span>
          <span class="sched-state badge-${item.state.toLowerCase()}">${item.state}</span>
          <span class="sched-task">${item.task}</span>
        </div>`).join('') + (mind ? needBar('Hunger', mind.hunger) + needBar('Thirst', mind.thirst)
          + needBar('Tired', mind.fatigue) + needBar('Company', mind.social) + needBar('Piety', mind.piety) : '');

    this.inspectorContent.innerHTML = `
      <div class="inspector-header">
        <div class="avatar-box class-${c.wealthClass}">
          <span>${c.gender === 'male' ? '🧔' : '👩'}</span>
        </div>
        <div class="header-info">
          <h3>${c.name}</h3>
          <div class="sub-badge badge-${c.wealthClass}">${c.wealthClass.toUpperCase()} • ${c.guildRank.replace('_', ' ').toUpperCase()}</div>
          <div class="trade-title">⚒️ ${c.tradeShown ?? c.trade}</div>
        </div>
      </div>

      <div class="action-bar">
        <button id="btn-follow-citizen" class="action-btn ${isFollowing ? 'active' : ''}">
          ${isFollowing ? '👁 Following (Tracking Camera)' : '🔍 Track Citizen'}
        </button>
      </div>

      <div class="stat-grid">
        <div class="stat-card">
          <div class="stat-label">Current Action</div>
          <div class="stat-val highlight">${c.currentTask || 'Working'}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Purse (Wealth)</div>
          <div class="stat-val">💰 ${c.walletGroschen} Kraków Grosze</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Carrying</div>
          <div class="stat-val">📦 ${c.carriedItem}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Residence</div>
          <div class="stat-val link-parcel" data-parcel-id="${c.homeParcelId}">
            🏠 ${homeP?.streetName || c.homeParcelId} (Bed #${c.bedNumber})
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Workplace / Stall</div>
          <div class="stat-val link-parcel" data-parcel-id="${c.workParcelId}">
            🏢 ${workP?.name || workP?.streetName || c.workParcelId}
          </div>
        </div>
      </div>

      <h4 class="section-title">⏰ Daily Clockwork Schedule (Civic Bells)</h4>
      <div class="schedule-list">
        ${scheduleRows}
      </div>
    `;

    // Follow toggle event
    document.getElementById('btn-follow-citizen')?.addEventListener('click', () => {
      this.following = this.following === c ? null : c;
      this.onFollowToggle?.(this.following);
      this.inspectCitizen(c);
    });

    // Link to parcels
    this.inspectorContent.querySelectorAll('.link-parcel').forEach((el) => {
      el.addEventListener('click', (e) => {
        const pid = (e.currentTarget as HTMLElement).getAttribute('data-parcel-id');
        if (pid && this.sim.parcelMap.has(pid)) {
          this.inspectParcel(this.sim.parcelMap.get(pid)!);
        }
      });
    });

    this.inspectorPanel.classList.add('open');
  }

  public inspectParcel(p: Parcel): void {
    this.sim.selectedParcel = p;
    this.sim.selectedCitizen = null;
    this.stopFollowing();

    const aging = p.aging;
    const sagMm = Math.round(aging.ridgeSag * 1000);

    const residentTags = p.residents.map(cid => {
      const cit = this.sim.citizens.find(c => c.id === cid);
      return `<button class="citizen-pill" data-cit-id="${cid}">👤 ${cit?.name || cid}</button>`;
    }).join('') || '<em>No permanent residents</em>';

    const workerTags = p.workplaceFor.map(cid => {
      const cit = this.sim.citizens.find(c => c.id === cid);
      return `<button class="citizen-pill" data-cit-id="${cid}">⚒️ ${cit?.name || cid} (${cit?.trade || 'Artisan'})</button>`;
    }).join('') || '<em>No active workshop workers</em>';

    this.inspectorContent.innerHTML = `
      <div class="inspector-header">
        <div class="avatar-box building-box">
          <span>🏛️</span>
        </div>
        <div class="header-info">
          <h3>${p.name || `Parcel ${p.id.toUpperCase()}`}</h3>
          <div class="sub-badge badge-${p.district.replace(/_/g, '-')}">${p.district.replace(/_/g, ' ').toUpperCase()}</div>
          <div class="trade-title">${p.craft ? `Guild: ${p.craft.name}` : (p.isShed ? 'Utility Shed' : 'Residential Dwelling')}</div>
        </div>
      </div>

      <div class="stat-grid">
        <div class="stat-card">
          <div class="stat-label">Street Frontage</div>
          <div class="stat-val">📍 ${p.streetName}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Architectural Archetype</div>
          <div class="stat-val highlight">${p.buildingType.replace(/_/g, ' ')}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Dimensions & Elevation</div>
          <div class="stat-val">${p.width}m × ${p.depth}m • +${p.elevation}m Loess Hill</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Hung Trade Sign</div>
          <div class="stat-val">🪧 ${p.craft ? p.craft.sign : 'None'}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Structural Age</div>
          <div class="stat-val">${aging.ageYears} years (${aging.maintenanceState.toUpperCase()})</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Ridge Sag & Wall Lean</div>
          <div class="stat-val warning">Sag: ${sagMm} mm • Tilt: ${aging.wallLeanAngle}°</div>
        </div>
      </div>

      <h4 class="section-title">👥 Household Residents (${p.residents.length})</h4>
      <div class="pill-list">${residentTags}</div>

      <h4 class="section-title">⚒️ Workshop Master & Journeymen (${p.workplaceFor.length})</h4>
      <div class="pill-list">${workerTags}</div>

      <h4 class="section-title">📦 Yard Clutter & Construction</h4>
      <div class="clutter-tags">
        ${p.scaffolding ? '<span class="tag-scaffold">🚧 Active Timber Scaffolding</span>' : ''}
        ${p.clutter.map(c => `<span class="tag-clutter">${c.replace(/_/g, ' ')}</span>`).join('')}
      </div>
    `;

    // Click on citizen pills
    this.inspectorContent.querySelectorAll('.citizen-pill').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const cid = (e.currentTarget as HTMLElement).getAttribute('data-cit-id');
        const cit = this.sim.citizens.find(c => c.id === cid);
        if (cit) this.inspectCitizen(cit);
      });
    });

    this.inspectorPanel.classList.add('open');
  }

  public closeInspector(): void {
    this.inspectorPanel.classList.remove('open');
    this.sim.selectedCitizen = null;
    this.sim.selectedParcel = null;
    this.stopFollowing();
  }

  private stopFollowing(): void {
    if (!this.following) return;
    this.following = null;
    this.onFollowToggle?.(null);
  }
}
