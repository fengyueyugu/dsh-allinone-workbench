/**
 * Client UI of `allinone-workbench` — Alpine Porcelain Light Frosted Glass DSH Plugin
 *
 * Design Language: macOS Vibrancy Light Frosted Glass + Restrained Chromatic Accents
 *   - Translucent layered light glass surfaces (`backdrop-filter: blur(...) saturate(...)`)
 *   - Subtle multi-point ambient aurora mesh behind frosted porcelain cards
 *   - Harmonious per-domain color accents (Indigo · Sky · Violet · Emerald · Amber · Rose)
 *   - Full `-webkit-app-region: no-drag` + floating top-cleared sheet to prevent macOS titlebar click swallowing
 *
 * Features:
 *   1. Native `conversation.input.model.options` slot -> Antigravity-style frosted "View Usage" circular-ring popover
 *   2. Auto-calibration first on every quota card (manual fallback hidden unless auto-fetch unavailable)
 *   3. "Token 大屏" (Multi-Platform Token Analytics incl. DeepSeek + Antigravity + Codex + oMLX + Kiro)
 *   4. "模型配置" (Per-engine Model Whitelist incl. DeepSeek Account/API Key + Read-Only Platform Extensions)
 *   5. "项目目录配置" (Auto-Aligned Workspaces: exact match auto-selected; unmatched auto-created at same local directory)
 *   6. Cascading Multi-Engine Dispatch (Engine -> whitelisted filterable Model dropdown -> Effort -> Workspace)
 */
window.__ModuleLoader__.load({
  id: 'allinone-workbench',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const HUB_URL = 'http://127.0.0.1:4310';

    const uiBus = {
      listeners: new Set(),
      emit(evt) { for (const fn of this.listeners) { try { fn(evt); } catch {} } },
      on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
    };

    // ========================================================================
    // Alpine Porcelain Light Frosted Glass Design Tokens (Single Unified Style)
    // ========================================================================
    const T = {
      name: 'light',
      backdrop: 'rgba(15, 23, 42, 0.20)',
      canvas: 'rgba(246, 249, 255, 0.86)',
      canvasMesh:
        'radial-gradient(640px 400px at 8% -4%, rgba(99, 102, 241, 0.13), transparent 64%), ' +
        'radial-gradient(540px 360px at 94% 4%, rgba(14, 165, 233, 0.11), transparent 62%), ' +
        'radial-gradient(560px 380px at 50% 106%, rgba(16, 185, 129, 0.08), transparent 65%), ' +
        'rgba(246, 249, 255, 0.88)',
      canvasHeader: 'rgba(255, 255, 255, 0.84)',
      card: 'rgba(255, 255, 255, 0.86)',
      cardHover: 'rgba(255, 255, 255, 0.96)',
      well: 'rgba(241, 245, 253, 0.82)',
      input: 'rgba(255, 255, 255, 0.94)',
      popoverBg: 'rgba(255, 255, 255, 0.93)',
      glassBlur: 'blur(20px) saturate(160%)',
      cardBlur: 'none',
      border: 'rgba(148, 163, 184, 0.28)',
      borderStrong: 'rgba(100, 116, 139, 0.36)',
      specular: 'inset 0 1px 0 rgba(255, 255, 255, 0.96)',
      shadow: '0 4px 18px rgba(15, 23, 42, 0.055), 0 1px 2px rgba(15, 23, 42, 0.04)',
      drawerShadow: '0 22px 58px rgba(15, 23, 42, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.96)',
      ink: '#0f172a',
      ink2: '#475569',
      muted: '#64748b',
      accent: '#4f46e5',
      accentGrad: 'linear-gradient(135deg, #4f46e5 0%, #0284c7 100%)',
      accentSoft: 'rgba(79, 70, 229, 0.10)',
      accentInk: '#4338ca',
      accentBorder: 'rgba(99, 102, 241, 0.38)',
      violet: '#7c3aed',
      violetSoft: 'rgba(124, 58, 237, 0.10)',
      ok: '#059669',
      okSoft: 'rgba(5, 150, 105, 0.10)',
      sky: '#0284c7',
      skySoft: 'rgba(2, 132, 199, 0.10)',
      warn: '#d97706',
      warnSoft: 'rgba(217, 119, 6, 0.11)',
      danger: '#e11d48',
      dangerSoft: 'rgba(225, 29, 72, 0.10)',
      rose: '#db2777',
      roseSoft: 'rgba(219, 39, 119, 0.10)',
      ringTrack: 'rgba(148, 163, 184, 0.24)',
      gridLine: 'rgba(148, 163, 184, 0.22)',
      consoleBg: 'rgba(241, 245, 253, 0.94)',
      consoleInk: '#1e293b',
      pillBg: 'rgba(255, 255, 255, 0.88)',
      pillHover: 'rgba(255, 255, 255, 0.98)',
      pillInk: '#0f172a',
    };

    function injectStylesOnce() {
      if (typeof document === 'undefined') return;
      const id = 'allinone-workbench-studio-styles';
      if (document.getElementById(id)) return;
      const style = document.createElement('style');
      style.id = id;
      style.textContent = `
        @keyframes aow-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        @keyframes aow-slide { from { opacity: 0; transform: translateX(18px) scale(0.99); } to { opacity: 1; transform: translateX(0) scale(1); } }
        @keyframes aow-pop { from { opacity: 0; transform: translateY(4px) scale(0.985); } to { opacity: 1; transform: translateY(0) scale(1); } }
        @keyframes aow-pulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: 0.45; transform: scale(0.86); } }
        .aow-spin { animation: aow-spin 0.8s linear infinite; display: inline-flex; }
        .aow-slide { animation: aow-slide 210ms cubic-bezier(0.16, 1, 0.3, 1); }
        .aow-pop { animation: aow-pop 150ms cubic-bezier(0.16, 1, 0.3, 1); }
        .aow-pulse { animation: aow-pulse 1.1s ease-in-out infinite; }
        /* Critical macOS Electron non-fullscreen titlebar drag guard */
        .aow-nodrag, .aow-nodrag * {
          -webkit-app-region: no-drag !important;
          app-region: no-drag !important;
        }
        .aow-mono { font-family: ui-monospace, "SF Mono", "JetBrains Mono", Menlo, monospace; font-variant-numeric: tabular-nums; }
        .aow-scroll::-webkit-scrollbar { width: 6px; height: 6px; }
        .aow-scroll::-webkit-scrollbar-track { background: transparent; }
        .aow-scroll::-webkit-scrollbar-thumb { background: rgba(130, 143, 166, 0.30); border-radius: 999px; }
        .aow-scroll::-webkit-scrollbar-thumb:hover { background: rgba(99, 102, 241, 0.55); }
        .aow-opt-row {
          width: 100%;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding: 8px 10px;
          margin-top: 4px;
          border: none;
          border-top: 1px solid var(--dsw-alias-border-l1, rgba(255,255,255,0.1));
          background: transparent;
          color: var(--dsw-alias-label-primary, #f1f5f9);
          font-family: inherit;
          font-size: 13px;
          font-weight: 500;
          border-radius: 8px;
          cursor: pointer;
          transition: background 110ms ease;
          -webkit-app-region: no-drag !important;
        }
        .aow-opt-row:hover {
          background: var(--dsw-alias-interactive-bg-hover, rgba(255,255,255,0.08));
        }
      `;
      document.head.appendChild(style);
    }

    // Minimalist Geometric Line Icons (15x15)
    function Icon({ name, size = 15, style = {} }) {
      const common = {
        width: size,
        height: size,
        viewBox: '0 0 20 20',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.7,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        style: { flex: '0 0 auto', ...style },
        'aria-hidden': 'true',
      };
      switch (name) {
        case 'gauge':
          return h('svg', common, h('path', { d: 'M3.5 14.5a7.5 7.5 0 1 1 13 0' }), h('path', { d: 'M10 11l3.2-3.2' }), h('circle', { cx: 10, cy: 11, r: 1.2, fill: 'currentColor', stroke: 'none' }));
        case 'chart':
          return h('svg', common, h('path', { d: 'M3.5 16.5h13' }), h('rect', { x: 4.5, y: 10, width: 2.6, height: 6.5, rx: 0.8 }), h('rect', { x: 8.7, y: 6.2, width: 2.6, height: 10.3, rx: 0.8 }), h('rect', { x: 12.9, y: 3.5, width: 2.6, height: 13, rx: 0.8 }));
        case 'sliders':
          return h('svg', common, h('path', { d: 'M3.5 5.5h13M3.5 10h13M3.5 14.5h13' }), h('circle', { cx: 7, cy: 5.5, r: 1.8, fill: 'currentColor' }), h('circle', { cx: 13, cy: 10, r: 1.8, fill: 'currentColor' }), h('circle', { cx: 8.5, cy: 14.5, r: 1.8, fill: 'currentColor' }));
        case 'folder':
          return h('svg', common, h('path', { d: 'M3 5.5A1.5 1.5 0 0 1 4.5 4h3.2l1.6 1.8h6.2A1.5 1.5 0 0 1 17 7.3v7.2a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 14.5v-9z' }));
        case 'terminal':
          return h('svg', common, h('rect', { x: 2.8, y: 3.8, width: 14.4, height: 12.4, rx: 2.2 }), h('path', { d: 'M6 8l2.6 2.2L6 12.4M10.5 12.4h3.5' }));
        case 'code':
          return h('svg', common, h('path', { d: 'M7.2 6.5L3.6 10l3.6 3.5M12.8 6.5L16.4 10l-3.6 3.5M11.2 4.5l-2.4 11' }));
        case 'refresh':
          return h('svg', common, h('path', { d: 'M16.2 10a6.2 6.2 0 1 1-1.5-4.1' }), h('path', { d: 'M16.4 3.8v3.1h-3.1' }));
        case 'spark':
          return h('svg', common, h('path', { d: 'M10 2.8l1.6 4.7 4.7 1.6-4.7 1.6L10 15.4l-1.6-4.7-4.7-1.6 4.7-1.6L10 2.8z' }));
        case 'check':
          return h('svg', common, h('path', { d: 'M4.5 10.4l3.5 3.4 7.5-7.6' }));
        case 'external':
          return h('svg', common, h('path', { d: 'M11.5 3.5h5v5M16.5 3.5L9.5 10.5M14.5 11.5v3.2a1.8 1.8 0 0 1-1.8 1.8H5.3a1.8 1.8 0 0 1-1.8-1.8V7.3a1.8 1.8 0 0 1 1.8-1.8h3.2' }));
        case 'puzzle':
          return h('svg', common, h('path', { d: 'M8 4.2a1.8 1.8 0 1 1 3.6 0H14a1.5 1.5 0 0 1 1.5 1.5v2.6a1.8 1.8 0 1 1 0 3.4v2.6a1.5 1.5 0 0 1-1.5 1.5H5.5A1.5 1.5 0 0 1 4 14.3V5.7a1.5 1.5 0 0 1 1.5-1.5H8z' }));
        case 'book':
          return h('svg', common, h('path', { d: 'M4.2 4.5h4.3a2.2 2.2 0 0 1 2.2 2.2v9a1.8 1.8 0 0 0-1.8-1.5H4.2V4.5zM15.8 4.5h-4.3a2.2 2.2 0 0 0-2.2 2.2v9a1.8 1.8 0 0 1 1.8-1.5h4.7V4.5z' }));
        case 'plug':
          return h('svg', common, h('path', { d: 'M7.5 3.5v3.8M12.5 3.5v3.8M5.5 7.3h9v2.8a4.5 4.5 0 0 1-9 0V7.3zM10 14.6v2.6' }));
        case 'play':
          return h('svg', common, h('polygon', { points: '6.5,4.2 16,10 6.5,15.8', fill: 'currentColor', stroke: 'none' }));
        case 'stop':
          return h('svg', common, h('rect', { x: 5.5, y: 5.5, width: 9, height: 9, rx: 1.8, fill: 'currentColor', stroke: 'none' }));
        case 'key':
          return h('svg', common, h('circle', { cx: 7, cy: 10, r: 3 }), h('path', { d: 'M10 10h7M14.5 10v2.5M17 10v2' }));
        case 'globe':
          return h('svg', common, h('circle', { cx: 10, cy: 10, r: 6.8 }), h('path', { d: 'M3.5 10h13M10 3.2c2.1 2 3.1 4.3 3.1 6.8s-1 4.8-3.1 6.8c-2.1-2-3.1-4.3-3.1-6.8s1-4.8 3.1-6.8z' }));
        default:
          return null;
      }
    }

    function formatTokens(n) {
      const v = Number(n) || 0;
      if (v >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
      if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
      if (v >= 1e3) return `${(v / 1e3).toFixed(1)}K`;
      return String(Math.round(v));
    }

    function ringColor(pct, isLocal) {
      if (isLocal) return '#0ea5e9';
      if (pct == null) return '#64748b';
      if (pct >= 45) return '#10b981';
      if (pct >= 18) return '#f59e0b';
      return '#f43f5e';
    }

    function CircularRing({ percent, size = 22, stroke = 2.4, isLocal = false, trackColor = 'rgba(255,255,255,0.14)' }) {
      const clamped = percent == null ? 0 : Math.max(0, Math.min(100, Number(percent)));
      const r = (size - stroke) / 2;
      const c = 2 * Math.PI * r;
      const offset = c * (1 - clamped / 100);
      const col = ringColor(clamped, isLocal);
      return h('svg', {
        width: size,
        height: size,
        viewBox: `0 0 ${size} ${size}`,
        style: { flex: '0 0 auto', transform: 'rotate(-90deg)' },
        'aria-hidden': 'true',
      },
        h('circle', { cx: size / 2, cy: size / 2, r, fill: 'none', stroke: trackColor, strokeWidth: stroke }),
        h('circle', {
          cx: size / 2, cy: size / 2, r, fill: 'none', stroke: col, strokeWidth: stroke,
          strokeDasharray: c, strokeDashoffset: offset, strokeLinecap: 'round',
          style: { transition: 'stroke-dashoffset 280ms ease, stroke 200ms ease' },
        })
      );
    }

    function Badge({ T, tone = 'neutral', children }) {
      const map = {
        ok: { bg: T.okSoft, fg: T.ok },
        sky: { bg: T.skySoft, fg: T.sky },
        violet: { bg: T.violetSoft, fg: T.violet },
        warn: { bg: T.warnSoft, fg: T.warn },
        danger: { bg: T.dangerSoft, fg: T.danger },
        rose: { bg: T.roseSoft, fg: T.rose },
        accent: { bg: T.accentSoft, fg: T.accentInk },
        neutral: { bg: T.well, fg: T.ink2 },
      };
      const st = map[tone] || map.neutral;
      return h('span', {
        style: {
          display: 'inline-flex',
          alignItems: 'center',
          gap: '4px',
          fontSize: '11px',
          fontWeight: 600,
          padding: '2px 8px',
          borderRadius: '999px',
          background: st.bg,
          color: st.fg,
          border: `1px solid ${tone === 'neutral' ? T.border : `${st.fg}38`}`,
          whiteSpace: 'nowrap',
        },
      }, children);
    }

    // Single-pass translucent glass card: ZERO nested backdropFilter so Chromium maintains 60–120fps scrolling!
    function glassCardStyle(T, extra = {}) {
      return {
        background: T.card,
        border: `1px solid ${T.border}`,
        borderRadius: '15px',
        padding: '17px 19px',
        boxShadow: `${T.specular}, ${T.shadow}`,
        contain: 'layout style',
        ...extra,
      };
    }

    function buttonStyle(T, variant = 'default', disabled = false) {
      if (variant === 'primary') {
        return {
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          border: `1px solid ${T.accentBorder}`,
          background: T.accentGrad,
          color: '#ffffff',
          borderRadius: '10px',
          padding: '6px 13px',
          fontSize: '12px',
          fontWeight: 600,
          cursor: disabled ? 'not-allowed' : 'pointer',
          opacity: disabled ? 0.5 : 1,
          boxShadow: '0 4px 12px rgba(79, 70, 229, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.24)',
        };
      }
      return {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '5px',
        border: `1px solid ${T.borderStrong}`,
        background: T.card,
        color: T.ink,
        borderRadius: '10px',
        padding: '6px 11px',
        fontSize: '12px',
        fontWeight: 500,
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.5 : 1,
        boxShadow: T.specular,
      };
    }

    function inputStyle(T) {
      return {
        background: T.input,
        border: `1px solid ${T.borderStrong}`,
        color: T.ink,
        borderRadius: '9px',
        padding: '7px 10px',
        fontSize: '12.5px',
        outline: 'none',
      };
    }

    // ========================================================================
    // 1. Model Dropdown Slot Row (`conversation.input.model.options`)
    // ========================================================================
    function ModelMenuViewUsageRow({ dismiss }) {
      const btnRef = React.useRef(null);
      const openPop = (pinned) => {
        const rect = btnRef.current ? btnRef.current.getBoundingClientRect() : null;
        uiBus.emit({ type: 'usage-popover:open', rect, pinned, dismissModelMenu: dismiss });
      };
      return h('button', {
        ref: btnRef,
        type: 'button',
        className: 'aow-opt-row',
        onMouseEnter: () => openPop(false),
        onMouseLeave: () => uiBus.emit({ type: 'usage-popover:hover-leave' }),
        onClick: (e) => { e.preventDefault(); e.stopPropagation(); openPop(true); },
      },
        h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '8px' } },
          h(Icon, { name: 'gauge', size: 15 }),
          h('span', null, 'View Usage · 查看模型额度')
        ),
        h('span', { style: { fontSize: '14px', opacity: 0.6 } }, '›')
      );
    }

    // ========================================================================
    // 2. Antigravity-Style Floating Usage Popover
    // ========================================================================
    function AntigravityUsagePopover({ T, state, quota, refreshing, onRefresh, onOpenDrawer, onHoverEnter, onHoverLeave, onClose }) {
      if (!state || !state.open) return null;
      const items = (quota?.items || []).filter((it) =>
        ['antigravity-gemini', 'antigravity-claude', 'codex', 'kiro', 'deepseek', 'omlx'].includes(it.id)
      );

      const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
      const popW = 356;
      const popH = Math.min(548, vh - 36);
      const rect = state.rect;
      let left = vw - popW - 24;
      let top = vh - popH - 72;
      if (rect) {
        if (rect.right + 12 + popW <= vw - 12) left = rect.right + 12;
        else if (rect.left - 12 - popW >= 12) left = rect.left - 12 - popW;
        else left = Math.max(12, vw - popW - 16);
        top = Math.max(18, Math.min(vh - popH - 18, rect.bottom - popH + 18));
      }

      return h('div', {
        className: 'aow-pop aow-scroll aow-nodrag',
        onMouseEnter: onHoverEnter,
        onMouseLeave: onHoverLeave,
        style: {
          position: 'fixed',
          left: `${left}px`,
          top: `${top}px`,
          width: `${popW}px`,
          maxHeight: `${popH}px`,
          overflowY: 'auto',
          zIndex: 1600,
          background: T.popoverBg,
          backdropFilter: T.glassBlur,
          WebkitBackdropFilter: T.glassBlur,
          border: `1px solid ${T.borderStrong}`,
          borderRadius: '16px',
          boxShadow: `0 24px 58px rgba(0, 0, 0, 0.45), ${T.specular}`,
          color: T.ink,
          padding: '15px 16px',
          pointerEvents: 'auto',
        },
      },
        h('div', {
          style: {
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '13px',
            paddingBottom: '10px',
            borderBottom: `1px solid ${T.border}`,
          },
        },
          h('span', { style: { fontSize: '13.5px', fontWeight: 700 } }, 'Usage · 模型剩余额度'),
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
            h('button', {
              type: 'button',
              style: { ...buttonStyle(T, 'default', refreshing), padding: '4px 8px', fontSize: '11px' },
              disabled: refreshing,
              onClick: onRefresh,
              title: '自动校准实时额度',
            }, h('span', { className: refreshing ? 'aow-spin' : '' }, h(Icon, { name: 'refresh', size: 12 }))),
            h('button', {
              type: 'button',
              style: { ...buttonStyle(T, 'default', false), padding: '4px 9px', fontSize: '11px' },
              onClick: () => {
                if (state.dismissModelMenu) { try { state.dismissModelMenu(); } catch {} }
                onClose();
                onOpenDrawer('quota');
              },
            }, '工作台'),
            h('button', {
              type: 'button',
              style: { ...buttonStyle(T, 'default', false), padding: '4px 7px', fontSize: '11px' },
              onClick: onClose,
            }, '✕')
          )
        ),
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: '14px' } },
          items.map((it) => {
            const wins = Array.isArray(it.windows) && it.windows.length > 0
              ? it.windows
              : [{ id: 'p', label: it.billingCycle || 'Limit', remainingPercent: it.remainingPercent, resetText: it.resetText }];
            return h('div', { key: it.id, style: { display: 'flex', flexDirection: 'column', gap: '7px' } },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
                h('span', { style: { fontSize: '12.5px', fontWeight: 700, color: T.ink } }, it.name),
                h(Badge, { T, tone: it.autoFetched ? 'ok' : 'neutral' }, it.autoFetched ? '自动同步' : '本地基准')
              ),
              wins.map((w) =>
                h('div', {
                  key: `${it.id}-${w.id}`,
                  style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', paddingLeft: '2px' },
                },
                  h('div', { style: { minWidth: 0 } },
                    h('div', { style: { fontSize: '12px', color: T.ink2 } }, w.label),
                    w.resetText && h('div', { className: 'aow-mono', style: { fontSize: '11px', color: T.muted, marginTop: '1px' } }, w.resetText)
                  ),
                  h('div', { style: { display: 'inline-flex', alignItems: 'center', gap: '8px', flex: '0 0 auto' } },
                    h('span', { className: 'aow-mono', style: { fontSize: '12px', fontWeight: 600, color: T.ink } },
                      it.id === 'omlx' ? (w.remainingPercent > 0 ? 'Free' : 'Off') : `${w.remainingPercent ?? '?'}% left`
                    ),
                    h(CircularRing, { percent: w.remainingPercent, size: 20, stroke: 2.3, isLocal: it.id === 'omlx', trackColor: T.ringTrack })
                  )
                )
              )
            );
          })
        )
      );
    }

    // ========================================================================
    // 3. Token Analytics Dashboard Tab (New Executive Telemetry Screen)
    // ========================================================================
    function TokenDashboardTab({ T, analytics, daysRange, onChangeDays, onRefresh, refreshing }) {
      const [hoverIdx, setHoverIdx] = React.useState(null);
      const summary = analytics?.summary || {};
      const byPlatform = analytics?.byPlatform || [];
      const dailyTrend = analytics?.dailyTrend || [];
      const topModels = analytics?.topModels || [];
      const platColor = Object.fromEntries(byPlatform.map((p) => [p.id, p.color]));

      const maxDaily = React.useMemo(() => {
        let mx = 1;
        for (const d of dailyTrend) if (d.totalTokens > mx) mx = d.totalTokens;
        return mx;
      }, [dailyTrend]);

      const activeDay = hoverIdx !== null && dailyTrend[hoverIdx] ? dailyTrend[hoverIdx] : dailyTrend[dailyTrend.length - 1] || null;

      // SVG Stacked Bar Chart dimensions
      const chartW = 760;
      const chartH = 210;
      const padL = 52;
      const padR = 16;
      const padT = 16;
      const padB = 28;
      const plotW = chartW - padL - padR;
      const plotH = chartH - padT - padB;
      const barStep = dailyTrend.length > 0 ? plotW / dailyTrend.length : plotW;
      const barW = Math.max(8, Math.min(30, barStep * 0.6));
      const platformOrder = ['deepseek', 'antigravity', 'codex', 'kiro', 'omlx', 'other'];
      const srcs = analytics?.sources || {};
      const activeDayBreakdown = activeDay && activeDay.byPlatform
        ? Object.entries(activeDay.byPlatform)
            .filter(([, v]) => v > 0)
            .sort((a, b) => b[1] - a[1])
            .map(([k, v]) => `${(byPlatform.find((p) => p.id === k)?.name || k)} ${formatTokens(v)}`)
            .join(' · ')
        : '';

      // SVG Donut segments
      const donutR = 54;
      const donutC = 2 * Math.PI * donutR;
      let accOffset = 0;
      const donutSegs = byPlatform.map((p) => {
        const len = (p.sharePercent / 100) * donutC;
        const seg = { ...p, dash: len, offset: accOffset };
        accOffset += len;
        return seg;
      });

      const cardBox = glassCardStyle(T);

      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '18px' } },
        // 4 Hero KPI Cards with subtle harmonious chromatic top accent edge
        h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px' } },
          h('div', { style: { ...cardBox, borderTop: `2px solid ${T.accent}` } },
            h('div', { style: { fontSize: '11.5px', fontWeight: 600, color: T.accentInk } }, '全平台累计 Token 总量'),
            h('div', { className: 'aow-mono', style: { fontSize: '26px', fontWeight: 700, color: T.ink, marginTop: '6px', letterSpacing: '-0.02em' } },
              formatTokens(summary.totalTokens)
            ),
            h('div', { className: 'aow-mono', style: { fontSize: '11.5px', color: T.ink2, marginTop: '6px' } },
              `输入 ${formatTokens(summary.totalInput)} · 缓存 ${formatTokens(summary.totalCacheRead)} · 输出 ${formatTokens(summary.totalOutput)}`
            )
          ),

          h('div', { style: { ...cardBox, borderTop: `2px solid ${T.ok}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' } },
            h('div', null,
              h('div', { style: { fontSize: '11.5px', fontWeight: 600, color: T.ok } }, '全平台缓存命中率'),
              h('div', { className: 'aow-mono', style: { fontSize: '26px', fontWeight: 700, color: T.ok, marginTop: '6px', letterSpacing: '-0.02em' } },
                `${summary.overallCacheHitRate ?? 0}%`
              ),
              h('div', { className: 'aow-mono', style: { fontSize: '11.5px', color: T.ink2, marginTop: '6px' } },
                `累计 ${(summary.totalCalls || 0).toLocaleString()} 次模型调用`
              )
            ),
            h(CircularRing, { percent: summary.overallCacheHitRate ?? 0, size: 46, stroke: 4.5, trackColor: T.ringTrack })
          ),

          h('div', { style: { ...cardBox, borderTop: `2px solid ${T.violet}` } },
            h('div', { style: { fontSize: '11.5px', fontWeight: 600, color: T.violet } }, `最近活跃日 (${summary.latestActiveDate || '-'})`),
            h('div', { className: 'aow-mono', style: { fontSize: '26px', fontWeight: 700, color: T.ink, marginTop: '6px', letterSpacing: '-0.02em' } },
              formatTokens(summary.latestDayTokens)
            ),
            h('div', { className: 'aow-mono', style: { fontSize: '11.5px', color: T.ink2, marginTop: '6px' } },
              `当日 ${summary.latestDayCalls || 0} 次调用 · 覆盖 ${byPlatform.length} 个平台`
            )
          ),

          h('div', { style: { ...cardBox, borderTop: `2px solid ${T.sky}` } },
            h('div', { style: { fontSize: '11.5px', fontWeight: 600, color: T.sky } }, '本地零成本算力 · DSH 实付'),
            h('div', { className: 'aow-mono', style: { fontSize: '26px', fontWeight: 700, color: T.sky, marginTop: '6px', letterSpacing: '-0.02em' } },
              formatTokens(summary.localFreeTokens)
            ),
            h('div', { className: 'aow-mono', style: { fontSize: '11.5px', color: T.ink2, marginTop: '6px' } },
              `oMLX ${summary.omlxAvgTps || 0} tok/s · DSH 账本 ¥${(summary.totalCostCny || 0).toFixed(2)}`
            )
          )
        ),

        // Daily Stacked Token Trend Chart (Inline SVG)
        h('div', { style: cardBox },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' } },
            h('div', null,
              h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                h('span', { style: { fontSize: '14.5px', fontWeight: 700, color: T.ink } }, '多平台每日 Token 消耗趋势'),
                srcs.antigravityTranscripts > 0 && h(Badge, { T, tone: 'sky' }, `Antigravity ${srcs.antigravityTranscripts} 会话`),
                srcs.codexSessions > 0 && h(Badge, { T, tone: 'ok' }, `Codex ${srcs.codexSessions} 会话`)
              ),
              h('div', { className: 'aow-mono', style: { fontSize: '11.5px', color: T.ink2, marginTop: '4px' } },
                activeDay
                  ? `${activeDay.date} · 合计 ${formatTokens(activeDay.totalTokens)} tok (${activeDay.calls} 次)${activeDayBreakdown ? ` · ${activeDayBreakdown}` : ''}`
                  : '暂无历史数据'
              )
            ),
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
              [7, 14, 30, 0].map((d) => {
                const active = daysRange === d;
                return h('button', {
                  key: d,
                  type: 'button',
                  onClick: () => onChangeDays(d),
                  style: {
                    padding: '4px 10px',
                    borderRadius: '8px',
                    border: `1px solid ${active ? T.accentBorder : T.border}`,
                    background: active ? T.accentSoft : 'transparent',
                    color: active ? T.accentInk : T.ink2,
                    fontSize: '11.5px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  },
                }, d === 0 ? '全部' : `${d} 天`);
              })
            )
          ),

          // Legend
          h('div', { style: { display: 'flex', gap: '14px', flexWrap: 'wrap', marginBottom: '8px' } },
            byPlatform.map((p) =>
              h('span', { key: p.id, style: { display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', color: T.ink2 } },
                h('span', { style: { width: '9px', height: '9px', borderRadius: '3px', background: p.color } }),
                p.name
              )
            )
          ),

          dailyTrend.length === 0
            ? h('div', { style: { padding: '36px 0', textAlign: 'center', color: T.muted, fontSize: '12.5px' } }, '暂无按日统计记录')
            : h('svg', { viewBox: `0 0 ${chartW} ${chartH}`, style: { width: '100%', height: 'auto', display: 'block' } },
                // Horizontal dashed gridlines
                [0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
                  const y = padT + plotH * (1 - ratio);
                  return h('g', { key: idx },
                    h('line', { x1: padL, y1: y, x2: chartW - padR, y2: y, stroke: T.gridLine, strokeDasharray: idx === 0 ? 'none' : '3 4' }),
                    h('text', {
                      x: padL - 8, y: y + 4, textAnchor: 'end',
                      fill: T.muted, fontSize: '10', fontFamily: 'ui-monospace, Menlo, monospace',
                    }, formatTokens(maxDaily * ratio))
                  );
                }),
                // Stacked Bars
                dailyTrend.map((d, i) => {
                  const x = padL + i * barStep + (barStep - barW) / 2;
                  let yCursor = padT + plotH;
                  const isHovered = hoverIdx === i;
                  const showLabel = dailyTrend.length <= 14 || i % Math.ceil(dailyTrend.length / 10) === 0 || i === dailyTrend.length - 1;
                  return h('g', {
                    key: d.date,
                    style: { cursor: 'pointer' },
                    onMouseEnter: () => setHoverIdx(i),
                    onMouseLeave: () => setHoverIdx(null),
                  },
                    h('rect', {
                      x: padL + i * barStep, y: padT, width: barStep, height: plotH,
                      fill: isHovered ? T.accentSoft : 'transparent', rx: 4,
                    }),
                    platformOrder.map((pid) => {
                      const val = d.byPlatform?.[pid] || 0;
                      if (val <= 0) return null;
                      const bh = Math.max(2, (val / maxDaily) * plotH);
                      yCursor -= bh;
                      return h('rect', {
                        key: pid,
                        x, y: yCursor, width: barW, height: bh, rx: 3,
                        fill: platColor[pid] || '#6366f1',
                        opacity: hoverIdx === null || isHovered ? 0.92 : 0.45,
                      });
                    }),
                    showLabel && h('text', {
                      x: x + barW / 2, y: chartH - 8, textAnchor: 'middle',
                      fill: isHovered ? T.ink : T.muted, fontSize: '10', fontFamily: 'ui-monospace, Menlo, monospace',
                    }, d.date.slice(5))
                  );
                })
              )
        ),

        // Bottom 2-Column Row: Platform Donut Share + Top Models Leaderboard
        h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '16px' } },
          // Platform Distribution
          h('div', { style: cardBox },
            h('div', { style: { fontSize: '14.5px', fontWeight: 700, color: T.ink, marginBottom: '14px' } }, '各平台 Token 分布占比'),
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '20px', flexWrap: 'wrap' } },
              h('div', { style: { position: 'relative', width: '136px', height: '136px', flex: '0 0 auto' } },
                h('svg', { width: 136, height: 136, viewBox: '0 0 136 136', style: { transform: 'rotate(-90deg)' } },
                  h('circle', { cx: 68, cy: 68, r: donutR, fill: 'none', stroke: T.ringTrack, strokeWidth: 14 }),
                  donutSegs.map((seg) =>
                    h('circle', {
                      key: seg.id,
                      cx: 68, cy: 68, r: donutR, fill: 'none',
                      stroke: seg.color, strokeWidth: 14,
                      strokeDasharray: `${Math.max(0, seg.dash - 1.5)} ${donutC}`,
                      strokeDashoffset: -seg.offset,
                    })
                  )
                ),
                h('div', {
                  style: {
                    position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column',
                    alignItems: 'center', justifyContent: 'center', pointerEvents: 'none',
                  },
                },
                  h('span', { className: 'aow-mono', style: { fontSize: '16px', fontWeight: 800, color: T.ink } }, formatTokens(summary.totalTokens)),
                  h('span', { style: { fontSize: '10.5px', color: T.muted } }, 'TOTAL TOKENS')
                )
              ),
              h('div', { style: { flex: '1 1 200px', display: 'flex', flexDirection: 'column', gap: '10px' } },
                byPlatform.map((p) =>
                  h('div', { key: p.id, style: { display: 'flex', flexDirection: 'column', gap: '4px' } },
                    h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12.5px' } },
                      h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '7px', fontWeight: 600, color: T.ink } },
                        h('span', { style: { width: '9px', height: '9px', borderRadius: '999px', background: p.color } }),
                        p.name
                      ),
                      h('span', { className: 'aow-mono', style: { fontWeight: 600, color: T.ink } },
                        `${formatTokens(p.totalTokens)} (${p.sharePercent}%)`
                      )
                    ),
                    h('div', { style: { height: '5px', borderRadius: '999px', background: T.ringTrack, overflow: 'hidden' } },
                      h('div', { style: { width: `${Math.max(2, p.sharePercent)}%`, height: '100%', background: p.color, borderRadius: '999px' } })
                    ),
                    h('div', { className: 'aow-mono', style: { fontSize: '11px', color: T.muted, display: 'flex', justifyContent: 'space-between' } },
                      h('span', null, `${p.calls.toLocaleString()} calls · 命中 ${p.cacheHitRate}%`),
                      p.costCny > 0 ? h('span', null, `¥${p.costCny.toFixed(2)}`) : h('span', null, p.id === 'omlx' ? '本地免费' : '订阅包含')
                    )
                  )
                )
              )
            )
          ),

          // Top Models Leaderboard
          h('div', { style: cardBox },
            h('div', { style: { fontSize: '14.5px', fontWeight: 700, color: T.ink, marginBottom: '12px' } }, '模型消耗排行榜'),
            h('div', { className: 'aow-scroll', style: { overflowX: 'auto' } },
              h('table', { style: { width: '100%', borderCollapse: 'collapse', fontSize: '12px' } },
                h('thead', null,
                  h('tr', { style: { borderBottom: `1px solid ${T.border}`, color: T.muted, textAlign: 'left' } },
                    h('th', { style: { padding: '6px 8px', fontWeight: 600 } }, '模型'),
                    h('th', { style: { padding: '6px 8px', fontWeight: 600, textAlign: 'right' } }, '调用'),
                    h('th', { style: { padding: '6px 8px', fontWeight: 600, textAlign: 'right' } }, '总 Token'),
                    h('th', { style: { padding: '6px 8px', fontWeight: 600, textAlign: 'right' } }, '缓存命中')
                  )
                ),
                h('tbody', null,
                  topModels.slice(0, 10).map((m) =>
                    h('tr', { key: `${m.platform}:${m.model}`, style: { borderBottom: `1px solid ${T.border}` } },
                      h('td', { style: { padding: '8px' } },
                        h('div', { style: { fontWeight: 600, color: T.ink, wordBreak: 'break-all' } }, m.model),
                        h('div', { style: { fontSize: '10.5px', color: m.platformColor, fontWeight: 600 } }, m.platformName)
                      ),
                      h('td', { className: 'aow-mono', style: { padding: '8px', textAlign: 'right', color: T.ink2 } }, m.calls.toLocaleString()),
                      h('td', { className: 'aow-mono', style: { padding: '8px', textAlign: 'right', fontWeight: 700, color: T.ink } }, formatTokens(m.totalTokens)),
                      h('td', { className: 'aow-mono', style: { padding: '8px', textAlign: 'right', color: m.cacheHitRate >= 50 ? T.ok : T.muted } }, `${m.cacheHitRate}%`)
                    )
                  )
                )
              )
            )
          )
        )
      );
    }

    // ========================================================================
    // 4. Modality-Aware Model Test Studio + Rich Markdown Renderer + Model Management
    // ========================================================================
    const CHAT_TEST_TEMPLATES = [
      {
        id: 'env-self-check',
        label: '版本 + 工作目录自检',
        prompt:
          '请用简洁的 Markdown 结构化列表如实回答以下自检项：\n' +
          '1) 你当前实际运行的模型名称与版本；\n' +
          '2) 你当前所在的工作目录绝对路径（cwd）以及该目录下的前 5 个文件或文件夹；\n' +
          '3) 用一句话说明你最擅长承担的任务类型。',
      },
      {
        id: 'repo-overview',
        label: '工作区目录速览',
        prompt: '请查看当前工作目录结构，用 Markdown 列表从 3 个要点简述该项目的主要目录用途与核心入口文件（只读，无需修改任何文件）。',
      },
      {
        id: 'reasoning-check',
        label: '推理与边界校验',
        prompt: '请用 Markdown 简短回答：如果一个异步任务队列允许最多 3 个并发 Worker，如何保证同一个 sessionId 的写操作严格有序且不死锁？给出 3 条最关键的工程要点。',
      },
      {
        id: 'speed-bench',
        label: '流式吞吐测速',
        prompt: '请按 1 到 6 点（使用 Markdown 列表与加粗关键词），每点约 30 字，简明总结多模型 AI 工作台如何平衡推理质量、缓存命中率与本地零成本算力。',
      },
    ];

    const OCR_TEST_TEMPLATES = [
      { id: 'ocr-full', label: '全文精准识别', prompt: '请精准识别并按原始段落顺序完整提取图片中的所有文字内容（保持中英文、数字与标点准确）。' },
      { id: 'ocr-table', label: '表格转 Markdown', prompt: '请识别图片中的表格与列表信息，整理输出为规范的 Markdown 表格。' },
      { id: 'ocr-layout', label: '版面结构化解析', prompt: '请按标题、正文、字段项的结构，用清晰的 Markdown 层次还原图片中的全部信息。' },
      { id: 'ocr-kv', label: '关键字段抽取', prompt: '请提取图片中的核心关键字段（如名称、编号、日期、金额、状态或报错信息），以 Markdown 键值对列表输出。' },
    ];

    const VISION_TEST_TEMPLATES = [
      { id: 'vis-desc', label: '详细画面解读', prompt: '请用结构化 Markdown 详细描述这张图片的核心内容、布局结构与关键视觉细节。' },
      { id: 'vis-ui', label: 'UI 截图诊断', prompt: '请分析这张软件/网页界面截图：1) 指出界面中展示的核心状态或报错信息；2) 给出 3 条可落地的排错或 UI 优化建议。' },
      { id: 'vis-chart', label: '图表数据转表格', prompt: '请解读图片中的图表、指标或流程结构，并将关键数据整理为 Markdown 表格与 2 条结论。' },
      { id: 'vis-ocr', label: '图中文字提取', prompt: '请完整提取图片中所有清晰可见的中英文文字内容。' },
    ];

    const IMAGE_GEN_TEMPLATES = [
      { id: 'img-infographic', label: '极简科技架构图', prompt: 'A clean minimalist Apple-style frosted glass infographic of an AI multi-model studio desk, soft alpine porcelain white and indigo accents, studio lighting, ultra crisp vector aesthetic' },
      { id: 'img-photo', label: '建筑光影摄影', prompt: 'Architectural photography of a sunlit minimalist Kyoto timber and glass library overlooking misty pine mountains at dawn, soft natural daylight, 35mm film grain' },
      { id: 'img-icon', label: '扁平应用图标', prompt: 'A sleek macOS Big Sur app icon design featuring a translucent indigo crystal prism refracting sky blue light on a frosted white rounded square, minimal modern UI' },
      { id: 'img-product', label: '产品概念渲染', prompt: 'Industrial design studio render of a compact brushed aluminum desktop AI compute cube with subtle soft cyan status ring on a pale oak desk, diffused daylight' },
    ];

    const TTS_TEST_TEMPLATES = [
      { id: 'tts-zh', label: '中文自然播报', prompt: '你好，欢迎使用 All-in-One 多模型工作台。现在正在进行本地语音合成效果测试，请留意语调连贯度与停顿节奏。' },
      { id: 'tts-mix', label: '中英混排播报', prompt: 'DeepSeek Harness 已成功接入 oMLX Apple Silicon 本地算力，当前 GLM-OCR 识别吞吐超过 65 tokens per second，全程零云端隐私泄露。' },
      { id: 'tts-num', label: '数字与时间播报', prompt: '今日累计处理 128.5 万 Tokens，缓存命中率达到 94.2%，下次订阅配额将于 2026 年 12 月 1 日 09:00 自动重置。' },
    ];

    function inferModelModalityClient(model, engineKey = '') {
      if (model?.testKind && model?.modalityLabel) {
        return { testKind: model.testKind, modalityLabel: model.modalityLabel };
      }
      const id = String(model?.id || '').toLowerCase();
      const name = String(model?.name || '').toLowerCase();
      const desc = String(model?.description || '').toLowerCase();
      const mType = String(model?.modelType || model?.model_type || '').toLowerCase();
      const hay = `${id} ${name} ${desc}`;
      if (mType === 'embedding' || /embed|bge-|e5-|gte-|nomic-embed/.test(hay)) return { testKind: 'embedding', modalityLabel: '向量 Embedding' };
      if (mType === 'tts' || mType === 'audio-tts' || mType === 'speech' || /\btts\b|kokoro|cosyvoice|chattts|f5-tts|orpheus|parler|sesame|fish-speech/.test(hay)) return { testKind: 'tts', modalityLabel: '语音合成 TTS' };
      if (mType === 'asr' || mType === 'stt' || mType === 'whisper' || mType === 'transcription' || /whisper|\basr\b|\bstt\b|sensevoice|paraformer|funasr|parakeet/.test(hay)) return { testKind: 'asr', modalityLabel: '语音识别 ASR' };
      if (mType === 'image' || mType === 'image-gen' || mType === 'diffusion' || /gpt-image|imagen|flux|sdxl|sd3|stable-diffusion|dall-e|qwen-image|z-image|kolors|recraft|ideogram|text-to-image/.test(hay)) return { testKind: 'image-gen', modalityLabel: '生图模型' };
      if (/\bocr\b|paddleocr|glm-ocr|got-ocr|dots-ocr|deepseek-ocr/.test(hay)) return { testKind: 'ocr', modalityLabel: 'OCR 识图' };
      if (mType === 'vlm' || /\bvl\b|vision|glm-5v|deepseek-flash|gemini-|claude-|gpt-5|gpt-6|qwen3\.8|inkling/.test(hay) || ['antigravity', 'codex', 'claude'].includes(String(engineKey || '').toLowerCase())) {
        return { testKind: 'vision', modalityLabel: '问答 · 识图' };
      }
      return { testKind: 'chat', modalityLabel: '问答 · 推理' };
    }

    function modalityBadgeTone(kind) {
      if (kind === 'ocr') return 'sky';
      if (kind === 'vision') return 'violet';
      if (kind === 'image-gen') return 'rose';
      if (kind === 'tts' || kind === 'asr') return 'warn';
      if (kind === 'embedding') return 'ok';
      return 'neutral';
    }

    function modalityTestButtonLabel(kind) {
      if (kind === 'ocr') return '识图测试';
      if (kind === 'image-gen') return '生图测试';
      if (kind === 'tts') return '合成测试';
      if (kind === 'asr') return '转写测试';
      if (kind === 'embedding') return '向量测试';
      return '测试';
    }

    function makeSampleOcrImageDataUrl() {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 760;
        canvas.height = 420;
        const c = canvas.getContext('2d');
        c.fillStyle = '#f8fafc';
        c.fillRect(0, 0, 760, 420);
        c.fillStyle = '#4f46e5';
        c.fillRect(0, 0, 760, 62);
        c.fillStyle = '#ffffff';
        c.font = 'bold 24px -apple-system, "PingFang SC", sans-serif';
        c.fillText('All-in-One Workbench · OCR 识图测试样图', 28, 40);
        c.fillStyle = '#0f172a';
        c.font = 'bold 18px -apple-system, "PingFang SC", sans-serif';
        c.fillText('设备与模型验收清单（2026-11-30）', 28, 104);
        c.fillStyle = '#334155';
        c.font = '15px ui-monospace, Menlo, "PingFang SC", monospace';
        c.fillText('单号: AOW-20261130-088   状态: PASSED   环境: macOS Apple Silicon', 28, 136);
        // Table
        c.strokeStyle = '#cbd5e1';
        c.lineWidth = 1.5;
        c.strokeRect(28, 160, 704, 178);
        c.fillStyle = '#e2e8f0';
        c.fillRect(28, 160, 704, 40);
        const cols = [28, 250, 440, 590, 732];
        for (let i = 1; i < cols.length - 1; i++) {
          c.beginPath(); c.moveTo(cols[i], 160); c.lineTo(cols[i], 338); c.stroke();
        }
        for (let r = 1; r <= 3; r++) {
          const y = 160 + 40 + (r - 1) * 46;
          c.beginPath(); c.moveTo(28, y); c.lineTo(732, y); c.stroke();
        }
        const rows = [
          ['模型名称', '能力类型', '实测速率', '状态'],
          ['GLM-OCR-bf16', 'OCR 识图', '331.9 tok/s', '正常'],
          ['Qwen3.8-27B-oQ6', '多模态问答/识图', '25.1 tok/s', '正常'],
          ['DeepSeek-V4.1-Flash', '高速编码推理', '188.1 tok/s', '正常'],
        ];
        rows.forEach((row, ri) => {
          c.fillStyle = ri === 0 ? '#0f172a' : '#1e293b';
          c.font = ri === 0 ? 'bold 15px -apple-system, "PingFang SC", sans-serif' : '14px ui-monospace, "PingFang SC", monospace';
          const y = ri === 0 ? 186 : 160 + 40 + (ri - 1) * 46 + 29;
          row.forEach((cell, ci) => c.fillText(cell, cols[ci] + 12, y));
        });
        c.fillStyle = '#475569';
        c.font = '14px -apple-system, "PingFang SC", sans-serif';
        c.fillText('备注：本样图由浏览器本地生成，用于验证中英文混排、表格还原与数字识别精度。', 28, 378);
        return { dataUrl: canvas.toDataURL('image/png'), name: 'ocr-sample-card.png', width: 760, height: 420 };
      } catch {
        return null;
      }
    }

    // Zero-Dependency, XSS-Safe Rich Markdown Renderer (Pure React Elements)
    function renderInlineMarkdown(text, T, keyPrefix = 'in') {
      const str = String(text ?? '');
      const nodes = [];
      const tokenRe = /(`[^`\n]+`|\*\*[^*\n]+?\*\*|__[^_\n]+?__|\*[^*\n]+?\*|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\))/g;
      let lastIdx = 0;
      let match;
      let seg = 0;
      while ((match = tokenRe.exec(str)) !== null) {
        if (match.index > lastIdx) nodes.push(str.slice(lastIdx, match.index));
        const tok = match[0];
        if (tok.startsWith('`')) {
          nodes.push(h('code', {
            key: `${keyPrefix}-${seg++}`,
            className: 'aow-mono',
            style: {
              padding: '1px 5px', borderRadius: '5px', fontSize: '0.9em',
              background: T.card, border: `1px solid ${T.border}`, color: T.accentInk,
            },
          }, tok.slice(1, -1)));
        } else if (tok.startsWith('**') || tok.startsWith('__')) {
          nodes.push(h('strong', { key: `${keyPrefix}-${seg++}`, style: { fontWeight: 700, color: T.ink } }, tok.slice(2, -2)));
        } else if (tok.startsWith('*')) {
          nodes.push(h('em', { key: `${keyPrefix}-${seg++}`, style: { fontStyle: 'italic' } }, tok.slice(1, -1)));
        } else if (match[2] && match[3]) {
          nodes.push(h('a', {
            key: `${keyPrefix}-${seg++}`,
            href: match[3],
            target: '_blank',
            rel: 'noopener noreferrer',
            style: { color: T.accentInk, textDecoration: 'underline', textUnderlineOffset: '2px' },
          }, match[2]));
        }
        lastIdx = tokenRe.lastIndex;
      }
      if (lastIdx < str.length) nodes.push(str.slice(lastIdx));
      return nodes.length > 0 ? nodes : str;
    }

    const MarkdownView = React.memo(function MarkdownView({ T, text }) {
      const blocks = React.useMemo(() => {
        const src = String(text || '').replace(/\r\n/g, '\n');
        const lines = src.split('\n');
        const out = [];
        let i = 0;
        const splitTableRow = (ln) => ln.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());

        while (i < lines.length) {
          const line = lines[i];
          const trimmed = line.trim();
          if (!trimmed) { i++; continue; }

          // Fenced Code Block
          const fence = /^```([a-zA-Z0-9_-]*)\s*$/.exec(trimmed);
          if (fence) {
            const lang = fence[1] || '';
            const codeLines = [];
            i++;
            while (i < lines.length && !lines[i].trim().startsWith('```')) {
              codeLines.push(lines[i]);
              i++;
            }
            if (i < lines.length) i++;
            out.push({ type: 'code', lang, content: codeLines.join('\n') });
            continue;
          }

          // Heading
          const hm = /^(#{1,4})\s+(.+)$/.exec(trimmed);
          if (hm) {
            out.push({ type: 'heading', level: hm[1].length, text: hm[2].trim() });
            i++;
            continue;
          }

          // Horizontal Rule
          if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
            out.push({ type: 'hr' });
            i++;
            continue;
          }

          // Markdown Table (header + separator row)
          if (trimmed.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
            const headers = splitTableRow(line);
            i += 2;
            const rows = [];
            while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
              rows.push(splitTableRow(lines[i]));
              i++;
            }
            out.push({ type: 'table', headers, rows });
            continue;
          }

          // Blockquote
          if (trimmed.startsWith('>')) {
            const qLines = [];
            while (i < lines.length && lines[i].trim().startsWith('>')) {
              qLines.push(lines[i].trim().replace(/^>\s?/, ''));
              i++;
            }
            out.push({ type: 'quote', lines: qLines });
            continue;
          }

          // Unordered List
          if (/^[-*+•]\s+/.test(trimmed)) {
            const items = [];
            while (i < lines.length && /^\s*[-*+•]\s+/.test(lines[i])) {
              items.push(lines[i].replace(/^\s*[-*+•]\s+/, ''));
              i++;
            }
            out.push({ type: 'ul', items });
            continue;
          }

          // Ordered List
          if (/^\d+[.)]\s+/.test(trimmed)) {
            const items = [];
            while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
              items.push(lines[i].replace(/^\s*\d+[.)]\s+/, ''));
              i++;
            }
            out.push({ type: 'ol', items });
            continue;
          }

          // Paragraph
          const pLines = [];
          while (
            i < lines.length &&
            lines[i].trim() &&
            !lines[i].trim().startsWith('```') &&
            !/^#{1,4}\s+/.test(lines[i].trim()) &&
            !/^(-{3,}|\*{3,}|_{3,})$/.test(lines[i].trim()) &&
            !lines[i].trim().startsWith('>') &&
            !/^\s*[-*+•]\s+/.test(lines[i]) &&
            !/^\s*\d+[.)]\s+/.test(lines[i]) &&
            !(lines[i].includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1]))
          ) {
            pLines.push(lines[i]);
            i++;
          }
          out.push({ type: 'p', lines: pLines });
        }
        return out;
      }, [text]);

      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '9px', fontSize: '13px', lineHeight: 1.7, color: T.ink, wordBreak: 'break-word' } },
        blocks.map((b, idx) => {
          if (b.type === 'heading') {
            const sz = b.level === 1 ? '16px' : b.level === 2 ? '14.5px' : b.level === 3 ? '13.5px' : '13px';
            return h('div', {
              key: idx,
              style: {
                fontSize: sz, fontWeight: 700, color: T.ink,
                marginTop: idx > 0 ? '4px' : 0,
                paddingBottom: b.level <= 2 ? '4px' : 0,
                borderBottom: b.level <= 2 ? `1px solid ${T.border}` : 'none',
              },
            }, renderInlineMarkdown(b.text, T, `h-${idx}`));
          }
          if (b.type === 'hr') {
            return h('hr', { key: idx, style: { border: 'none', borderTop: `1px solid ${T.border}`, margin: '4px 0' } });
          }
          if (b.type === 'code') {
            return h('div', { key: idx, style: { borderRadius: '10px', overflow: 'hidden', border: `1px solid ${T.border}`, background: T.card } },
              b.lang && h('div', { className: 'aow-mono', style: { padding: '4px 10px', fontSize: '10.5px', fontWeight: 600, color: T.muted, background: T.well, borderBottom: `1px solid ${T.border}` } }, b.lang),
              h('pre', { className: 'aow-mono aow-scroll', style: { margin: 0, padding: '10px 12px', fontSize: '12px', lineHeight: 1.55, overflowX: 'auto', color: T.consoleInk, whiteSpace: 'pre' } }, b.content)
            );
          }
          if (b.type === 'table') {
            return h('div', { key: idx, className: 'aow-scroll', style: { overflowX: 'auto', borderRadius: '9px', border: `1px solid ${T.border}`, background: T.card } },
              h('table', { style: { width: '100%', borderCollapse: 'collapse', fontSize: '12px' } },
                h('thead', null,
                  h('tr', { style: { background: T.well, borderBottom: `1px solid ${T.border}` } },
                    b.headers.map((hd, hi) => h('th', { key: hi, style: { padding: '7px 10px', textAlign: 'left', fontWeight: 700, color: T.ink } }, renderInlineMarkdown(hd, T, `th-${idx}-${hi}`)))
                  )
                ),
                h('tbody', null,
                  b.rows.map((row, ri) =>
                    h('tr', { key: ri, style: { borderBottom: ri < b.rows.length - 1 ? `1px solid ${T.border}` : 'none' } },
                      row.map((cell, ci) => h('td', { key: ci, style: { padding: '7px 10px', color: T.ink2 } }, renderInlineMarkdown(cell, T, `td-${idx}-${ri}-${ci}`)))
                    )
                  )
                )
              )
            );
          }
          if (b.type === 'quote') {
            return h('blockquote', {
              key: idx,
              style: {
                margin: 0, padding: '8px 12px', borderLeft: `3px solid ${T.accent}`,
                background: T.accentSoft, borderRadius: '0 8px 8px 0', color: T.ink2, fontSize: '12.5px',
              },
            }, b.lines.map((ln, li) => h('div', { key: li }, renderInlineMarkdown(ln, T, `q-${idx}-${li}`))));
          }
          if (b.type === 'ul') {
            return h('ul', { key: idx, style: { margin: 0, paddingLeft: '20px', display: 'flex', flexDirection: 'column', gap: '4px' } },
              b.items.map((it, ii) => h('li', { key: ii }, renderInlineMarkdown(it, T, `ul-${idx}-${ii}`)))
            );
          }
          if (b.type === 'ol') {
            return h('ol', { key: idx, style: { margin: 0, paddingLeft: '22px', display: 'flex', flexDirection: 'column', gap: '4px' } },
              b.items.map((it, ii) => h('li', { key: ii }, renderInlineMarkdown(it, T, `ol-${idx}-${ii}`)))
            );
          }
          return h('div', { key: idx },
            b.lines.map((ln, li) => h('div', { key: li }, renderInlineMarkdown(ln, T, `p-${idx}-${li}`)))
          );
        })
      );
    });

    function formatAuthTypeLabel(authType) {
      if (authType === 'api-key') return 'API Key 鉴权';
      if (authType === 'local-api-key') return '本机服务 · 可选 API Key';
      if (authType === 'oauth-or-apikey') return '浏览器 OAuth / API Key 双支持';
      return '官方浏览器 OAuth';
    }

    function SpeedSparkline({ T, samples }) {
      if (!Array.isArray(samples) || samples.length < 2) return null;
      const w = 132;
      const hgt = 26;
      const maxVal = Math.max(10, ...samples);
      const pts = samples.map((v, idx) => {
        const x = (idx / (samples.length - 1)) * (w - 4) + 2;
        const y = hgt - 3 - (Math.max(0, v) / maxVal) * (hgt - 6);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      });
      const areaPts = `2,${hgt - 2} ${pts.join(' ')} ${(w - 2).toFixed(1)},${hgt - 2}`;
      return h('svg', { width: w, height: hgt, viewBox: `0 0 ${w} ${hgt}`, style: { display: 'block', flex: '0 0 auto' }, 'aria-hidden': 'true' },
        h('polygon', { points: areaPts, fill: T.accentSoft }),
        h('polyline', { points: pts.join(' '), fill: 'none', stroke: T.accent, strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' })
      );
    }

    const ModelTestSlideOver = React.memo(function ModelTestSlideOver({ T, target, projectMap, onClose, onToast, onCompleted }) {
      const workspaces = projectMap?.dshWorkspaces || [];
      const efforts = Array.isArray(target?.model?.efforts) ? target.model.efforts : [];
      const modalityInfo = React.useMemo(
        () => inferModelModalityClient(target?.model, target?.engineKey),
        [target?.model, target?.engineKey]
      );
      const baseKind = modalityInfo.testKind;

      // For multimodal `vision` models, user can toggle between `chat` Q&A and `vision` image recognition
      const [visionSubMode, setVisionSubMode] = React.useState('chat');
      const activeMode = baseKind === 'vision' ? visionSubMode : baseKind;

      const [effort, setEffort] = React.useState('');
      const [cwd, setCwd] = React.useState('');
      const [prompt, setPrompt] = React.useState(CHAT_TEST_TEMPLATES[0].prompt);
      const [activeTpl, setActiveTpl] = React.useState(CHAT_TEST_TEMPLATES[0].id);
      const [renderMode, setRenderMode] = React.useState('markdown'); // 'markdown' | 'raw'

      // Image upload state (OCR & Vision)
      const [uploadedImage, setUploadedImage] = React.useState(null); // { dataUrl, name, width, height }
      const [dragOverImg, setDragOverImg] = React.useState(false);
      const imgInputRef = React.useRef(null);

      // Image-gen state
      const [imgSize, setImgSize] = React.useState('1024x1024');
      const [imgQuality, setImgQuality] = React.useState('standard');
      const [genImages, setGenImages] = React.useState([]);

      // TTS state
      const [ttsVoices, setTtsVoices] = React.useState([{ id: 'alloy', name: 'Alloy (均衡)' }, { id: 'nova', name: 'Nova (自然女声)' }]);
      const [ttsVoice, setTtsVoice] = React.useState('alloy');
      const [ttsSpeed, setTtsSpeed] = React.useState(1.0);
      const [ttsResult, setTtsResult] = React.useState(null);

      // ASR state
      const [audioFile, setAudioFile] = React.useState(null); // { dataUrl, name, size }
      const [asrLang, setAsrLang] = React.useState('');
      const audioInputRef = React.useRef(null);

      // Embedding state
      const [embTextA, setEmbTextA] = React.useState('DeepSeek Harness 多模型统一工作台，支持本地 Apple Silicon 算力与配额调度');
      const [embTextB, setEmbTextB] = React.useState('本地 AI 模型管理中心，具备多订阅额度监测与流式性能测试能力');
      const [embResult, setEmbResult] = React.useState(null);

      // Common execution & live speed state
      const [running, setRunning] = React.useState(false);
      const [status, setStatus] = React.useState('idle');
      const [output, setOutput] = React.useState('');
      const [reasoning, setReasoning] = React.useState('');
      const [showReasoning, setShowReasoning] = React.useState(false);
      const [errorMsg, setErrorMsg] = React.useState('');
      const [metrics, setMetrics] = React.useState({
        instantTps: 0,
        avgTps: 0,
        outputTokens: 0,
        elapsedMs: 0,
        ttftMs: null,
        unit: 'tok/s',
      });
      const [speedSamples, setSpeedSamples] = React.useState([]);
      const abortRef = React.useRef(null);
      const outputRef = React.useRef(null);

      function getTemplatesForMode(mode) {
        if (mode === 'ocr') return OCR_TEST_TEMPLATES;
        if (mode === 'vision') return VISION_TEST_TEMPLATES;
        if (mode === 'image-gen') return IMAGE_GEN_TEMPLATES;
        if (mode === 'tts') return TTS_TEST_TEMPLATES;
        return CHAT_TEST_TEMPLATES;
      }

      // Reset cleanly when switching to a different model
      React.useEffect(() => {
        if (!target) return;
        if (abortRef.current) { try { abortRef.current.abort(); } catch {} abortRef.current = null; }
        const effList = Array.isArray(target.model?.efforts) ? target.model.efforts : [];
        setEffort(target.model?.defaultEffort || effList[0] || '');
        if (workspaces.length > 0) setCwd((prev) => prev || workspaces[0].normalizedPath);
        setVisionSubMode('chat');
        const initialMode = baseKind === 'vision' ? 'chat' : baseKind;
        const tpls = getTemplatesForMode(initialMode);
        setPrompt(tpls[0]?.prompt || '');
        setActiveTpl(tpls[0]?.id || 'custom');
        setRenderMode('markdown');
        setUploadedImage(null);
        setGenImages([]);
        setTtsResult(null);
        setAudioFile(null);
        setEmbResult(null);
        setRunning(false);
        setStatus('idle');
        setOutput('');
        setReasoning('');
        setShowReasoning(false);
        setErrorMsg('');
        setMetrics({ instantTps: 0, avgTps: 0, outputTokens: 0, elapsedMs: 0, ttftMs: null, unit: initialMode === 'tts' || initialMode === 'asr' ? '字/秒' : 'tok/s' });
        setSpeedSamples([]);
        if (baseKind === 'tts') {
          fetch(`${HUB_URL}/api/model-test/voices`).then((r) => r.json()).then((d) => {
            if (Array.isArray(d?.voices) && d.voices.length > 0) {
              setTtsVoices(d.voices);
              setTtsVoice(d.voices[0].id);
            }
          }).catch(() => {});
        }
      }, [target?.engineKey, target?.model?.id, baseKind]);

      React.useEffect(() => {
        if (!cwd && workspaces.length > 0) setCwd(workspaces[0].normalizedPath);
      }, [workspaces, cwd]);

      React.useEffect(() => {
        if (running && outputRef.current) {
          outputRef.current.scrollTop = outputRef.current.scrollHeight;
        }
      }, [output, running]);

      React.useEffect(() => {
        return () => {
          if (abortRef.current) { try { abortRef.current.abort(); } catch {} }
        };
      }, []);

      const loadImageFile = React.useCallback((file) => {
        if (!file || !file.type?.startsWith('image/')) {
          onToast('请上传 PNG / JPG / WebP 格式图片');
          return;
        }
        if (file.size > 16 * 1024 * 1024) {
          onToast('图片体积过大（请控制在 16MB 以内）');
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result || '');
          const img = new Image();
          img.onload = () => setUploadedImage({ dataUrl, name: file.name || 'pasted-image.png', width: img.naturalWidth, height: img.naturalHeight });
          img.onerror = () => setUploadedImage({ dataUrl, name: file.name || 'image.png', width: 0, height: 0 });
          img.src = dataUrl;
        };
        reader.readAsDataURL(file);
      }, [onToast]);

      // Support Cmd+V screenshot paste directly when in OCR / Vision mode!
      React.useEffect(() => {
        if (!target || (activeMode !== 'ocr' && activeMode !== 'vision')) return;
        const onPaste = (e) => {
          const items = e.clipboardData?.items;
          if (!items) return;
          for (const item of items) {
            if (item.type && item.type.startsWith('image/')) {
              const file = item.getAsFile();
              if (file) {
                e.preventDefault();
                loadImageFile(file);
                onToast('已从剪贴板粘贴图片');
                break;
              }
            }
          }
        };
        window.addEventListener('paste', onPaste);
        return () => window.removeEventListener('paste', onPaste);
      }, [target, activeMode, loadImageFile, onToast]);

      if (!target) return null;

      function switchVisionSubMode(nextMode) {
        if (running) return;
        setVisionSubMode(nextMode);
        const tpls = getTemplatesForMode(nextMode);
        setPrompt(tpls[0].prompt);
        setActiveTpl(tpls[0].id);
        setErrorMsg('');
      }

      function stopStream() {
        if (abortRef.current) {
          try { abortRef.current.abort(); } catch {}
          abortRef.current = null;
        }
        setRunning(false);
        setStatus('stopped');
      }

      function handleClose() {
        stopStream();
        onClose();
      }

      function loadAudioFile(file) {
        if (!file) return;
        if (file.size > 20 * 1024 * 1024) { onToast('音频体积请控制在 20MB 以内'); return; }
        const reader = new FileReader();
        reader.onload = () => setAudioFile({ dataUrl: String(reader.result || ''), name: file.name || 'audio.wav', size: file.size });
        reader.readAsDataURL(file);
      }

      async function runStreamChatOrVision() {
        const needsImage = activeMode === 'ocr' || activeMode === 'vision';
        if (needsImage && !uploadedImage) {
          onToast(activeMode === 'ocr' ? '请先上传图片、按 Cmd+V 粘贴截图，或点「生成测试样图」' : '请先上传待识别的图片（或切换回「问答自检」模式）');
          return;
        }
        const text = prompt.trim();
        if (!text && !uploadedImage) { onToast('请输入测试问题或选择一个话术模板'); return; }
        if (abortRef.current) { try { abortRef.current.abort(); } catch {} }
        const ac = new AbortController();
        abortRef.current = ac;
        setRunning(true);
        setStatus('streaming');
        setOutput('');
        setReasoning('');
        setErrorMsg('');
        setMetrics({ instantTps: 0, avgTps: 0, outputTokens: 0, elapsedMs: 0, ttftMs: null, unit: 'tok/s' });
        setSpeedSamples([]);

        const startedAt = Date.now();
        const ticker = window.setInterval(() => {
          setMetrics((prev) => ({ ...prev, elapsedMs: Date.now() - startedAt }));
        }, 250);

        try {
          const res = await fetch(`${HUB_URL}/api/dispatch/stream`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              agent: target.engineKey,
              model: target.model?.id || '',
              effort: effort || '',
              cwd: cwd || undefined,
              prompt: text,
              testKind: activeMode,
              images: needsImage && uploadedImage ? [{ dataUrl: uploadedImage.dataUrl, name: uploadedImage.name }] : [],
              timeoutMs: 180000,
            }),
            signal: ac.signal,
          });
          if (!res.ok || !res.body) {
            const errTxt = await res.text().catch(() => `HTTP ${res.status}`);
            throw new Error(errTxt.slice(0, 300));
          }

          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buf = '';
          let curEvent = 'message';
          let sawDone = false;

          const handleSsePayload = (eventName, rawData) => {
            if (!rawData) return;
            let data;
            try { data = JSON.parse(rawData); } catch { return; }
            if (eventName === 'delta') {
              if (data.channel === 'reasoning') {
                setReasoning((prev) => prev + (data.text || ''));
              } else {
                setOutput((prev) => prev + (data.text || ''));
              }
              const inst = Number(data.instantTokensPerSec || 0);
              const avg = Number(data.avgTokensPerSec || 0);
              setMetrics({
                instantTps: inst,
                avgTps: avg,
                outputTokens: Number(data.outputTokens || 0),
                elapsedMs: Number(data.elapsedMs || (Date.now() - startedAt)),
                ttftMs: data.ttftMs != null ? Number(data.ttftMs) : null,
                unit: 'tok/s',
              });
              if (inst > 0) setSpeedSamples((prev) => [...prev.slice(-27), inst]);
            } else if (eventName === 'done') {
              sawDone = true;
              if (data.output) setOutput(data.output);
              if (data.reasoning) setReasoning(data.reasoning);
              const avg = Number(data.avgTokensPerSec || 0);
              setMetrics({
                instantTps: avg,
                avgTps: avg,
                outputTokens: Number(data.outputTokens || 0),
                elapsedMs: Number(data.durationMs || (Date.now() - startedAt)),
                ttftMs: data.ttftMs != null ? Number(data.ttftMs) : null,
                unit: 'tok/s',
              });
              if (avg > 0) setSpeedSamples((prev) => [...prev.slice(-27), avg]);
              setStatus('done');
              onCompleted?.();
            } else if (eventName === 'error') {
              sawDone = true;
              setErrorMsg(data.error || '测试执行失败');
              setStatus('error');
            }
          };

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buf += decoder.decode(value, { stream: true });
            let sep;
            while ((sep = buf.indexOf('\n\n')) !== -1) {
              const block = buf.slice(0, sep);
              buf = buf.slice(sep + 2);
              curEvent = 'message';
              const dataLines = [];
              for (const line of block.split('\n')) {
                if (line.startsWith('event:')) curEvent = line.slice(6).trim();
                else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
              }
              if (dataLines.length > 0) handleSsePayload(curEvent, dataLines.join('\n'));
            }
          }
          if (!sawDone && !ac.signal.aborted) {
            setStatus('done');
            onCompleted?.();
          }
        } catch (err) {
          if (ac.signal.aborted) setStatus('stopped');
          else { setErrorMsg(err?.message || String(err)); setStatus('error'); }
        } finally {
          window.clearInterval(ticker);
          abortRef.current = null;
          setRunning(false);
        }
      }

      async function runSpecialModalityTest() {
        setRunning(true);
        setStatus('streaming');
        setErrorMsg('');
        const startedAt = Date.now();
        try {
          if (activeMode === 'embedding') {
            const res = await fetch(`${HUB_URL}/api/model-test/embedding`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ model: target.model?.id || '', texts: [embTextA, embTextB] }),
            });
            const d = await res.json();
            if (!res.ok || !d.ok) throw new Error(d.error || `HTTP ${res.status}`);
            setEmbResult(d);
            setMetrics({ instantTps: d.tokensPerSec || 0, avgTps: d.tokensPerSec || 0, outputTokens: d.totalTokens || 0, elapsedMs: d.durationMs || (Date.now() - startedAt), ttftMs: null, unit: 'tok/s' });
            setStatus('done');
          } else if (activeMode === 'tts') {
            const res = await fetch(`${HUB_URL}/api/model-test/tts`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ model: target.model?.id || '', text: prompt, voice: ttsVoice, speed: ttsSpeed, format: 'wav' }),
            });
            const d = await res.json();
            if (!res.ok || !d.ok) throw new Error(d.error || `HTTP ${res.status}`);
            setTtsResult(d);
            setMetrics({ instantTps: d.charsPerSec || 0, avgTps: d.charsPerSec || 0, outputTokens: d.charCount || 0, elapsedMs: d.durationMs || (Date.now() - startedAt), ttftMs: null, unit: '字/秒' });
            setStatus('done');
          } else if (activeMode === 'asr') {
            if (!audioFile?.dataUrl) throw new Error('请先上传需要转写的音频文件');
            const res = await fetch(`${HUB_URL}/api/model-test/asr`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ model: target.model?.id || '', audioDataUrl: audioFile.dataUrl, fileName: audioFile.name, language: asrLang }),
            });
            const d = await res.json();
            if (!res.ok || !d.ok) throw new Error(d.error || `HTTP ${res.status}`);
            setOutput(d.text || '');
            setMetrics({ instantTps: d.charsPerSec || 0, avgTps: d.charsPerSec || 0, outputTokens: d.tokenCount || 0, elapsedMs: d.durationMs || (Date.now() - startedAt), ttftMs: null, unit: '字/秒' });
            setStatus('done');
          } else if (activeMode === 'image-gen') {
            const res = await fetch(`${HUB_URL}/api/model-test/image`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ agent: target.engineKey, model: target.model?.id || '', prompt, size: imgSize, quality: imgQuality }),
            });
            const d = await res.json();
            if (!res.ok || !d.ok) throw new Error(d.error || `HTTP ${res.status}`);
            setGenImages(d.images || []);
            setMetrics({ instantTps: 0, avgTps: 0, outputTokens: (d.images || []).length, elapsedMs: d.durationMs || (Date.now() - startedAt), ttftMs: null, unit: '张' });
            setStatus('done');
          }
        } catch (err) {
          setErrorMsg(err?.message || String(err));
          setStatus('error');
        } finally {
          setRunning(false);
        }
      }

      const speedMain = status === 'streaming' ? metrics.instantTps : metrics.avgTps;
      const currentTemplates = getTemplatesForMode(activeMode);
      const statusMeta =
        status === 'streaming' ? { label: activeMode === 'chat' || activeMode === 'ocr' || activeMode === 'vision' ? '流式生成中' : '处理中…', tone: 'accent', dot: T.accent, pulse: true } :
        status === 'done' ? { label: '测试完成', tone: 'ok', dot: T.ok, pulse: false } :
        status === 'stopped' ? { label: '已手动停止', tone: 'warn', dot: T.warn, pulse: false } :
        status === 'error' ? { label: '测试失败', tone: 'danger', dot: T.danger, pulse: false } :
        { label: '就绪', tone: 'neutral', dot: T.muted, pulse: false };

      const showImageUploader = activeMode === 'ocr' || activeMode === 'vision';
      const isStreamTextMode = activeMode === 'chat' || activeMode === 'ocr' || activeMode === 'vision';

      return h('div', {
        className: 'aow-nodrag',
        // IMPORTANT: Backdrop intentionally DOES NOT auto-close on click/drag so selecting text,
        // pasting images, scrolling, or moving mouse inside can NEVER accidentally collapse the test dialog!
        style: {
          position: 'fixed', inset: 0, zIndex: 1700,
          background: 'rgba(15, 23, 42, 0.24)',
          display: 'flex', justifyContent: 'flex-end',
          padding: '44px 14px 14px 14px',
          pointerEvents: 'auto',
          WebkitAppRegion: 'no-drag',
        },
        onMouseDown: (e) => e.stopPropagation(),
        onPointerDown: (e) => e.stopPropagation(),
        onClick: (e) => e.stopPropagation(),
      },
        h('div', {
          className: 'aow-slide aow-nodrag',
          onMouseDown: (e) => e.stopPropagation(),
          onPointerDown: (e) => e.stopPropagation(),
          onClick: (e) => e.stopPropagation(),
          style: {
            width: 'min(680px, calc(100vw - 28px))',
            height: '100%',
            background: T.canvasMesh,
            backdropFilter: T.glassBlur,
            WebkitBackdropFilter: T.glassBlur,
            border: `1px solid ${T.borderStrong}`,
            borderRadius: '18px',
            boxShadow: T.drawerShadow,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            color: T.ink,
          },
        },
          // Slide-Over Header
          h('div', {
            style: {
              padding: '14px 18px',
              background: T.canvasHeader,
              borderBottom: `1px solid ${T.border}`,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '10px',
              flex: '0 0 auto',
            },
          },
            h('div', { style: { minWidth: 0 } },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' } },
                h(Badge, { T, tone: 'violet' }, target.engineLabel),
                h(Badge, { T, tone: modalityBadgeTone(baseKind) }, modalityInfo.modalityLabel),
                h('span', { style: { fontSize: '14.5px', fontWeight: 700, color: T.ink } }, target.model?.name || target.model?.id)
              ),
              h('div', { className: 'aow-mono', style: { fontSize: '11px', color: T.muted, marginTop: '3px' } },
                `模型 ID: ${target.model?.id || 'default'} · 固定面板（点击右侧「关闭」退出）`
              )
            ),
            h('button', { type: 'button', style: buttonStyle(T), onClick: handleClose }, '关闭')
          ),

          // Dual-mode segmented bar for multimodal `vision` models (Q&A <-> Image Recognition)
          baseKind === 'vision' && h('div', {
            style: {
              padding: '9px 18px',
              background: T.canvasHeader,
              borderBottom: `1px solid ${T.border}`,
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              flex: '0 0 auto',
            },
          },
            h('span', { style: { fontSize: '11.5px', fontWeight: 600, color: T.muted } }, '测试模式:'),
            [
              { id: 'chat', label: '💬 文本问答 / 环境自检' },
              { id: 'vision', label: '🖼️ 上传图片识图' },
            ].map((mOpt) => {
              const act = visionSubMode === mOpt.id;
              return h('button', {
                key: mOpt.id,
                type: 'button',
                disabled: running,
                onClick: () => switchVisionSubMode(mOpt.id),
                style: {
                  padding: '5px 12px', borderRadius: '999px', fontSize: '12px',
                  fontWeight: act ? 700 : 500,
                  border: `1px solid ${act ? T.accentBorder : T.border}`,
                  background: act ? T.accentSoft : T.well,
                  color: act ? T.accentInk : T.ink2,
                  cursor: running ? 'not-allowed' : 'pointer',
                },
              }, mOpt.label);
            })
          ),

          // Slide-Over Body
          h('div', { className: 'aow-scroll', style: { flex: '1 1 auto', overflowY: 'auto', padding: '16px 18px 24px', display: 'flex', flexDirection: 'column', gap: '14px' } },

            // 1. Workspace & Effort selectors (for Chat mode)
            activeMode === 'chat' && h('div', { style: { display: 'grid', gridTemplateColumns: efforts.length > 0 ? '1fr 150px' : '1fr', gap: '10px' } },
              h('div', null,
                h('label', { style: { display: 'block', fontSize: '11.5px', fontWeight: 600, color: T.muted, marginBottom: '4px' } }, '测试工作目录 (cwd)'),
                h('select', {
                  className: 'aow-mono',
                  style: { ...inputStyle(T), width: '100%', padding: '6px 9px', fontSize: '12px' },
                  value: cwd,
                  onChange: (e) => setCwd(e.target.value),
                  disabled: running,
                },
                  workspaces.length === 0
                    ? h('option', { value: '' }, '默认工作目录')
                    : workspaces.map((w) => h('option', { key: w.normalizedPath, value: w.normalizedPath }, `${w.title} — ${w.path.replace(/^\/Users\/[^/]+/, '~')}`))
                )
              ),
              efforts.length > 0 && h('div', null,
                h('label', { style: { display: 'block', fontSize: '11.5px', fontWeight: 600, color: T.muted, marginBottom: '4px' } }, '思考强度'),
                h('select', {
                  className: 'aow-mono',
                  style: { ...inputStyle(T), width: '100%', padding: '6px 9px', fontSize: '12px' },
                  value: effort,
                  onChange: (e) => setEffort(e.target.value),
                  disabled: running,
                },
                  efforts.map((ef) => h('option', { key: ef, value: ef }, ef.toUpperCase()))
                )
              )
            ),

            // 2. Image Upload / Drag-Drop / Cmd+V Paste / Sample Generator (for OCR & Vision!)
            showImageUploader && h('div', {
              onDragOver: (e) => { e.preventDefault(); setDragOverImg(true); },
              onDragLeave: () => setDragOverImg(false),
              onDrop: (e) => {
                e.preventDefault();
                setDragOverImg(false);
                const f = e.dataTransfer?.files?.[0];
                if (f) loadImageFile(f);
              },
              style: {
                ...glassCardStyle(T, { padding: '13px 14px' }),
                border: `1.5px dashed ${dragOverImg ? T.accent : uploadedImage ? T.ok : T.borderStrong}`,
                background: dragOverImg ? T.accentSoft : T.card,
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
              },
            },
              h('input', {
                ref: imgInputRef,
                type: 'file',
                accept: 'image/*',
                style: { display: 'none' },
                onChange: (e) => {
                  const f = e.target.files?.[0];
                  if (f) loadImageFile(f);
                  e.target.value = '';
                },
              }),
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
                h('div', null,
                  h('div', { style: { fontSize: '12.5px', fontWeight: 700, color: T.ink } },
                    activeMode === 'ocr' ? '上传待识别图片（OCR 专用）' : '上传图片（支持拖拽 / 点击 / Cmd+V 粘贴截图）'
                  ),
                  h('div', { style: { fontSize: '11px', color: T.muted, marginTop: '2px' } },
                    '支持 PNG / JPG / WebP，本地直传不经过任何第三方中转'
                  )
                ),
                h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
                  h('button', {
                    type: 'button',
                    disabled: running,
                    style: { ...buttonStyle(T, 'default', running), padding: '5px 10px', fontSize: '11.5px' },
                    onClick: () => imgInputRef.current?.click(),
                  }, uploadedImage ? '更换图片' : '选择本地图片'),
                  h('button', {
                    type: 'button',
                    disabled: running,
                    style: { ...buttonStyle(T, 'default', running), padding: '5px 10px', fontSize: '11.5px', color: T.accentInk },
                    onClick: () => {
                      const sample = makeSampleOcrImageDataUrl();
                      if (sample) { setUploadedImage(sample); onToast('已生成内置中英表格 OCR 测试样图'); }
                    },
                  }, '生成测试样图'),
                  uploadedImage && h('button', {
                    type: 'button',
                    disabled: running,
                    style: { ...buttonStyle(T, 'default', running), padding: '5px 9px', fontSize: '11.5px', color: T.danger },
                    onClick: () => setUploadedImage(null),
                  }, '移除')
                )
              ),
              uploadedImage
                ? h('div', { style: { display: 'flex', gap: '12px', alignItems: 'center', padding: '8px', borderRadius: '10px', background: T.well, border: `1px solid ${T.border}` } },
                    h('img', {
                      src: uploadedImage.dataUrl,
                      alt: uploadedImage.name,
                      style: { maxWidth: '170px', maxHeight: '110px', borderRadius: '8px', border: `1px solid ${T.border}`, objectFit: 'contain', background: '#fff' },
                    }),
                    h('div', { style: { minWidth: 0, flex: 1 } },
                      h('div', { className: 'aow-mono', style: { fontSize: '12px', fontWeight: 700, color: T.ink, wordBreak: 'break-all' } }, uploadedImage.name),
                      uploadedImage.width > 0 && h('div', { className: 'aow-mono', style: { fontSize: '11px', color: T.muted, marginTop: '3px' } }, `${uploadedImage.width} × ${uploadedImage.height} px`),
                      h(Badge, { T, tone: 'ok' }, '图片已就绪 · 点击下方开始识别')
                    )
                  )
                : h('div', {
                    onClick: () => imgInputRef.current?.click(),
                    style: {
                      padding: '18px 12px', borderRadius: '10px', background: T.well,
                      textAlign: 'center', color: T.muted, fontSize: '12px', cursor: 'pointer',
                    },
                  }, '将图片拖放到此处、点击选择文件、按 Cmd+V 粘贴截图，或点右上角「生成测试样图」快速体验')
            ),

            // 3. Dedicated Embedding Dual-Text Panel
            activeMode === 'embedding' && h('div', { style: { ...glassCardStyle(T, { padding: '14px 15px' }), display: 'flex', flexDirection: 'column', gap: '10px' } },
              h('div', { style: { fontSize: '12.5px', fontWeight: 700, color: T.ink } }, '双文本向量化与余弦相似度测试'),
              h('div', null,
                h('label', { style: { display: 'block', fontSize: '11px', fontWeight: 600, color: T.muted, marginBottom: '4px' } }, '文本 A'),
                h('textarea', {
                  style: { ...inputStyle(T), width: '100%', minHeight: '62px', resize: 'vertical', fontFamily: 'inherit' },
                  value: embTextA, disabled: running, onChange: (e) => setEmbTextA(e.target.value),
                })
              ),
              h('div', null,
                h('label', { style: { display: 'block', fontSize: '11px', fontWeight: 600, color: T.muted, marginBottom: '4px' } }, '文本 B'),
                h('textarea', {
                  style: { ...inputStyle(T), width: '100%', minHeight: '62px', resize: 'vertical', fontFamily: 'inherit' },
                  value: embTextB, disabled: running, onChange: (e) => setEmbTextB(e.target.value),
                })
              ),
              h('div', { style: { display: 'flex', justifyContent: 'flex-end' } },
                h('button', { type: 'button', disabled: running, style: { ...buttonStyle(T, 'primary', running), padding: '7px 18px' }, onClick: runSpecialModalityTest },
                  h(Icon, { name: 'play', size: 12 }), running ? '计算中…' : '计算向量与相似度'
                )
              )
            ),

            // 4. Dedicated ASR Audio Upload Panel
            activeMode === 'asr' && h('div', { style: { ...glassCardStyle(T, { padding: '14px 15px' }), display: 'flex', flexDirection: 'column', gap: '10px' } },
              h('input', {
                ref: audioInputRef, type: 'file', accept: 'audio/*', style: { display: 'none' },
                onChange: (e) => { const f = e.target.files?.[0]; if (f) loadAudioFile(f); e.target.value = ''; },
              }),
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
                h('span', { style: { fontSize: '12.5px', fontWeight: 700, color: T.ink } }, '上传音频文件进行语音转写 (ASR)'),
                h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
                  h('select', { style: { ...inputStyle(T), padding: '5px 8px', fontSize: '11.5px' }, value: asrLang, onChange: (e) => setAsrLang(e.target.value) },
                    h('option', { value: '' }, '语言: 自动检测'),
                    h('option', { value: 'zh' }, '中文 (zh)'),
                    h('option', { value: 'en' }, 'English (en)')
                  ),
                  h('button', { type: 'button', style: { ...buttonStyle(T), padding: '5px 10px', fontSize: '11.5px' }, onClick: () => audioInputRef.current?.click() }, audioFile ? '更换音频' : '选择音频文件')
                )
              ),
              audioFile
                ? h('div', { style: { padding: '10px 12px', borderRadius: '10px', background: T.well, border: `1px solid ${T.border}`, display: 'flex', flexDirection: 'column', gap: '8px' } },
                    h('div', { className: 'aow-mono', style: { fontSize: '12px', fontWeight: 600, color: T.ink } }, `${audioFile.name} (${(audioFile.size / 1024).toFixed(1)} KB)`),
                    h('audio', { controls: true, src: audioFile.dataUrl, style: { width: '100%', height: '34px' } })
                  )
                : h('div', { onClick: () => audioInputRef.current?.click(), style: { padding: '18px', borderRadius: '10px', background: T.well, border: `1px dashed ${T.borderStrong}`, textAlign: 'center', color: T.muted, fontSize: '12px', cursor: 'pointer' } }, '点击选择 WAV / MP3 / M4A / OGG 音频文件'),
              h('div', { style: { display: 'flex', justifyContent: 'flex-end' } },
                h('button', { type: 'button', disabled: running || !audioFile, style: { ...buttonStyle(T, 'primary', running || !audioFile), padding: '7px 18px' }, onClick: runSpecialModalityTest },
                  h(Icon, { name: 'play', size: 12 }), running ? '转写中…' : '开始语音转写'
                )
              )
            ),

            // 5. Prompt Box + Templates (for Chat / OCR / Vision / Image-Gen / TTS)
            (isStreamTextMode || activeMode === 'image-gen' || activeMode === 'tts') && h('div', { style: { ...glassCardStyle(T, { padding: '13px 14px' }), display: 'flex', flexDirection: 'column', gap: '9px' } },
              h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' } },
                h('span', { style: { fontSize: '12px', fontWeight: 700, color: T.ink } },
                  activeMode === 'ocr' ? 'OCR 识别指令模板' :
                  activeMode === 'vision' ? '识图分析指令模板' :
                  activeMode === 'image-gen' ? '生图提示词模板' :
                  activeMode === 'tts' ? '语音播报试音模板' : '快捷测试话术模板'
                ),
                h('span', { style: { fontSize: '11px', color: T.muted } }, '点击一键填充，也可自由编辑')
              ),
              h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
                currentTemplates.map((tpl) => {
                  const isAct = activeTpl === tpl.id;
                  return h('button', {
                    key: tpl.id,
                    type: 'button',
                    disabled: running,
                    onClick: () => { setActiveTpl(tpl.id); setPrompt(tpl.prompt); },
                    style: {
                      padding: '4px 10px', borderRadius: '999px', fontSize: '11.5px',
                      fontWeight: isAct ? 700 : 500,
                      border: `1px solid ${isAct ? T.accentBorder : T.border}`,
                      background: isAct ? T.accentSoft : T.well,
                      color: isAct ? T.accentInk : T.ink2,
                      cursor: running ? 'not-allowed' : 'pointer',
                    },
                  }, tpl.label);
                })
              ),
              activeMode === 'image-gen' && h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
                h('select', { style: { ...inputStyle(T), padding: '5px 8px', fontSize: '12px' }, value: imgSize, onChange: (e) => setImgSize(e.target.value), disabled: running },
                  h('option', { value: '1024x1024' }, '尺寸: 1024 × 1024 (1:1)'),
                  h('option', { value: '1344x768' }, '尺寸: 1344 × 768 (16:9)'),
                  h('option', { value: '768x1344' }, '尺寸: 768 × 1344 (9:16)')
                ),
                h('select', { style: { ...inputStyle(T), padding: '5px 8px', fontSize: '12px' }, value: imgQuality, onChange: (e) => setImgQuality(e.target.value), disabled: running },
                  h('option', { value: 'standard' }, '质量: Standard'),
                  h('option', { value: 'hd' }, '质量: HD 高清')
                )
              ),
              activeMode === 'tts' && h('div', { style: { display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' } },
                h('select', { style: { ...inputStyle(T), padding: '5px 8px', fontSize: '12px', minWidth: '150px' }, value: ttsVoice, onChange: (e) => setTtsVoice(e.target.value), disabled: running },
                  ttsVoices.map((v) => h('option', { key: v.id, value: v.id }, `音色: ${v.name}`))
                ),
                h('label', { className: 'aow-mono', style: { display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', color: T.ink2 } },
                  `语速 ${Number(ttsSpeed).toFixed(1)}x`,
                  h('input', { type: 'range', min: 0.6, max: 1.8, step: 0.1, value: ttsSpeed, disabled: running, onChange: (e) => setTtsSpeed(Number(e.target.value)), style: { width: '110px' } })
                )
              ),
              h('textarea', {
                className: 'aow-scroll',
                style: { ...inputStyle(T), width: '100%', minHeight: '90px', resize: 'vertical', lineHeight: 1.55, fontFamily: 'inherit' },
                value: prompt,
                disabled: running,
                onChange: (e) => { setPrompt(e.target.value); setActiveTpl('custom'); },
                placeholder: activeMode === 'tts' ? '输入待朗读的文本…' : activeMode === 'image-gen' ? '输入生图描述提示词…' : '输入测试问题…',
              }),
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                h('div', { style: { display: 'flex', gap: '6px' } },
                  output && h('button', {
                    type: 'button',
                    style: { ...buttonStyle(T), padding: '5px 10px', fontSize: '11.5px' },
                    onClick: () => { try { navigator.clipboard.writeText(output); onToast('已复制原始 Markdown 回答'); } catch {} },
                  }, '复制回答'),
                  (output || reasoning || errorMsg || genImages.length > 0 || ttsResult) && !running && h('button', {
                    type: 'button',
                    style: { ...buttonStyle(T), padding: '5px 10px', fontSize: '11.5px' },
                    onClick: () => {
                      setOutput(''); setReasoning(''); setErrorMsg(''); setGenImages([]); setTtsResult(null); setStatus('idle');
                      setMetrics({ instantTps: 0, avgTps: 0, outputTokens: 0, elapsedMs: 0, ttftMs: null, unit: activeMode === 'tts' ? '字/秒' : 'tok/s' });
                      setSpeedSamples([]);
                    },
                  }, '清空结果')
                ),
                running && isStreamTextMode
                  ? h('button', {
                      type: 'button',
                      onClick: stopStream,
                      style: {
                        display: 'inline-flex', alignItems: 'center', gap: '6px',
                        padding: '7px 16px', borderRadius: '10px',
                        border: `1px solid ${T.danger}55`, background: T.dangerSoft,
                        color: T.danger, fontSize: '12.5px', fontWeight: 700, cursor: 'pointer',
                      },
                    }, h(Icon, { name: 'stop', size: 12 }), '停止生成')
                  : h('button', {
                      type: 'button',
                      disabled: running,
                      style: { ...buttonStyle(T, 'primary', running), padding: '7px 18px', fontSize: '12.5px' },
                      onClick: isStreamTextMode ? runStreamChatOrVision : runSpecialModalityTest,
                    },
                      h(Icon, { name: 'play', size: 12 }),
                      running ? '执行中…' : activeMode === 'ocr' ? '开始识图识别' : activeMode === 'vision' ? '开始识图分析' : activeMode === 'image-gen' ? '生成图片' : activeMode === 'tts' ? '合成语音' : '发送测试'
                    )
              )
            ),

            // 6. Optional Reasoning Preview
            reasoning && h('div', { style: { borderRadius: '11px', background: T.well, border: `1px solid ${T.border}`, padding: '10px 13px' } },
              h('div', {
                onClick: () => setShowReasoning((v) => !v),
                style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', fontSize: '11.5px', fontWeight: 600, color: T.violet },
              },
                h('span', null, `思考过程 (${reasoning.length} 字符)`),
                h('span', null, showReasoning ? '收起 ▴' : '展开 ▾')
              ),
              showReasoning && h('pre', {
                className: 'aow-scroll aow-mono',
                style: { margin: '8px 0 0', fontSize: '11.5px', color: T.ink2, whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: '160px', overflowY: 'auto' },
              }, reasoning)
            ),

            // 7. Result Surface (Tailored per Modality + Rich Markdown Rendering + Dynamic tok/s Footer!)
            h('div', { style: { ...glassCardStyle(T, { padding: '14px 15px' }), display: 'flex', flexDirection: 'column', gap: '10px', flex: '1 1 auto' } },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                h('span', { style: { fontSize: '12.5px', fontWeight: 700, color: T.ink } },
                  activeMode === 'ocr' ? 'OCR 识别结果' :
                  activeMode === 'image-gen' ? '生图结果预览' :
                  activeMode === 'tts' ? '语音合成试听' :
                  activeMode === 'asr' ? '语音转写文本' :
                  activeMode === 'embedding' ? '向量与语义相似度结果' : '模型测试回答'
                ),
                h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
                  (isStreamTextMode || activeMode === 'asr') && output && h('button', {
                    type: 'button',
                    onClick: () => setRenderMode((m) => (m === 'markdown' ? 'raw' : 'markdown')),
                    style: { ...buttonStyle(T), padding: '3px 9px', fontSize: '11px' },
                  }, renderMode === 'markdown' ? '查看原始文本' : 'Markdown 渲染'),
                  h(Badge, { T, tone: statusMeta.tone },
                    h('span', {
                      className: statusMeta.pulse ? 'aow-pulse' : '',
                      style: { width: '6px', height: '6px', borderRadius: '999px', background: statusMeta.dot, display: 'inline-block' },
                    }),
                    statusMeta.label
                  )
                )
              ),

              errorMsg
                ? h('div', { style: { padding: '12px 14px', borderRadius: '10px', background: T.dangerSoft, border: `1px solid ${T.danger}40`, color: T.danger, fontSize: '12px', whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, errorMsg)
                : activeMode === 'embedding'
                  ? (embResult
                      ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px', padding: '12px', borderRadius: '11px', background: T.consoleBg, border: `1px solid ${T.border}` } },
                          h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '14px', flexWrap: 'wrap' } },
                            h('div', null,
                              h('div', { style: { fontSize: '11.5px', color: T.muted, fontWeight: 600 } }, '余弦相似度 (Cosine Similarity)'),
                              h('div', { className: 'aow-mono', style: { fontSize: '24px', fontWeight: 800, color: T.ok, marginTop: '2px' } }, `${embResult.cosinePercent ?? 0}% (${embResult.cosineSimilarity ?? '-'})`),
                              h('div', { className: 'aow-mono', style: { fontSize: '11.5px', color: T.ink2, marginTop: '3px' } }, `向量维度: ${embResult.dimensions}-D · 共 ${embResult.count} 条向量`)
                            ),
                            h(CircularRing, { percent: embResult.cosinePercent ?? 0, size: 54, stroke: 5, trackColor: T.ringTrack })
                          ),
                          (embResult.vectorPreviews || []).map((vec, vi) =>
                            h('div', { key: vi, className: 'aow-mono', style: { fontSize: '11px', color: T.muted, background: T.card, padding: '7px 10px', borderRadius: '8px', border: `1px solid ${T.border}` } },
                              `Vec ${vi === 0 ? 'A' : 'B'} [0..7]: [${vec.join(', ')}, …]`
                            )
                          )
                        )
                      : h('div', { style: { padding: '24px 12px', textAlign: 'center', color: T.muted, fontSize: '12px', background: T.consoleBg, borderRadius: '11px', border: `1px solid ${T.border}` } }, '点击「计算向量与相似度」测试本机 Embedding 模型向量维度、语义相似度与吞吐。'))
                : activeMode === 'tts'
                  ? (ttsResult
                      ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px', padding: '14px', borderRadius: '11px', background: T.consoleBg, border: `1px solid ${T.border}` } },
                          h('audio', { controls: true, autoPlay: true, src: ttsResult.audioDataUrl, style: { width: '100%' } }),
                          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
                            h('span', { className: 'aow-mono', style: { fontSize: '11.5px', color: T.ink2 } }, `音色 ${ttsResult.voice} · 语速 ${ttsResult.speed}x · ${(ttsResult.bytes / 1024).toFixed(1)} KB`),
                            h('a', { href: ttsResult.audioDataUrl, download: `${target.model?.id || 'tts'}.wav`, style: { ...buttonStyle(T), textDecoration: 'none', padding: '4px 10px', fontSize: '11.5px' } }, '下载音频 WAV')
                          )
                        )
                      : h('div', { style: { padding: '24px 12px', textAlign: 'center', color: T.muted, fontSize: '12px', background: T.consoleBg, borderRadius: '11px', border: `1px solid ${T.border}` } }, '选择音色与语速，点击「合成语音」直接在线试听。'))
                : activeMode === 'image-gen'
                  ? (genImages.length > 0
                      ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
                          genImages.map((img, gi) =>
                            h('div', { key: gi, style: { padding: '10px', borderRadius: '11px', background: T.consoleBg, border: `1px solid ${T.border}`, display: 'flex', flexDirection: 'column', gap: '8px' } },
                              h('img', { src: img.dataUrl, alt: 'generated', style: { width: '100%', maxHeight: '380px', objectFit: 'contain', borderRadius: '9px', background: '#fff' } }),
                              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' } },
                                h('span', { className: 'aow-mono', style: { fontSize: '11px', color: T.muted } }, `${imgSize} · ${imgQuality}`),
                                h('a', { href: img.dataUrl, download: `${target.model?.id || 'image'}.png`, style: { ...buttonStyle(T), textDecoration: 'none', padding: '4px 10px', fontSize: '11.5px' } }, '下载 PNG')
                              )
                            )
                          )
                        )
                      : h('div', { style: { padding: '24px 12px', textAlign: 'center', color: T.muted, fontSize: '12px', background: T.consoleBg, borderRadius: '11px', border: `1px solid ${T.border}` } }, '输入生图提示词并点击「生成图片」查看生成效果与耗时。'))
                : h('div', {
                    ref: outputRef,
                    className: 'aow-scroll',
                    style: {
                      background: T.consoleBg,
                      border: `1px solid ${T.border}`, borderRadius: '11px',
                      padding: '13px 15px', minHeight: '170px', maxHeight: '340px', overflowY: 'auto',
                    },
                  },
                    output
                      ? (renderMode === 'markdown'
                          ? h(MarkdownView, { T, text: output })
                          : h('pre', { className: 'aow-mono', style: { margin: 0, fontSize: '12px', lineHeight: 1.6, color: T.consoleInk, whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, output))
                      : h('div', { style: { color: T.muted, fontSize: '12.5px', padding: '8px 0' } },
                          running
                            ? '正在建立连接并等待首个 Token…'
                            : activeMode === 'ocr'
                              ? '上传或粘贴图片后，点击「开始识图识别」查看高精度 Markdown 渲染结果与实时 tok/s。'
                              : activeMode === 'asr'
                                ? '上传音频文件后点击「开始语音转写」。'
                                : '点击「发送测试」验证该模型的真实版本、工作目录与流式输出速率（支持 Markdown 自动排版渲染）。'
                        )
                  ),

              // Dynamic Real-Time Tokens/sec Telemetry Footer Bar (right below the answer!)
              h('div', {
                style: {
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '10px',
                  padding: '10px 13px',
                  borderRadius: '11px',
                  background: status === 'streaming' ? T.accentSoft : T.well,
                  border: `1px solid ${status === 'streaming' ? T.accentBorder : T.border}`,
                  transition: 'background 180ms ease, border-color 180ms ease',
                },
              },
                h('div', { style: { display: 'flex', alignItems: 'baseline', gap: '10px', flexWrap: 'wrap' } },
                  activeMode !== 'image-gen' && h('div', { style: { display: 'inline-flex', alignItems: 'baseline', gap: '5px' } },
                    h('span', { style: { fontSize: '11px', fontWeight: 600, color: T.muted } },
                      status === 'streaming' ? '实时速率' : '平均速率'
                    ),
                    h('span', {
                      className: 'aow-mono',
                      style: { fontSize: '19px', fontWeight: 800, color: status === 'error' ? T.danger : T.accentInk, letterSpacing: '-0.02em' },
                    }, `${speedMain.toFixed(1)}`),
                    h('span', { className: 'aow-mono', style: { fontSize: '11.5px', fontWeight: 600, color: T.accentInk } }, metrics.unit || 'tok/s')
                  ),
                  h('div', { className: 'aow-mono', style: { display: 'flex', gap: '10px', flexWrap: 'wrap', fontSize: '11px', color: T.ink2 } },
                    status === 'streaming' && isStreamTextMode && h('span', null, `均速 ${metrics.avgTps.toFixed(1)} tok/s`),
                    activeMode === 'image-gen'
                      ? h('span', null, `已生成 ${metrics.outputTokens} 张`)
                      : h('span', null, `${activeMode === 'tts' ? '字数' : '输出'} ${metrics.outputTokens} ${activeMode === 'tts' ? '字' : 'tok'}`),
                    metrics.ttftMs != null && h('span', null, `首字 ${(metrics.ttftMs / 1000).toFixed(2)}s`),
                    h('span', null, `耗时 ${(metrics.elapsedMs / 1000).toFixed(2)}s`)
                  )
                ),
                h(SpeedSparkline, { T, samples: speedSamples })
              )
            )
          )
        )
      );
    });

    function setsEqual(a, b) {
      const sa = new Set((a || []).map(String));
      const sb = new Set((b || []).map(String));
      if (sa.size !== sb.size) return false;
      for (const v of sa) if (!sb.has(v)) return false;
      return true;
    }

    const ModelWhitelistTab = React.memo(function ModelWhitelistTab({
      T, whitelistData, platformExtensions, cliAuth, tokenDays,
      onApplySync, onAuthUpdated, onOpenModelTest, onToast,
    }) {
      const engines = whitelistData?.engines || {};
      const engineKeys = React.useMemo(() => Object.keys(engines), [engines]);
      const [activeEngine, setActiveEngine] = React.useState('deepseek-apikey');
      const [localMap, setLocalMap] = React.useState({});
      const [localEnabled, setLocalEnabled] = React.useState({});
      const [saving, setSaving] = React.useState(false);
      const [togglingMaster, setTogglingMaster] = React.useState(false);
      const [modelQuery, setModelQuery] = React.useState('');
      const [skillQuery, setSkillQuery] = React.useState('');
      const lastServerStampRef = React.useRef(null);

      // Per-engine live auth status & inline API Key configuration state
      const [authByEngine, setAuthByEngine] = React.useState({});
      const [checkingAuth, setCheckingAuth] = React.useState(false);
      const [launchingLogin, setLaunchingLogin] = React.useState(false);
      const [apiKeyFormOpen, setApiKeyFormOpen] = React.useState(false);
      const [apiKeyDraft, setApiKeyDraft] = React.useState('');
      const [apiBaseUrlDraft, setApiBaseUrlDraft] = React.useState('');
      const [apiProviderDraft, setApiProviderDraft] = React.useState('deepseek');
      const [showApiKeyPlain, setShowApiKeyPlain] = React.useState(false);
      const [savingApiKey, setSavingApiKey] = React.useState(false);
      const pendingBrowserAuthRef = React.useRef(null);

      // Seed auth map whenever bulk cliAuth loads/refreshes
      React.useEffect(() => {
        const items = cliAuth?.items || [];
        if (items.length === 0) return;
        setAuthByEngine((prev) => {
          const next = { ...prev };
          for (const it of items) {
            if (it?.cliKey) next[it.cliKey] = it;
          }
          return next;
        });
      }, [cliAuth]);

      const checkActiveEngineAuth = React.useCallback(async (engKey, force = false) => {
        if (!engKey) return;
        setCheckingAuth(true);
        try {
          const res = await fetch(`${HUB_URL}/api/cli-auth?engine=${encodeURIComponent(engKey)}${force ? '&refresh=1' : ''}`);
          if (res.ok) {
            const d = await res.json();
            if (d?.auth) {
              setAuthByEngine((prev) => ({ ...prev, [engKey]: d.auth }));
              onAuthUpdated?.(engKey, d.auth);
            }
          }
        } catch {}
        finally { setCheckingAuth(false); }
      }, [onAuthUpdated]);

      // Automatically check auth status whenever the user switches model engine!
      React.useEffect(() => {
        if (!activeEngine) return;
        setApiKeyFormOpen(false);
        setApiKeyDraft('');
        setShowApiKeyPlain(false);
        checkActiveEngineAuth(activeEngine, false);
      }, [activeEngine, checkActiveEngineAuth]);

      // Auto re-check login status when user returns from browser OAuth window
      React.useEffect(() => {
        const onFocus = () => {
          const pendingKey = pendingBrowserAuthRef.current;
          if (!pendingKey) return;
          pendingBrowserAuthRef.current = null;
          checkActiveEngineAuth(pendingKey, true);
        };
        window.addEventListener('focus', onFocus);
        return () => window.removeEventListener('focus', onFocus);
      }, [checkActiveEngineAuth]);

      // Build canonical server baseline for dirty comparison (auto-heals stale IDs when catalog evolves)
      const serverBaseline = React.useMemo(() => {
        const modelsMap = {};
        const enabledMap = {};
        for (const k of Object.keys(whitelistData?.engines || {})) {
          const allIds = (whitelistData.engines[k]?.models || []).map((m) => String(m.id));
          const allSet = new Set(allIds);
          const saved = whitelistData.enabledByEngine?.[k];
          if (Array.isArray(saved)) {
            const valid = saved.map(String).filter((id) => allSet.has(id));
            modelsMap[k] = valid.length > 0 ? valid : allIds;
          } else {
            modelsMap[k] = allIds;
          }
          enabledMap[k] = whitelistData.enabledEngines?.[k] !== false;
        }
        return { modelsMap, enabledMap };
      }, [whitelistData]);

      React.useEffect(() => {
        if (!whitelistData) return;
        const stamp = `${whitelistData.updatedAt || 'init'}::${Object.keys(whitelistData.engines || {}).map((k) => `${k}:${(whitelistData.engines[k]?.models || []).length}`).join(',')}`;
        if (lastServerStampRef.current === stamp && Object.keys(localMap).length > 0) return;
        lastServerStampRef.current = stamp;
        setLocalMap(serverBaseline.modelsMap);
        setLocalEnabled(serverBaseline.enabledMap);
      }, [whitelistData, serverBaseline]);

      React.useEffect(() => {
        if (engineKeys.length > 0 && !engines[activeEngine]) {
          setActiveEngine(engineKeys[0]);
        }
      }, [engineKeys, activeEngine]);

      const dirtyEngines = React.useMemo(() => {
        const dirty = new Set();
        for (const k of engineKeys) {
          const baseList = serverBaseline.modelsMap[k] || [];
          const curList = localMap[k] || baseList;
          const baseOn = serverBaseline.enabledMap[k] !== false;
          const curOn = localEnabled[k] !== false;
          if (!setsEqual(curList, baseList) || curOn !== baseOn) dirty.add(k);
        }
        return dirty;
      }, [engineKeys, serverBaseline, localMap, localEnabled]);

      const currentModels = engines[activeEngine]?.models || [];
      const visibleModels = React.useMemo(() => {
        const q = modelQuery.trim().toLowerCase();
        if (!q) return currentModels;
        return currentModels.filter((m) => `${m.name} ${m.id || ''} ${m.description || ''}`.toLowerCase().includes(q));
      }, [currentModels, modelQuery]);
      const selectedSet = new Set(localMap[activeEngine] || currentModels.map((m) => String(m.id)));
      const activeEngineEnabled = localEnabled[activeEngine] !== false;
      const extInfo = platformExtensions?.engines?.[activeEngine] || null;
      const extPlugins = extInfo?.plugins || [];
      const extSkills = extInfo?.skills || [];
      const extMcps = extInfo?.mcps || [];
      const filteredExtSkills = React.useMemo(() => {
        const q = skillQuery.trim().toLowerCase();
        if (!q) return extSkills;
        return extSkills.filter((s) => `${s.name} ${s.source || ''} ${s.description || ''}`.toLowerCase().includes(q));
      }, [extSkills, skillQuery]);

      function toggleModel(id) {
        if (!activeEngineEnabled) {
          onToast('请先开启上方「平台总开关」再调整模型白名单');
          return;
        }
        const key = String(id);
        setLocalMap((prev) => {
          const cur = new Set(prev[activeEngine] || currentModels.map((m) => String(m.id)));
          if (cur.has(key)) {
            if (cur.size <= 1) {
              onToast('每个已启用引擎至少保留 1 个可用模型（若不想使用请关闭上方平台总开关）');
              return prev;
            }
            cur.delete(key);
          } else {
            cur.add(key);
          }
          return { ...prev, [activeEngine]: [...cur] };
        });
      }

      function applyRecommended() {
        const preset = whitelistData?.recommendedPresets?.[activeEngine];
        const allIds = currentModels.map((m) => String(m.id));
        if (!Array.isArray(preset)) {
          setLocalMap((prev) => ({ ...prev, [activeEngine]: allIds }));
          return;
        }
        const matched = allIds.filter((id) => preset.includes(id));
        setLocalMap((prev) => ({ ...prev, [activeEngine]: matched.length > 0 ? matched : allIds.slice(0, 3) }));
      }

      function selectAll() {
        setLocalMap((prev) => ({ ...prev, [activeEngine]: currentModels.map((m) => String(m.id)) }));
      }

      // Master Switch: toggles entire engine ON/OFF and immediately syncs ALL pages & statistics
      // without discarding any unsaved per-model edits on other tabs!
      async function toggleEngineMaster() {
        const nextVal = !activeEngineEnabled;
        const label = engines[activeEngine]?.label || activeEngine;
        setLocalEnabled((prev) => ({ ...prev, [activeEngine]: nextVal }));
        setTogglingMaster(true);
        try {
          const res = await fetch(`${HUB_URL}/api/model-whitelist`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ engine: activeEngine, enabled: nextVal, tokenDays }),
          });
          const d = await res.json();
          if (d.ok) {
            lastServerStampRef.current = `${d.updatedAt || 'toggle'}::${engineKeys.join(',')}`;
            onApplySync(d, { preserveDraft: true });
            onToast(
              nextVal
                ? `已启用 ${label}，已恢复配额、Token 大屏、扩展配置与调度台显示`
                : `已关闭 ${label}，已从配额总览、Token 大屏、调度台及底部扩展中隐藏`
            );
          } else {
            setLocalEnabled((prev) => ({ ...prev, [activeEngine]: !nextVal }));
            onToast('切换失败: ' + (d.error || 'unknown'));
          }
        } catch (e) {
          setLocalEnabled((prev) => ({ ...prev, [activeEngine]: !nextVal }));
          onToast('切换失败: ' + e.message);
        } finally {
          setTogglingMaster(false);
        }
      }

      // Batch Save: ALWAYS saves ALL edited engine tabs (both model whitelists & master switches) at once!
      async function saveAllWhitelists() {
        setSaving(true);
        const modifiedCount = dirtyEngines.size;
        const payloadEngines = {};
        const payloadEnabled = {};
        for (const k of engineKeys) {
          const fallbackIds = (engines[k]?.models || []).map((m) => String(m.id));
          payloadEngines[k] = Array.isArray(localMap[k]) ? localMap[k] : fallbackIds;
          payloadEnabled[k] = localEnabled[k] !== false;
        }
        try {
          const res = await fetch(`${HUB_URL}/api/model-whitelist`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              engines: payloadEngines,
              enabledEngines: payloadEnabled,
              tokenDays,
            }),
          });
          const d = await res.json();
          if (d.ok) {
            lastServerStampRef.current = `${d.updatedAt || 'saved'}::${engineKeys.join(',')}`;
            onApplySync(d, { preserveDraft: false });
            onToast(
              modifiedCount > 0
                ? `已保存全部 ${modifiedCount} 个已修改平台的配置，全站页面与 DSH 下拉框已热更新`
                : `已热同步全部 ${engineKeys.length} 个平台模型配置`
            );
          } else {
            onToast('保存失败: ' + (d.error || 'unknown'));
          }
        } catch (e) {
          onToast('保存失败: ' + e.message);
        } finally {
          setSaving(false);
        }
      }

      const cardBox = glassCardStyle(T);
      const engineTitle = engines[activeEngine]?.label || (activeEngine.charAt(0).toUpperCase() + activeEngine.slice(1));
      const enabledEngineCount = engineKeys.filter((k) => localEnabled[k] !== false).length;
      const activeAuth = authByEngine[activeEngine] || null;

      async function triggerEngineBrowserLogin() {
        setLaunchingLogin(true);
        pendingBrowserAuthRef.current = activeEngine;
        try {
          const res = await fetch(`${HUB_URL}/api/cli-auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ cliKey: activeEngine }),
          });
          const d = await res.json();
          if (d.ok) {
            onToast(d.message || '已拉起官方浏览器登录，授权完成后切回即自动刷新状态');
          } else {
            onToast('拉起登录失败: ' + (d.error || 'unknown'));
          }
        } catch (e) {
          onToast('拉起登录失败: ' + e.message);
        } finally {
          setLaunchingLogin(false);
        }
      }

      async function submitEngineApiKey(clear = false) {
        if (!clear && !apiKeyDraft.trim() && activeEngine !== 'omlx') {
          onToast('请先输入有效的 API Key');
          return;
        }
        setSavingApiKey(true);
        try {
          const res = await fetch(`${HUB_URL}/api/engine-auth/api-key`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              engine: activeEngine,
              apiKey: clear ? '' : apiKeyDraft.trim(),
              baseUrl: activeAuth?.supportsBaseUrl ? apiBaseUrlDraft.trim() : undefined,
              providerId: activeAuth?.supportsProviderSelect ? apiProviderDraft : undefined,
              clear,
            }),
          });
          const d = await res.json();
          if (d.ok) {
            if (d.auth) {
              setAuthByEngine((prev) => ({ ...prev, [activeEngine]: d.auth }));
              onAuthUpdated?.(activeEngine, d.auth);
            }
            setApiKeyDraft('');
            setShowApiKeyPlain(false);
            setApiKeyFormOpen(false);
            onToast(d.message || 'API Key 配置已保存');
          } else {
            onToast('保存失败: ' + (d.error || 'unknown'));
          }
        } catch (e) {
          onToast('保存失败: ' + e.message);
        } finally {
          setSavingApiKey(false);
        }
      }

      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '16px' } },
        h('div', { style: cardBox },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' } },
            h('div', null,
              h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                h('span', { style: { fontSize: '15px', fontWeight: 700, color: T.ink } }, '模型管理 · 平台开关、账号鉴权与在线测试'),
                h(Badge, { T, tone: 'ok' }, `已启用 ${enabledEngineCount}/${engineKeys.length} 平台`),
                dirtyEngines.size > 0 && h(Badge, { T, tone: 'warn' }, `${dirtyEngines.size} 个页签待保存`)
              ),
              h('div', { style: { fontSize: '12px', color: T.ink2, marginTop: '2px' } },
                '切换引擎自动检测账号/API Key 登录状态；支持一键浏览器登录、API Key 热更新、模型白名单同步与单模型流式测速。'
              )
            ),
            h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
              h('button', { type: 'button', style: buttonStyle(T, 'default', !activeEngineEnabled), disabled: !activeEngineEnabled, onClick: applyRecommended },
                h(Icon, { name: 'spark', size: 13 }),
                '仅保留旗舰推荐'
              ),
              h('button', { type: 'button', style: buttonStyle(T, 'default', !activeEngineEnabled), disabled: !activeEngineEnabled, onClick: selectAll }, '全选'),
              h('button', { type: 'button', style: buttonStyle(T, 'primary', saving), disabled: saving, onClick: saveAllWhitelists },
                h(Icon, { name: 'check', size: 13 }),
                saving
                  ? '保存中…'
                  : dirtyEngines.size > 0
                    ? `保存全部并热同步 (${dirtyEngines.size})`
                    : '保存并热同步'
              )
            )
          ),

          // Engine Segmented Selector (shows ON/OFF status + unsaved dirty dot across ALL tabs)
          h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', padding: '5px', borderRadius: '11px', background: T.well, border: `1px solid ${T.border}`, marginBottom: '14px' } },
            engineKeys.map((k) => {
              const active = activeEngine === k;
              const isOn = localEnabled[k] !== false;
              const isDirty = dirtyEngines.has(k);
              const tot = (engines[k]?.models || []).length;
              const selCount = (localMap[k] || []).length || tot;
              return h('button', {
                key: k,
                type: 'button',
                onClick: () => { setActiveEngine(k); setModelQuery(''); setSkillQuery(''); },
                style: {
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '6px 12px',
                  borderRadius: '8px',
                  border: active ? `1px solid ${isOn ? T.accentBorder : T.borderStrong}` : '1px solid transparent',
                  background: active ? (isOn ? T.accentSoft : T.card) : 'transparent',
                  color: active ? T.ink : isOn ? T.ink2 : T.muted,
                  opacity: isOn ? 1 : 0.65,
                  fontSize: '12px',
                  fontWeight: active ? 700 : 500,
                  cursor: 'pointer',
                  boxShadow: active ? T.specular : 'none',
                },
              },
                h('span', {
                  style: {
                    width: '6px', height: '6px', borderRadius: '999px',
                    background: isOn ? T.ok : T.muted,
                    flex: '0 0 auto',
                  },
                }),
                h('span', null, engines[k]?.shortLabel || (k.charAt(0).toUpperCase() + k.slice(1))),
                h('span', { className: 'aow-mono', style: { fontSize: '10.5px', color: !isOn ? T.muted : active ? T.accentInk : T.muted } },
                  isOn ? `${selCount}/${tot}` : '已关闭'
                ),
                isDirty && h('span', {
                  title: '该页签有未保存改动',
                  style: { width: '6px', height: '6px', borderRadius: '999px', background: T.warn, flex: '0 0 auto' },
                })
              );
            })
          ),

          // Prominent Per-Engine Master Toggle Bar
          h('div', {
            style: {
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px',
              padding: '12px 15px',
              marginBottom: '14px',
              borderRadius: '12px',
              background: activeEngineEnabled ? T.okSoft : T.well,
              border: `1px solid ${activeEngineEnabled ? `${T.ok}44` : T.borderStrong}`,
            },
          },
            h('div', { style: { minWidth: 0 } },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                h('span', { style: { fontSize: '13.5px', fontWeight: 700, color: T.ink } }, `${engineTitle} · 平台总开关`),
                h(Badge, { T, tone: activeEngineEnabled ? 'ok' : 'neutral' }, activeEngineEnabled ? '已启用' : '已关闭')
              ),
              h('div', { style: { fontSize: '11.5px', color: T.ink2, marginTop: '3px' } },
                activeEngineEnabled
                  ? '开启状态：该平台将展示在配额总览、Token 大屏统计、项目目录配置、下方扩展配置及 DSH 模型下拉框中。'
                  : '关闭状态：已全局隐藏该平台的配额卡片、Token 统计图表、项目目录配置、下方扩展配置及 DSH 模型列表（随时可重新开启）。'
              )
            ),
            h('button', {
              type: 'button',
              disabled: togglingMaster,
              onClick: toggleEngineMaster,
              style: {
                display: 'inline-flex',
                alignItems: 'center',
                gap: '9px',
                border: `1px solid ${activeEngineEnabled ? `${T.ok}66` : T.borderStrong}`,
                background: T.card,
                color: T.ink,
                padding: '6px 12px',
                borderRadius: '999px',
                cursor: togglingMaster ? 'wait' : 'pointer',
                fontSize: '12px',
                fontWeight: 600,
                boxShadow: T.specular,
              },
            },
              h('span', { style: { color: activeEngineEnabled ? T.ok : T.muted } }, activeEngineEnabled ? '已开启' : '已关闭'),
              h('div', {
                style: {
                  width: '40px',
                  height: '22px',
                  borderRadius: '999px',
                  background: activeEngineEnabled ? T.ok : T.ringTrack,
                  padding: '2px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: activeEngineEnabled ? 'flex-end' : 'flex-start',
                  transition: 'background 150ms ease',
                },
              },
                h('div', {
                  style: {
                    width: '18px',
                    height: '18px',
                    borderRadius: '999px',
                    background: '#ffffff',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.28)',
                  },
                })
              )
            )
          ),

          // Integrated Per-Engine Auth Status + One-Click Browser Login + Inline API Key Config Card
          h('div', {
            style: {
              padding: '12px 15px',
              marginBottom: '14px',
              borderRadius: '12px',
              background: T.well,
              border: `1px solid ${activeAuth?.loggedIn ? `${T.sky}38` : `${T.warn}55`}`,
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
            },
          },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' } },
              h('div', { style: { minWidth: 0, flex: '1 1 260px' } },
                h('div', { style: { display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' } },
                  h('span', { style: { fontSize: '13px', fontWeight: 700, color: T.ink } }, '账号登录与鉴权状态'),
                  activeAuth && h(Badge, { T, tone: 'sky' }, formatAuthTypeLabel(activeAuth.authType)),
                  checkingAuth && !activeAuth
                    ? h(Badge, { T, tone: 'neutral' }, '检测中…')
                    : activeAuth?.loggedIn
                      ? h(Badge, { T, tone: 'ok' },
                          activeEngine === 'omlx' ? '本机在线' : activeAuth.authType === 'api-key' ? '已配置 API Key' : '已官方登录'
                        )
                      : h(Badge, { T, tone: 'warn' },
                          activeEngine === 'omlx' ? '本机离线' : activeAuth?.authType === 'api-key' ? '未配置 API Key' : '未登录'
                        )
                ),
                h('div', { className: 'aow-mono', style: { fontSize: '11.5px', color: T.ink2, marginTop: '4px', wordBreak: 'break-all' } },
                  activeAuth?.accountLabel || (checkingAuth ? '正在检查本机官方 CLI / 凭证登录态…' : '暂未获取登录状态')
                ),
                activeAuth?.guidance && h('div', { style: { fontSize: '11px', color: T.muted, marginTop: '2px' } }, activeAuth.guidance)
              ),
              h('div', { style: { display: 'flex', gap: '7px', flexWrap: 'wrap', alignItems: 'center' } },
                h('button', {
                  type: 'button',
                  disabled: checkingAuth,
                  style: { ...buttonStyle(T, 'default', checkingAuth), padding: '5px 10px', fontSize: '11.5px' },
                  onClick: () => checkActiveEngineAuth(activeEngine, true),
                  title: '实时重新探测该引擎登录状态',
                },
                  h('span', { className: checkingAuth ? 'aow-spin' : '' }, h(Icon, { name: 'refresh', size: 12 })),
                  '刷新状态'
                ),
                activeAuth?.supportsBrowserLogin && h('button', {
                  type: 'button',
                  disabled: launchingLogin,
                  style: { ...buttonStyle(T, activeAuth.loggedIn ? 'default' : 'primary', launchingLogin), padding: '5px 12px', fontSize: '11.5px' },
                  onClick: triggerEngineBrowserLogin,
                },
                  h(Icon, { name: 'globe', size: 12 }),
                  launchingLogin ? '拉起中…' : activeAuth.loggedIn ? '重新浏览器登录' : '一键浏览器登录'
                ),
                activeAuth?.supportsApiKey && h('button', {
                  type: 'button',
                  style: { ...buttonStyle(T, !activeAuth.loggedIn && !activeAuth.supportsBrowserLogin ? 'primary' : 'default'), padding: '5px 12px', fontSize: '11.5px' },
                  onClick: () => {
                    setApiKeyFormOpen((v) => !v);
                    setApiBaseUrlDraft(activeAuth?.baseUrl || '');
                  },
                },
                  h(Icon, { name: 'key', size: 12 }),
                  apiKeyFormOpen ? '收起配置' : activeAuth.maskedApiKey ? '重新配置 API Key' : '配置 API Key'
                )
              )
            ),

            // Inline API Key Reconfiguration Form (zero raw secret exposure)
            activeAuth?.supportsApiKey && apiKeyFormOpen && h('div', {
              style: {
                padding: '11px 13px',
                borderRadius: '10px',
                background: T.card,
                border: `1px solid ${T.accentBorder}`,
                display: 'flex',
                flexDirection: 'column',
                gap: '9px',
              },
            },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' } },
                h('div', { style: { fontSize: '12px', fontWeight: 700, color: T.ink } },
                  `${activeAuth.apiKeyLabel || 'API Key'} · 写入目标 ` ,
                  h('span', { className: 'aow-mono', style: { fontSize: '11px', color: T.muted, fontWeight: 500 } }, activeAuth.apiKeyTargetPath || '')
                ),
                activeAuth.apiKeyHelpUrl && h('button', {
                  type: 'button',
                  style: { border: 'none', background: 'transparent', color: T.accentInk, fontSize: '11.5px', fontWeight: 600, cursor: 'pointer', padding: 0 },
                  onClick: () => window.open(activeAuth.apiKeyHelpUrl, '_blank', 'noopener,noreferrer'),
                }, '前往官方控制台获取 Key ↗')
              ),
              h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' } },
                activeAuth.supportsProviderSelect && Array.isArray(activeAuth.apiKeyProviders) && h('select', {
                  style: { ...inputStyle(T), padding: '6px 9px', fontSize: '12px', width: '132px', flex: '0 0 auto' },
                  value: apiProviderDraft,
                  onChange: (e) => setApiProviderDraft(e.target.value),
                },
                  activeAuth.apiKeyProviders.map((p) => h('option', { key: p.id, value: p.id }, p.label))
                ),
                h('input', {
                  type: showApiKeyPlain ? 'text' : 'password',
                  className: 'aow-mono',
                  autoComplete: 'off',
                  placeholder: activeAuth.apiKeyPlaceholder || '输入新的 API Key…',
                  value: apiKeyDraft,
                  onChange: (e) => setApiKeyDraft(e.target.value),
                  style: { ...inputStyle(T), flex: '1 1 240px', padding: '6px 10px', fontSize: '12px' },
                }),
                h('button', {
                  type: 'button',
                  style: { ...buttonStyle(T), padding: '6px 9px', fontSize: '11.5px' },
                  onClick: () => setShowApiKeyPlain((v) => !v),
                }, showApiKeyPlain ? '隐藏' : '显示')
              ),
              activeAuth.supportsBaseUrl && h('input', {
                type: 'text',
                className: 'aow-mono',
                placeholder: activeAuth.baseUrlPlaceholder || '可选 Base URL',
                value: apiBaseUrlDraft,
                onChange: (e) => setApiBaseUrlDraft(e.target.value),
                style: { ...inputStyle(T), width: '100%', padding: '6px 10px', fontSize: '12px' },
              }),
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                h('span', { style: { fontSize: '11px', color: T.muted } },
                  '仅写入对应工具本机官方配置文件（权限 0600），界面与日志永不明文回显。'
                ),
                h('div', { style: { display: 'flex', gap: '7px' } },
                  activeAuth.maskedApiKey && h('button', {
                    type: 'button',
                    disabled: savingApiKey,
                    style: { ...buttonStyle(T, 'default', savingApiKey), padding: '5px 10px', fontSize: '11.5px', color: T.danger },
                    onClick: () => submitEngineApiKey(true),
                  }, '清除 Key'),
                  h('button', {
                    type: 'button',
                    disabled: savingApiKey,
                    style: { ...buttonStyle(T, 'primary', savingApiKey), padding: '5px 13px', fontSize: '11.5px' },
                    onClick: () => submitEngineApiKey(false),
                  }, savingApiKey ? '保存中…' : '保存 API Key')
                )
              )
            )
          ),

          // Fast Model Filter Bar when an engine exposes > 8 models (e.g. Devin 56 / Kiro 23 / Antigravity 11)
          activeEngineEnabled && currentModels.length > 8 && h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' } },
            h('input', {
              type: 'text',
              placeholder: `筛选 ${engineTitle} 模型名称、ID 或标签（共 ${currentModels.length} 项）…`,
              value: modelQuery,
              onChange: (e) => setModelQuery(e.target.value),
              style: { ...inputStyle(T), flex: '1 1 240px', padding: '6px 11px', fontSize: '12px' },
            }),
            modelQuery && h('button', { type: 'button', style: { ...buttonStyle(T), padding: '5px 9px', fontSize: '11.5px' }, onClick: () => setModelQuery('') }, '清除'),
            h('span', { className: 'aow-mono', style: { fontSize: '11px', color: T.muted, whiteSpace: 'nowrap' } }, `显示 ${visibleModels.length}/${currentModels.length}`)
          ),

          // Checkable Model Cards Grid (collapsed cleanly when Master Switch is OFF)
          !activeEngineEnabled
            ? h('div', {
                style: {
                  padding: '22px 16px',
                  borderRadius: '12px',
                  border: `1px dashed ${T.borderStrong}`,
                  background: T.well,
                  textAlign: 'center',
                  color: T.muted,
                  fontSize: '12.5px',
                },
              }, `${engineTitle} 当前已关闭，其他页面、统计信息及下方扩展面板均不再显示该平台内容；已保存的模型偏好仍为您保留，重新开启总开关即可恢复。`)
            : h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(295px, 1fr))', gap: '10px' } },
                visibleModels.map((m) => {
                  const enabled = selectedSet.has(String(m.id));
                  const mInfo = inferModelModalityClient(m, activeEngine);
                  return h('div', {
                    key: m.id || 'default',
                    onClick: () => toggleModel(m.id),
                    style: {
                      display: 'flex',
                      alignItems: 'flex-start',
                      justifyContent: 'space-between',
                      gap: '10px',
                      padding: '12px 14px',
                      borderRadius: '11px',
                      background: enabled ? T.well : 'transparent',
                      border: `1px solid ${enabled ? T.accentBorder : T.border}`,
                      opacity: enabled ? 1 : 0.56,
                      cursor: 'pointer',
                      contain: 'layout style',
                    },
                  },
                    h('div', { style: { minWidth: 0, flex: '1 1 auto' } },
                      h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' } },
                        h('span', { style: { fontSize: '13px', fontWeight: 700, color: T.ink } }, m.name),
                        h(Badge, { T, tone: modalityBadgeTone(mInfo.testKind) }, mInfo.modalityLabel)
                      ),
                      m.id && h('div', { className: 'aow-mono', style: { fontSize: '11px', color: T.muted, marginTop: '2px' } }, m.id),
                      m.description && h('div', { style: { fontSize: '11.5px', color: T.ink2, marginTop: '4px', lineHeight: 1.4 } }, m.description),
                      Array.isArray(m.efforts) && m.efforts.length > 0 && h('div', { style: { display: 'flex', gap: '4px', flexWrap: 'wrap', marginTop: '6px' } },
                        m.efforts.map((ef) =>
                          h('span', {
                            key: ef,
                            className: 'aow-mono',
                            style: {
                              fontSize: '10px', padding: '1px 6px', borderRadius: '5px',
                              background: T.card, border: `1px solid ${T.border}`, color: T.muted,
                            },
                          }, ef)
                        )
                      )
                    ),
                    // Right Action Column: Toggle Pill + Live Test Button (only for enabled models!)
                    h('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '8px', flex: '0 0 auto' } },
                      h('div', {
                        style: {
                          width: '36px',
                          height: '20px',
                          borderRadius: '999px',
                          background: enabled ? T.accent : T.ringTrack,
                          padding: '2px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: enabled ? 'flex-end' : 'flex-start',
                          transition: 'background 140ms ease',
                        },
                      },
                        h('div', {
                          style: {
                            width: '16px',
                            height: '16px',
                            borderRadius: '999px',
                            background: '#ffffff',
                            boxShadow: '0 1px 3px rgba(0,0,0,0.25)',
                          },
                        })
                      ),
                      enabled && h('button', {
                        type: 'button',
                        title: `打开 ${m.name}（${mInfo.modalityLabel}）侧滑测试页面`,
                        onClick: (e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onOpenModelTest?.({
                            engineKey: activeEngine,
                            engineLabel: engines[activeEngine]?.shortLabel || engineTitle,
                            model: { ...m, testKind: mInfo.testKind, modalityLabel: mInfo.modalityLabel },
                          });
                        },
                        style: {
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '3px 9px',
                          borderRadius: '8px',
                          border: `1px solid ${T.accentBorder}`,
                          background: T.card,
                          color: T.accentInk,
                          fontSize: '11px',
                          fontWeight: 700,
                          cursor: 'pointer',
                          boxShadow: T.specular,
                          whiteSpace: 'nowrap',
                        },
                      },
                        h(Icon, { name: 'play', size: 10 }),
                        modalityTestButtonLabel(mInfo.testKind)
                      )
                    )
                  );
                })
              )
        ),

        // Read-Only Platform Extensions Inspector — HIDDEN completely when the platform master switch is OFF!
        activeEngineEnabled && h('div', { style: { ...cardBox, borderTop: `2px solid ${T.violet}` } },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' } },
            h('div', null,
              h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                h('span', { style: { fontSize: '15px', fontWeight: 700, color: T.ink } }, `${engineTitle} · 平台扩展配置`),
                h(Badge, { T, tone: 'violet' }, '只读镜像'),
                h(Badge, { T, tone: 'neutral' }, `Plugins ${extPlugins.length}`),
                h(Badge, { T, tone: 'sky' }, `Skills ${extSkills.length}`),
                h(Badge, { T, tone: 'ok' }, `MCP ${extMcps.length}`)
              ),
              h('div', { style: { fontSize: '12px', color: T.ink2, marginTop: '3px' } },
                '实时读取对应平台本机配置文件中的插件、Skill 与 MCP Server 列表（仅作只读展示，零密钥透传）。'
              )
            ),
            Array.isArray(extInfo?.configPaths) && extInfo.configPaths.length > 0 && h('div', { style: { display: 'flex', gap: '5px', flexWrap: 'wrap' } },
              extInfo.configPaths.map((cp) =>
                h('span', {
                  key: cp,
                  className: 'aow-mono',
                  style: {
                    fontSize: '10.5px', padding: '2px 8px', borderRadius: '7px',
                    background: T.well, border: `1px solid ${T.border}`, color: T.muted,
                  },
                }, cp)
              )
            )
          ),

          h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '12px' } },
            // 1. Plugins Column
            h('div', { style: { padding: '13px 14px', borderRadius: '12px', background: T.well, border: `1px solid ${T.border}`, display: 'flex', flexDirection: 'column', gap: '8px' } },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
                h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 700, color: T.violet } },
                  h(Icon, { name: 'puzzle', size: 14 }),
                  '已安装插件 (Plugins)'
                ),
                h('span', { className: 'aow-mono', style: { fontSize: '11px', color: T.muted } }, `${extPlugins.length} 项`)
              ),
              extPlugins.length === 0
                ? h('div', { style: { fontSize: '12px', color: T.muted, padding: '10px 0' } }, '该平台暂未检测到用户级插件')
                : h('div', { className: 'aow-scroll', style: { display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '230px', overflowY: 'auto' } },
                    extPlugins.map((pl) =>
                      h('div', {
                        key: `${pl.name}-${pl.source}`,
                        style: {
                          display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px',
                          padding: '7px 10px', borderRadius: '9px', background: T.card, border: `1px solid ${T.border}`,
                        },
                      },
                        h('div', { style: { minWidth: 0 } },
                          h('div', { className: 'aow-mono', style: { fontSize: '12px', fontWeight: 600, color: T.ink, wordBreak: 'break-all' } }, pl.name),
                          pl.version && h('div', { className: 'aow-mono', style: { fontSize: '10.5px', color: T.muted } }, `v${pl.version.replace(/^v/, '')}`)
                        ),
                        h(Badge, { T, tone: pl.enabled === false ? 'neutral' : 'ok' }, pl.enabled === false ? '已停用' : '已启用')
                      )
                    )
                  )
            ),

            // 2. Skills Column
            h('div', { style: { padding: '13px 14px', borderRadius: '12px', background: T.well, border: `1px solid ${T.border}`, display: 'flex', flexDirection: 'column', gap: '8px' } },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' } },
                h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 700, color: T.sky } },
                  h(Icon, { name: 'book', size: 14 }),
                  '可用 Skills'
                ),
                h('span', { className: 'aow-mono', style: { fontSize: '11px', color: T.muted } }, `${filteredExtSkills.length}/${extSkills.length}`)
              ),
              extSkills.length > 6 && h('input', {
                type: 'text',
                placeholder: '筛选 Skill 名称或来源…',
                value: skillQuery,
                onChange: (e) => setSkillQuery(e.target.value),
                style: { ...inputStyle(T), padding: '5px 9px', fontSize: '11.5px', width: '100%' },
              }),
              filteredExtSkills.length === 0
                ? h('div', { style: { fontSize: '12px', color: T.muted, padding: '10px 0' } }, extSkills.length === 0 ? '该平台暂未检测到 Skills 目录' : '无匹配的 Skill')
                : h('div', { className: 'aow-scroll', style: { display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '230px', overflowY: 'auto' } },
                    filteredExtSkills.map((sk) =>
                      h('div', {
                        key: `${sk.name}-${sk.source}`,
                        style: {
                          padding: '7px 10px', borderRadius: '9px', background: T.card, border: `1px solid ${T.border}`,
                        },
                      },
                        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' } },
                          h('span', { className: 'aow-mono', style: { fontSize: '12px', fontWeight: 600, color: T.ink, wordBreak: 'break-all' } }, sk.name),
                          h('span', { className: 'aow-mono', style: { fontSize: '10px', color: T.sky, whiteSpace: 'nowrap' } }, sk.source)
                        ),
                        sk.description && h('div', { style: { fontSize: '11px', color: T.ink2, marginTop: '3px', lineHeight: 1.35 } }, sk.description)
                      )
                    )
                  )
            ),

            // 3. MCP Servers Column
            h('div', { style: { padding: '13px 14px', borderRadius: '12px', background: T.well, border: `1px solid ${T.border}`, display: 'flex', flexDirection: 'column', gap: '8px' } },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
                h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 700, color: T.ok } },
                  h(Icon, { name: 'plug', size: 14 }),
                  '已接入 MCP Servers'
                ),
                h('span', { className: 'aow-mono', style: { fontSize: '11px', color: T.muted } }, `${extMcps.length} 项`)
              ),
              extMcps.length === 0
                ? h('div', { style: { fontSize: '12px', color: T.muted, padding: '10px 0' } }, '该平台暂未配置 MCP Server')
                : h('div', { className: 'aow-scroll', style: { display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '230px', overflowY: 'auto' } },
                    extMcps.map((mc) =>
                      h('div', {
                        key: `${mc.name}-${mc.source}`,
                        style: {
                          padding: '8px 10px', borderRadius: '9px', background: T.card, border: `1px solid ${T.border}`,
                          display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px',
                        },
                      },
                        h('div', { style: { minWidth: 0 } },
                          h('div', { className: 'aow-mono', style: { fontSize: '12px', fontWeight: 700, color: T.ink } }, mc.name),
                          h('div', { className: 'aow-mono', style: { fontSize: '10.5px', color: T.muted, marginTop: '2px' } },
                            `${mc.transport || 'stdio'}${mc.target ? ` · ${mc.target}` : ''}`
                          )
                        ),
                        h(Badge, { T, tone: mc.enabled === false ? 'neutral' : 'ok' }, mc.enabled === false ? '已禁用' : '已连接')
                      )
                    )
                  )
            )
          )
        )
      );
    });

    // ========================================================================
    // 4.5 Modular Personal Harness SSOT Editor (`~/.harness/modules/` -> AGENTS.md)
    // ========================================================================
    const HarnessModulesTab = React.memo(function HarnessModulesTab({ T, harnessData, onReloadHarness, onToast }) {
      const modules = harnessData?.modules || [];
      const references = harnessData?.references || [];
      const rules = harnessData?.syncReport?.rules || [];
      const skills = harnessData?.syncReport?.allSkillsDiscovered || [];
      const budget = harnessData?.budget || {};

      const [activeId, setActiveId] = React.useState('01-persona-and-communication');
      const [modDrafts, setModDrafts] = React.useState({});
      const [modEnabled, setModEnabled] = React.useState({});
      const [refDrafts, setRefDrafts] = React.useState({});
      const [saving, setSaving] = React.useState(false);

      React.useEffect(() => {
        if (!harnessData) return;
        const md = {}, me = {}, rd = {};
        for (const m of harnessData.modules || []) {
          md[m.id] = m.content || '';
          me[m.id] = m.enabled !== false;
        }
        for (const r of harnessData.references || []) {
          rd[r.id] = r.content || '';
        }
        setModDrafts(md);
        setModEnabled(me);
        setRefDrafts(rd);
        if (activeId !== '__compiled__' && !md[activeId] && !rd[activeId] && (harnessData.modules || [])[0]) {
          setActiveId(harnessData.modules[0].id);
        }
      }, [harnessData]);

      const dirtyIds = React.useMemo(() => {
        const dirty = new Set();
        for (const m of modules) {
          if ((modDrafts[m.id] ?? m.content) !== (m.content || '') || (modEnabled[m.id] ?? (m.enabled !== false)) !== (m.enabled !== false)) {
            dirty.add(m.id);
          }
        }
        for (const r of references) {
          if ((refDrafts[r.id] ?? r.content) !== (r.content || '')) dirty.add(r.id);
        }
        return dirty;
      }, [modules, references, modDrafts, modEnabled, refDrafts]);

      const liveCompiledPreview = React.useMemo(() => {
        const blocks = modules
          .filter((m) => (modEnabled[m.id] ?? (m.enabled !== false)))
          .map((m) => String(modDrafts[m.id] ?? m.content ?? '').trim())
          .filter(Boolean);
        return `# Personal Global AGENTS.md · 个人跨端协作总纲\n\n> 单一真源由 \`~/.harness/modules/*.md\` 模块化编译生成，经 \`sync-harness.mjs\` 自动同步至全部 AI 客户端。\n\n${blocks.join('\n\n')}\n`;
      }, [modules, modDrafts, modEnabled]);

      const liveLines = liveCompiledPreview.trim().split('\n').length;
      const budgetTone = liveLines <= 120 ? 'ok' : liveLines <= 180 ? 'warn' : 'danger';
      const budgetLabel = liveLines <= 120 ? '精简健康 (推荐 ≤120行)' : liveLines <= 180 ? '适中' : '偏重，建议抽离至按需模板';

      async function saveAllModules(syncOnly = false) {
        setSaving(true);
        try {
          if (syncOnly) {
            const res = await fetch(`${HUB_URL}/api/harness/sync`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
            const d = await res.json();
            if (d.ok) { onToast('全端 7 客户端规则同步校验完成'); onReloadHarness(); }
            return;
          }
          const modPayload = modules.map((m) => ({
            id: m.id,
            enabled: modEnabled[m.id] !== false,
            content: modDrafts[m.id] ?? m.content ?? '',
          }));
          const refPayload = references.map((r) => ({
            id: r.id,
            content: refDrafts[r.id] ?? r.content ?? '',
          }));
          const res = await fetch(`${HUB_URL}/api/harness/modules`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ modules: modPayload, references: refPayload }),
          });
          const d = await res.json();
          if (d.ok) {
            onToast(`已保存全部模块并编译 AGENTS.md（${d.budget?.totalLines || liveLines} 行），已同步至全部 7 端`);
            onReloadHarness();
          } else {
            onToast('保存失败: ' + (d.error || 'unknown'));
          }
        } catch (e) {
          onToast('保存失败: ' + e.message);
        } finally {
          setSaving(false);
        }
      }

      const cardBox = glassCardStyle(T);
      const activeMod = modules.find((m) => m.id === activeId) || null;
      const activeRef = references.find((r) => r.id === activeId) || null;
      const isCompiledView = activeId === '__compiled__';

      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '16px' } },
        h('div', { style: { ...cardBox, borderTop: `2px solid ${T.rose}`, display: 'flex', flexDirection: 'column', gap: '13px' } },
          // Header + Context Budget
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px' } },
            h('div', null,
              h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                h('span', { style: { fontSize: '15px', fontWeight: 700, color: T.ink } }, '模块化全局规则单一真源 · ~/.harness/AGENTS.md'),
                h(Badge, { T, tone: budgetTone }, `${liveLines} 行 · ~${budget.estTokens || Math.ceil(liveCompiledPreview.length / 2.6)} tok · ${budgetLabel}`),
                dirtyIds.size > 0 && h(Badge, { T, tone: 'warn' }, `${dirtyIds.size} 个模块待保存`)
              ),
              h('div', { style: { fontSize: '12px', color: T.ink2, marginTop: '3px' } },
                '参考 GitHub agentsmd/agents.md 与渐进式披露最佳实践：5 个跨项目核心模块编译为精简总纲，重型模板按需加载，支持跨模块一次性保存并同步至全部 7 端。'
              )
            ),
            h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
              h('button', { type: 'button', style: buttonStyle(T, 'default', saving), disabled: saving, onClick: () => saveAllModules(true) }, '校验同步'),
              h('button', { type: 'button', style: buttonStyle(T, 'primary', saving), disabled: saving, onClick: () => saveAllModules(false) },
                h(Icon, { name: 'check', size: 13 }),
                saving ? '编译同步中…' : dirtyIds.size > 0 ? `保存全部并全端同步 (${dirtyIds.size})` : '保存并全端同步'
              )
            )
          ),

          // Synced client pills
          h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } },
            rules.map((r) => {
              const ok = ['ok', 'created', 'updated', 'replaced_with_symlink'].includes(r.action);
              return h(Badge, { key: r.target, T, tone: ok ? 'ok' : 'warn' }, String(r.target).replace(/^\/Users\/[^/]+/, '~'));
            })
          ),

          // Module Selector (5 Core Modules + 2 On-Demand Reference Templates + Compiled Preview)
          h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px', padding: '8px', borderRadius: '12px', background: T.well, border: `1px solid ${T.border}` } },
            h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' } },
              h('span', { style: { fontSize: '11px', fontWeight: 700, color: T.muted, padding: '0 4px' } }, '常驻模块:'),
              modules.map((m) => {
                const active = activeId === m.id;
                const on = modEnabled[m.id] !== false;
                const dirty = dirtyIds.has(m.id);
                return h('button', {
                  key: m.id,
                  type: 'button',
                  onClick: () => setActiveId(m.id),
                  style: {
                    display: 'inline-flex', alignItems: 'center', gap: '6px',
                    padding: '5px 10px', borderRadius: '8px', cursor: 'pointer', fontSize: '12px',
                    fontWeight: active ? 700 : 500,
                    border: active ? `1px solid ${T.rose}66` : '1px solid transparent',
                    background: active ? T.roseSoft : 'transparent',
                    color: active ? T.ink : on ? T.ink2 : T.muted,
                    opacity: on ? 1 : 0.6,
                  },
                },
                  h('span', { style: { width: '6px', height: '6px', borderRadius: '999px', background: on ? T.ok : T.muted } }),
                  h('span', null, m.title),
                  dirty && h('span', { style: { width: '6px', height: '6px', borderRadius: '999px', background: T.warn } })
                );
              })
            ),
            h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center', paddingTop: '6px', borderTop: `1px dashed ${T.border}` } },
              h('span', { style: { fontSize: '11px', fontWeight: 700, color: T.muted, padding: '0 4px' } }, '按需模板 (0日常开销):'),
              references.map((r) => {
                const active = activeId === r.id;
                const dirty = dirtyIds.has(r.id);
                return h('button', {
                  key: r.id,
                  type: 'button',
                  onClick: () => setActiveId(r.id),
                  style: {
                    display: 'inline-flex', alignItems: 'center', gap: '6px',
                    padding: '5px 10px', borderRadius: '8px', cursor: 'pointer', fontSize: '12px',
                    fontWeight: active ? 700 : 500,
                    border: active ? `1px solid ${T.sky}66` : '1px solid transparent',
                    background: active ? T.skySoft : 'transparent',
                    color: active ? T.sky : T.ink2,
                  },
                },
                  h('span', null, r.title.replace(/^按需模板\s*·\s*/, '')),
                  dirty && h('span', { style: { width: '6px', height: '6px', borderRadius: '999px', background: T.warn } })
                );
              }),
              h('button', {
                type: 'button',
                onClick: () => setActiveId('__compiled__'),
                style: {
                  marginLeft: 'auto',
                  display: 'inline-flex', alignItems: 'center', gap: '5px',
                  padding: '5px 10px', borderRadius: '8px', cursor: 'pointer', fontSize: '11.5px',
                  fontWeight: isCompiledView ? 700 : 500,
                  border: isCompiledView ? `1px solid ${T.accentBorder}` : `1px solid ${T.border}`,
                  background: isCompiledView ? T.accentSoft : T.card,
                  color: isCompiledView ? T.accentInk : T.ink2,
                },
              }, `完整编译预览 (${liveLines} 行)`)
            )
          ),

          // Active Module Header & Master Switch (for core modules)
          activeMod && h('div', {
            style: {
              display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px',
              padding: '10px 14px', borderRadius: '11px', background: T.well, border: `1px solid ${T.border}`,
            },
          },
            h('div', null,
              h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
                h('strong', { style: { fontSize: '13.5px', color: T.ink } }, activeMod.title),
                h(Badge, { T, tone: modEnabled[activeMod.id] !== false ? 'ok' : 'neutral' }, modEnabled[activeMod.id] !== false ? '编入全局 AGENTS.md' : '已暂停编入'),
                h('span', { className: 'aow-mono', style: { fontSize: '11px', color: T.muted } }, `~/.harness/modules/${activeMod.file}`)
              ),
              h('div', { style: { fontSize: '11.5px', color: T.ink2, marginTop: '2px' } }, activeMod.description)
            ),
            h('button', {
              type: 'button',
              onClick: () => setModEnabled((prev) => ({ ...prev, [activeMod.id]: !(prev[activeMod.id] !== false) })),
              style: { ...buttonStyle(T), borderRadius: '999px', padding: '5px 11px' },
            }, modEnabled[activeMod.id] !== false ? '● 已启用（点击停用）' : '○ 已停用（点击启用）')
          ),

          activeRef && h('div', {
            style: {
              display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px',
              padding: '10px 14px', borderRadius: '11px', background: T.skySoft, border: `1px solid ${T.sky}33`,
            },
          },
            h('div', null,
              h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
                h('strong', { style: { fontSize: '13.5px', color: T.ink } }, activeRef.title),
                h(Badge, { T, tone: 'sky' }, '渐进式按需加载'),
                h('span', { className: 'aow-mono', style: { fontSize: '11px', color: T.muted } }, `~/.harness/references/${activeRef.id}.md`)
              ),
              h('div', { style: { fontSize: '11.5px', color: T.ink2, marginTop: '2px' } }, activeRef.description)
            )
          ),

          // Editor or Read-Only Compiled Preview
          isCompiledView
            ? h('pre', {
                className: 'aow-mono aow-scroll',
                style: {
                  margin: 0, background: T.consoleBg, color: T.consoleInk,
                  border: `1px solid ${T.border}`, borderRadius: '11px', padding: '14px 16px',
                  fontSize: '12px', minHeight: '260px', maxHeight: '420px', overflowY: 'auto',
                  whiteSpace: 'pre-wrap', lineHeight: 1.6,
                },
              }, liveCompiledPreview)
            : h('textarea', {
                className: 'aow-mono aow-scroll',
                style: { ...inputStyle(T), width: '100%', minHeight: '240px', resize: 'vertical', lineHeight: 1.6 },
                value: activeMod ? (modDrafts[activeMod.id] ?? '') : activeRef ? (refDrafts[activeRef.id] ?? '') : '',
                onChange: (e) => {
                  const val = e.target.value;
                  if (activeMod) setModDrafts((prev) => ({ ...prev, [activeMod.id]: val }));
                  else if (activeRef) setRefDrafts((prev) => ({ ...prev, [activeRef.id]: val }));
                },
                spellCheck: false,
              })
        ),

        h('div', { style: cardBox },
          h('div', { style: { fontSize: '14px', fontWeight: 700, color: T.ink, marginBottom: '10px' } }, `共享 Skills 资产 (${skills.length})`),
          h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '9px' } },
            skills.map((s) =>
              h('div', { key: s.name, style: { padding: '10px 12px', borderRadius: '10px', background: T.well, border: `1px solid ${T.border}` } },
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' } },
                  h('strong', { style: { fontSize: '12.5px', color: T.ink } }, s.name),
                  h(Badge, { T, tone: s.isSymlink ? 'ok' : 'neutral' }, s.isSymlink ? 'SSOT' : 'Local')
                ),
                h('div', { style: { fontSize: '11px', color: T.ink2, marginTop: '4px', lineHeight: 1.4 } }, String(s.description || '').slice(0, 78))
              )
            )
          )
        )
      );
    });

    // ========================================================================
    // 5. Main Studio Drawer (5 Tabs, Light Frosted Glass, Zero Clutter)
    // ========================================================================
    function AllInOneDrawer({
      T,
      open,
      initialTab,
      quota,
      cliAuth,
      projectMap,
      whitelistData,
      platformExtensions,
      tokenAnalytics,
      tokenDays,
      onChangeTokenDays,
      harnessData,
      refreshing,
      onRefreshAll,
      onReloadPart,
      onApplySync,
      onAuthUpdated,
      onTestOpenChange,
      onClose,
      onToast,
    }) {
      const [tab, setTab] = React.useState(initialTab || 'quota');
      const [calibratingId, setCalibratingId] = React.useState(null);
      const [fallbackEditKey, setFallbackEditKey] = React.useState(null);
      const [calVal, setCalVal] = React.useState('');
      const [calHours, setCalHours] = React.useState('');
      const [testTarget, setTestTarget] = React.useState(null);
      const drawerBackdropDownRef = React.useRef(false);

      const handleOpenModelTest = React.useCallback((tgt) => setTestTarget(tgt), []);
      const handleCloseModelTest = React.useCallback(() => setTestTarget(null), []);
      const handleTestCompleted = React.useCallback(() => onReloadPart('tokens', false), [onReloadPart]);

      React.useEffect(() => { if (initialTab) setTab(initialTab); }, [initialTab, open]);
      React.useEffect(() => { if (!open) setTestTarget(null); }, [open]);
      React.useEffect(() => { onTestOpenChange?.(Boolean(open && testTarget)); }, [open, testTarget, onTestOpenChange]);

      if (!open) return null;

      const tabs = [
        { id: 'quota', label: '配额总览', icon: 'gauge', color: T.accent, soft: T.accentSoft, ink: T.accentInk },
        { id: 'tokens', label: 'Token 大屏', icon: 'chart', color: T.sky, soft: T.skySoft, ink: T.sky },
        { id: 'models', label: '模型管理', icon: 'sliders', color: T.violet, soft: T.violetSoft, ink: T.violet },
        { id: 'cli', label: '项目目录配置', icon: 'folder', color: T.ok, soft: T.okSoft, ink: T.ok },
        { id: 'harness', label: 'Harness 规则', icon: 'code', color: T.rose, soft: T.roseSoft, ink: T.rose },
      ];

      const cardBox = glassCardStyle(T);

      async function runAutoCalibrate(id) {
        setCalibratingId(id);
        try {
          const res = await fetch(`${HUB_URL}/api/quota/auto-calibrate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id }),
          });
          const d = await res.json();
          if (d.ok) {
            onToast(d.message || '自动校准完成');
            onReloadPart('quota');
          }
        } catch (e) {
          onToast('自动校准失败: ' + e.message);
        } finally {
          setCalibratingId(null);
        }
      }

      async function saveFallbackManual(subId, windowId) {
        if (calVal === '') return;
        try {
          const res = await fetch(`${HUB_URL}/api/quota/manual`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id: subId,
              windowId: windowId || undefined,
              remainingPercent: Number(calVal),
              ...(calHours !== '' ? { resetInHours: Number(calHours) } : {}),
            }),
          });
          const d = await res.json();
          if (d.ok) {
            setFallbackEditKey(null);
            onToast(`已补录 ${subId} 余量 ${calVal}%`);
            onReloadPart('quota');
          }
        } catch (e) {
          onToast('保存失败: ' + e.message);
        }
      }

      async function autoAlignWorkspaces() {
        try {
          const res = await fetch(`${HUB_URL}/api/project-map/auto-align`, { method: 'POST' });
          const d = await res.json();
          if (d.ok) {
            onToast(`已自动对齐全部 ${d.alignedCount} 项工作区映射`);
            onReloadPart('projectMap');
          }
        } catch (e) { onToast('自动对齐失败: ' + e.message); }
      }

      async function overrideMapping(ws, cliKey, targetVal) {
        const thirdList = projectMap?.thirdParty?.[cliKey] || [];
        const isSameDir = targetVal === ws.normalizedPath;
        const cand = thirdList.find((c) => c.normalizedPath === targetVal);
        try {
          const res = await fetch(`${HUB_URL}/api/project-map/save`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              dshPath: ws.normalizedPath,
              dshTitle: ws.title,
              cliKey,
              mode: isSameDir ? 'auto-created' : 'user-mapped',
              targetPath: targetVal,
              targetName: isSameDir ? ws.title : (cand?.name || ws.title),
              agyProjectId: cand?.agyProjectId,
              persist: true,
            }),
          });
          const d = await res.json();
          if (d.ok) {
            onToast(`已更新映射：${ws.title} → ${d.mapping.targetName}`);
            onReloadPart('projectMap');
          }
        } catch (e) { onToast('更新失败: ' + e.message); }
      }

      async function resetMappingToAuto(ws, cliKey) {
        try {
          await fetch(`${HUB_URL}/api/project-map/delete`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ dshPath: ws.normalizedPath, cliKey }),
          });
          onToast('已恢复自动精确匹配');
          onReloadPart('projectMap');
        } catch {}
      }

      // ---- Tab 1: Overview & Auto-Calibrated Quotas ----
      const renderQuotaTab = () => {
        const top = quota?.topPriorityBurn;
        const recs = quota?.recommendations || [];
        const items = quota?.items || [];
        const liveCount = items.filter((i) => i.autoFetched).length;

        return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '18px' } },
          // Clean Executive Priority Banner
          h('div', {
            style: {
              ...cardBox,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px',
              borderColor: T.accentBorder,
            },
          },
            h('div', null,
              h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
                h(Badge, { T, tone: 'accent' }, '优先消耗建议'),
                h('span', { className: 'aow-mono', style: { fontSize: '11.5px', color: T.muted } },
                  `自动同步渠道 ${liveCount}/${items.length} · ${quota?.updatedAt ? new Date(quota.updatedAt).toLocaleTimeString() : '-'}`
                )
              ),
              h('div', { style: { fontSize: '16px', fontWeight: 700, color: T.ink, marginTop: '6px' } },
                top
                  ? `${top.name} — 剩余 ${top.remainingPercent}%（紧迫度 ${top.urgency ?? '-'} · ${top.resetText || top.statusLabel}）`
                  : '多平台订阅配额已同步'
              )
            ),
            h('button', {
              type: 'button',
              style: buttonStyle(T, 'primary', calibratingId === 'all'),
              disabled: calibratingId === 'all',
              onClick: () => runAutoCalibrate('all'),
            },
              h('span', { className: calibratingId === 'all' ? 'aow-spin' : '' }, h(Icon, { name: 'refresh', size: 13 })),
              '全部自动校准'
            )
          ),

          // 4 Workflow Recommendations with restrained per-card top color stripe
          h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(215px, 1fr))', gap: '12px' } },
            recs.map((r, idx) => {
              const stripe = [T.accent, T.sky, T.violet, T.ok][idx % 4];
              return h('div', { key: r.workflow, style: { ...cardBox, padding: '14px 16px', borderTop: `2px solid ${stripe}` } },
                h('div', { style: { fontSize: '11.5px', fontWeight: 700, color: stripe } }, r.workflow),
                h('div', { style: { fontSize: '13.5px', fontWeight: 700, color: T.ink, marginTop: '5px' } }, r.primary),
                h('div', { style: { fontSize: '11.5px', color: T.ink2, marginTop: '4px', lineHeight: 1.45 } }, r.reason)
              );
            })
          ),

          // Auto-Calibrated Quota Ring Grid (NO cluttered manual inputs!)
          h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '14px' } },
            items.map((it) => {
              const wins = Array.isArray(it.windows) && it.windows.length > 0 ? it.windows : [];
              const isBusy = calibratingId === it.id;
              const statusTone =
                it.status === 'local_free' ? 'sky' :
                it.status === 'priority_burn' || it.status === 'healthy' ? 'ok' :
                it.status === 'conserve' ? 'warn' :
                it.status === 'exhausted' || it.status === 'offline' ? 'danger' : 'neutral';
              const brandDot =
                it.id.startsWith('antigravity') ? '#38bdf8' :
                it.id === 'codex' ? '#10b981' :
                it.id === 'kiro' ? '#f59e0b' :
                it.id === 'deepseek' ? '#6366f1' :
                it.id === 'omlx' ? '#a78bfa' : '#94a3b8';

              return h('div', { key: it.id, style: { ...cardBox, display: 'flex', flexDirection: 'column', gap: '12px' } },
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' } },
                  h('div', null,
                    h('div', { style: { display: 'flex', alignItems: 'center', gap: '7px' } },
                      h('span', { style: { width: '8px', height: '8px', borderRadius: '999px', background: brandDot, boxShadow: `0 0 8px ${brandDot}88`, flex: '0 0 auto' } }),
                      h('span', { style: { fontSize: '14.5px', fontWeight: 700, color: T.ink } }, it.name)
                    ),
                    h('div', { style: { fontSize: '11.5px', color: T.muted, marginTop: '2px' } }, `${it.billingCycle} · ${(it.strengths || []).slice(0, 2).join(' / ')}`)
                  ),
                  h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', flexShrink: 0 } },
                    h(Badge, { T, tone: it.autoFetched ? 'ok' : 'neutral' }, it.autoFetched ? '自动同步' : '无公开接口'),
                    h('button', {
                      type: 'button',
                      style: { ...buttonStyle(T, 'default', isBusy), padding: '4px 9px', fontSize: '11px' },
                      disabled: isBusy,
                      onClick: () => runAutoCalibrate(it.id),
                      title: '通过官方 CLI / 本地数据源自动校准该平台额度',
                    },
                      h('span', { className: isBusy ? 'aow-spin' : '' }, h(Icon, { name: 'refresh', size: 11 })),
                      '自动校准'
                    )
                  )
                ),

                // Elevated inner well with circular progress rings
                h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px', padding: '11px 13px', borderRadius: '11px', background: T.well, border: `1px solid ${T.border}` } },
                  wins.map((w) => {
                    const editKey = `${it.id}::${w.id}`;
                    const isEditing = fallbackEditKey === editKey;
                    const allowFallback = !it.autoFetched && it.id !== 'omlx';
                    return h('div', { key: editKey, style: { display: 'flex', flexDirection: 'column', gap: '6px' } },
                      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' } },
                        h('div', { style: { minWidth: 0 } },
                          h('div', { style: { fontSize: '12.5px', fontWeight: 600, color: T.ink } }, w.label),
                          w.resetText && h('div', { className: 'aow-mono', style: { fontSize: '11px', color: T.muted, marginTop: '1px' } }, w.resetText)
                        ),
                        h('div', { style: { display: 'inline-flex', alignItems: 'center', gap: '9px', flex: '0 0 auto' } },
                          h('span', { className: 'aow-mono', style: { fontSize: '13px', fontWeight: 700, color: T.ink } },
                            it.id === 'omlx' ? (w.remainingPercent > 0 ? 'Unlimited' : 'Offline') : `${w.remainingPercent ?? '?'}% left`
                          ),
                          h(CircularRing, { percent: w.remainingPercent, size: 24, stroke: 2.6, isLocal: it.id === 'omlx', trackColor: T.ringTrack })
                        )
                      ),
                      // Manual fallback ONLY exposed if auto-fetch is impossible AND user explicitly opens it
                      allowFallback && isEditing && h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap', paddingTop: '4px' } },
                        h('input', {
                          type: 'number', min: 0, max: 100, placeholder: '剩余%',
                          className: 'aow-mono', style: { ...inputStyle(T), width: '76px', padding: '4px 8px', fontSize: '11.5px' },
                          value: calVal, onChange: (e) => setCalVal(e.target.value),
                        }),
                        h('input', {
                          type: 'number', min: 1, placeholder: '距重置(小时)',
                          className: 'aow-mono', style: { ...inputStyle(T), width: '108px', padding: '4px 8px', fontSize: '11.5px' },
                          value: calHours, onChange: (e) => setCalHours(e.target.value),
                        }),
                        h('button', { type: 'button', style: { ...buttonStyle(T, 'primary'), padding: '4px 10px', fontSize: '11px' }, onClick: () => saveFallbackManual(it.id, w.id) }, '保存'),
                        h('button', { type: 'button', style: { ...buttonStyle(T), padding: '4px 8px', fontSize: '11px' }, onClick: () => setFallbackEditKey(null) }, '取消')
                      )
                    );
                  })
                ),

                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', fontSize: '11.5px', color: T.ink2 } },
                  h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 } },
                    h(Badge, { T, tone: statusTone }, it.statusLabel),
                    it.urgency !== null && it.id !== 'omlx' && h('span', { className: 'aow-mono', style: { color: T.muted } }, `紧迫度 ${it.urgency}`)
                  ),
                  !it.autoFetched && it.id !== 'omlx' && wins[0] && h('button', {
                    type: 'button',
                    onClick: () => {
                      const k = `${it.id}::${wins[0].id}`;
                      if (fallbackEditKey === k) setFallbackEditKey(null);
                      else { setFallbackEditKey(k); setCalVal(String(wins[0].remainingPercent ?? '')); setCalHours(''); }
                    },
                    style: { border: 'none', background: 'transparent', color: T.muted, fontSize: '11px', cursor: 'pointer', textDecoration: 'underline' },
                  }, '无法自动获取 · 手动补录')
                )
              );
            })
          )
        );
      };

      // ---- Tab 4: Workspace Directory Auto-Mapping Matrix (账号状态已合并至「模型管理」) ----
      const renderCliAndMapTab = () => {
        const workspaces = projectMap?.dshWorkspaces || [];
        const mappings = projectMap?.mappings || {};
        const thirdParty = projectMap?.thirdParty || {};
        const cliMetaLabels = { antigravity: 'Antigravity (CLI)', codex: 'Codex (CLI)', kiro: 'Kiro (CLI)' };
        const cliKeys = ['antigravity', 'codex', 'kiro'].filter((k) => whitelistData?.enabledEngines?.[k] !== false);

        return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '18px' } },
          h('div', { style: cardBox },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' } },
              h('div', null,
                h('div', { style: { fontSize: '14.5px', fontWeight: 700, color: T.ink } }, '工作目录自动映射矩阵'),
                h('div', { style: { fontSize: '12px', color: T.ink2, marginTop: '2px' } },
                  '已精确匹配的工作目录自动选中，无匹配时自动创建同名项目并绑定相同本地目录；各引擎登录状态与 API Key 请前往「模型管理」配置。'
                )
              ),
              h('button', { type: 'button', style: buttonStyle(T), onClick: autoAlignWorkspaces },
                h(Icon, { name: 'refresh', size: 12 }),
                '重新自动对齐全部工作区'
              )
            ),
            cliKeys.length === 0
              ? h('div', { style: { padding: '24px 0', textAlign: 'center', color: T.muted, fontSize: '12.5px' } }, 'Antigravity / Codex / Kiro 均已在「模型管理」中关闭')
              : h('div', { className: 'aow-scroll', style: { overflowX: 'auto' } },
              h('table', { style: { width: '100%', borderCollapse: 'collapse', fontSize: '12px' } },
                h('thead', null,
                  h('tr', { style: { borderBottom: `1px solid ${T.border}`, color: T.muted, textAlign: 'left' } },
                    h('th', { style: { padding: '8px 10px' } }, 'DSH Workspace'),
                    cliKeys.map((ck) => h('th', { key: ck, style: { padding: '8px 10px' } }, cliMetaLabels[ck] || ck))
                  )
                ),
                h('tbody', null,
                  workspaces.map((ws) => {
                    const rowMap = mappings[ws.normalizedPath] || {};
                    return h('tr', { key: ws.normalizedPath, style: { borderBottom: `1px solid ${T.border}` } },
                      h('td', { style: { padding: '10px', verticalAlign: 'top', minWidth: '175px' } },
                        h('div', { style: { fontWeight: 700, color: T.ink } }, ws.title),
                        h('div', { className: 'aow-mono', style: { fontSize: '10.5px', color: T.muted, wordBreak: 'break-all', marginTop: '2px' } },
                          ws.path.replace(/^\/Users\/[^/]+/, '~')
                        )
                      ),
                      cliKeys.map((cliKey) => {
                        const m = rowMap[cliKey];
                        const thirdList = thirdParty[cliKey] || [];
                        const activePath = m?.targetPath || ws.normalizedPath;
                        const isManualOverride = m?.mode === 'user-mapped';
                        const hasSelfInList = thirdList.some((c) => c.normalizedPath === ws.normalizedPath);
                        const modeLabel =
                          m?.mode === 'auto-path' ? '精确匹配同目录' :
                          m?.mode === 'auto-name' ? '同名自动匹配' :
                          m?.mode === 'user-mapped' ? '自定义覆盖' : '自动建项 · 同目录';

                        return h('td', { key: `${ws.normalizedPath}::${cliKey}`, style: { padding: '10px', verticalAlign: 'top', minWidth: '215px' } },
                          h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' } },
                            h(Badge, { T, tone: m?.mode === 'auto-path' || m?.mode === 'auto-name' ? 'ok' : isManualOverride ? 'accent' : 'sky' }, modeLabel)
                          ),
                          h('div', { style: { display: 'flex', gap: '5px', alignItems: 'center' } },
                            h('select', {
                              style: { ...inputStyle(T), padding: '5px 7px', fontSize: '11.5px', flex: '1 1 auto', minWidth: '130px' },
                              value: activePath,
                              onChange: (e) => overrideMapping(ws, cliKey, e.target.value),
                            },
                              !hasSelfInList && h('option', { value: ws.normalizedPath }, `${ws.title}（同目录自动建项）`),
                              thirdList.map((c) =>
                                h('option', { key: c.normalizedPath, value: c.normalizedPath },
                                  `${c.name}${c.normalizedPath === ws.normalizedPath ? '（精确匹配）' : ''} · ${c.path.replace(/^\/Users\/[^/]+/, '~')}`
                                )
                              )
                            ),
                            isManualOverride && h('button', {
                              type: 'button',
                              style: { ...buttonStyle(T), padding: '4px 7px', fontSize: '11px' },
                              onClick: () => resetMappingToAuto(ws, cliKey),
                            }, '恢复自动')
                          )
                        );
                      })
                    );
                  })
                )
              )
            )
          )
        );
      };

      return h(React.Fragment, null,
        h('div', {
          className: 'aow-nodrag',
          style: {
            position: 'fixed', inset: 0, background: T.backdrop,
            zIndex: 1500, display: 'flex', justifyContent: 'flex-end',
            padding: '44px 14px 14px 14px',
            pointerEvents: 'auto',
            WebkitAppRegion: 'no-drag',
          },
          onMouseDown: (e) => {
            drawerBackdropDownRef.current = e.target === e.currentTarget && !testTarget;
          },
          onClick: (e) => {
            const startedOnBackdrop = drawerBackdropDownRef.current;
            drawerBackdropDownRef.current = false;
            if (startedOnBackdrop && e.target === e.currentTarget && !testTarget) onClose();
          },
        },
        h('div', {
          className: 'aow-slide aow-nodrag',
          onMouseDown: (e) => { drawerBackdropDownRef.current = false; e.stopPropagation(); },
          onClick: (e) => e.stopPropagation(),
          style: {
            width: 'min(1160px, calc(100vw - 28px))',
            height: '100%',
            background: T.canvasMesh,
            backdropFilter: T.glassBlur,
            WebkitBackdropFilter: T.glassBlur,
            willChange: 'transform',
            contain: 'layout style paint',
            color: T.ink,
            border: `1px solid ${T.borderStrong}`,
            borderRadius: '18px',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            boxShadow: T.drawerShadow,
            WebkitAppRegion: 'no-drag',
          },
        },
          // Frosted Glass Top Command Header (zero nested backdropFilter for 120fps scrolling)
          h('div', {
            className: 'aow-nodrag',
            style: {
              padding: '14px 22px',
              borderBottom: `1px solid ${T.border}`,
              background: T.canvasHeader,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px',
              flex: '0 0 auto',
            },
          },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '12px' } },
              h('div', {
                style: {
                  width: '34px', height: '34px', borderRadius: '10px',
                  background: T.accentGrad, color: '#ffffff',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontWeight: 800, fontSize: '14px',
                  boxShadow: '0 6px 18px rgba(99, 102, 241, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.35)',
                },
              }, 'W'),
              h('div', null,
                h('div', { style: { fontSize: '15px', fontWeight: 700, letterSpacing: '-0.01em', color: T.ink } }, 'All-in-One Workbench'),
                h('div', { style: { fontSize: '11.5px', color: T.muted } }, '多模型配额 · Token 大屏 · 模型管理与流式测试 · 项目目录配置')
              )
            ),
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
              h('button', {
                type: 'button',
                style: buttonStyle(T, 'primary', refreshing),
                disabled: refreshing,
                onClick: onRefreshAll,
              },
                h('span', { className: refreshing ? 'aow-spin' : '' }, h(Icon, { name: 'refresh', size: 13 })),
                refreshing ? '刷新中…' : '一键刷新'
              ),
              h('button', {
                type: 'button', style: buttonStyle(T),
                onClick: () => window.open(HUB_URL, '_blank', 'noopener,noreferrer'),
              }, h(Icon, { name: 'external', size: 13 })),
              h('button', { type: 'button', style: buttonStyle(T), onClick: onClose }, '关闭')
            )
          ),

          // Frosted Chromatic Navigation Bar (5 Tabs, 100% no-drag protected!)
          h('div', {
            className: 'aow-nodrag',
            style: {
              padding: '10px 22px',
              borderBottom: `1px solid ${T.border}`,
              background: T.canvasHeader,
              display: 'flex',
              gap: '7px',
              flexWrap: 'wrap',
              flex: '0 0 auto',
            },
          },
            tabs.map((item) => {
              const active = tab === item.id;
              return h('button', {
                key: item.id,
                type: 'button',
                onClick: () => {
                  setTab(item.id);
                  if (item.id === 'tokens' && !tokenAnalytics) onReloadPart('tokens', false);
                  if (item.id === 'models') {
                    if (!whitelistData) onReloadPart('whitelist', false);
                    if (!platformExtensions) onReloadPart('platformExtensions', false);
                    if (!cliAuth) onReloadPart('cliAuth', false);
                    if (!projectMap) onReloadPart('projectMap', false);
                  }
                  if (item.id === 'cli' && !projectMap) onReloadPart('projectMap', false);
                  if (item.id === 'harness' && !harnessData) onReloadPart('harness', false);
                },
                style: {
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  padding: '7px 13px',
                  borderRadius: '10px',
                  border: active ? `1px solid ${item.color}66` : '1px solid transparent',
                  background: active ? item.soft : 'transparent',
                  color: active ? item.ink : T.ink2,
                  fontSize: '12.5px',
                  fontWeight: active ? 700 : 500,
                  cursor: 'pointer',
                  boxShadow: active ? T.specular : 'none',
                  transition: 'all 120ms ease',
                  WebkitAppRegion: 'no-drag',
                },
              },
                h(Icon, { name: item.icon, size: 14, style: { color: active ? item.color : T.muted } }),
                h('span', null, item.label)
              );
            })
          ),

          // Main Content Area
          h('div', { className: 'aow-scroll aow-nodrag', style: { flex: '1 1 auto', overflowY: 'auto', padding: '20px 22px 44px' } },
            tab === 'quota' && renderQuotaTab(),
            tab === 'tokens' && h(TokenDashboardTab, {
              T, analytics: tokenAnalytics, daysRange: tokenDays,
              onChangeDays: onChangeTokenDays, onRefresh: () => onReloadPart('tokens'), refreshing,
            }),
            tab === 'models' && h(ModelWhitelistTab, {
              T, whitelistData, platformExtensions, cliAuth, tokenDays,
              onApplySync,
              onAuthUpdated,
              onOpenModelTest: handleOpenModelTest,
              onToast,
            }),
            tab === 'cli' && renderCliAndMapTab(),
            tab === 'harness' && h(HarnessModulesTab, {
              T, harnessData,
              onReloadHarness: () => onReloadPart('harness'),
              onToast,
            })
          )
        )
      ),
      testTarget && h(ModelTestSlideOver, {
        T,
        target: testTarget,
        projectMap,
        onClose: handleCloseModelTest,
        onToast,
        onCompleted: handleTestCompleted,
      })
      );
    }

    // ========================================================================
    // 6. Isolated Top-Right Pill (Hover never re-renders the Drawer!)
    // ========================================================================
    const WorkbenchTopPill = React.memo(function WorkbenchTopPill({ pillPct, pillText, hasUnauthCli, onOpen }) {
      const [hovered, setHovered] = React.useState(false);
      return h('div', {
        className: 'aow-nodrag',
        style: {
          position: 'fixed', top: '10px', right: '54px', zIndex: 45,
          pointerEvents: 'none', display: 'flex', alignItems: 'center',
        },
      },
        h('button', {
          type: 'button',
          className: 'aow-nodrag',
          onMouseEnter: () => setHovered(true),
          onMouseLeave: () => setHovered(false),
          onClick: onOpen,
          title: '打开 All-in-One Workbench（配额 · Token 大屏 · 模型与扩展 · 自动工作区）',
          style: {
            display: 'inline-flex', alignItems: 'center', gap: '7px',
            height: '30px', padding: '0 12px', borderRadius: '999px',
            border: hovered ? `1px solid ${T.accentBorder}` : `1px solid ${T.borderStrong}`,
            background: hovered ? T.pillHover : T.pillBg,
            color: T.pillInk, fontFamily: 'inherit', fontSize: '12px', fontWeight: 600,
            cursor: 'pointer', pointerEvents: 'auto', WebkitAppRegion: 'no-drag', userSelect: 'none',
            boxShadow: '0 4px 14px rgba(15, 23, 42, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.94)',
          },
        },
          pillPct != null
            ? h(CircularRing, { percent: pillPct, size: 15, stroke: 2.1, trackColor: T.ringTrack })
            : h(Icon, { name: 'gauge', size: 14 }),
          h('span', { className: 'aow-mono' }, pillText),
          hasUnauthCli && h('span', { style: { width: '6px', height: '6px', borderRadius: '999px', background: '#fbbf24' } })
        )
      );
    });

    // ========================================================================
    // 7. Root Overlay Host
    // ========================================================================
    function AllInOneOverlayHost() {
      injectStylesOnce();

      const [drawerOpen, setDrawerOpen] = React.useState(false);
      const [drawerTab, setDrawerTab] = React.useState('quota');
      const [refreshing, setRefreshing] = React.useState(false);
      const [toastMsg, setToastMsg] = React.useState('');

      const [quota, setQuota] = React.useState(null);
      const [cliAuth, setCliAuth] = React.useState(null);
      const [projectMap, setProjectMap] = React.useState(null);
      const [modelsCatalog, setModelsCatalog] = React.useState(null);
      const [whitelistData, setWhitelistData] = React.useState(null);
      const [platformExtensions, setPlatformExtensions] = React.useState(null);
      const [tokenAnalytics, setTokenAnalytics] = React.useState(null);
      const [tokenDays, setTokenDays] = React.useState(14);
      const [harnessData, setHarnessData] = React.useState(null);

      const [usagePop, setUsagePop] = React.useState({ open: false, rect: null, pinned: false, dismissModelMenu: null });
      const hoverCloseTimerRef = React.useRef(null);
      const testSlideOpenRef = React.useRef(false);
      const handleTestOpenChange = React.useCallback((isOpen) => {
        testSlideOpenRef.current = Boolean(isOpen);
      }, []);

      const showToast = React.useCallback((msg) => {
        setToastMsg(msg);
        window.setTimeout(() => setToastMsg((prev) => (prev === msg ? '' : prev)), 2800);
      }, []);

      const fetchPart = React.useCallback(async (part, force = false, customDays = null) => {
        try {
          if (part === 'quota') {
            const r = await fetch(`${HUB_URL}/api/quota${force ? '?refresh=1' : ''}`);
            if (r.ok) setQuota(await r.json());
          } else if (part === 'cliAuth') {
            const r = await fetch(`${HUB_URL}/api/cli-auth?all=1${force ? '&refresh=1' : ''}`);
            if (r.ok) setCliAuth(await r.json());
          } else if (part === 'projectMap') {
            const r = await fetch(`${HUB_URL}/api/project-map`);
            if (r.ok) setProjectMap(await r.json());
          } else if (part === 'modelsCatalog') {
            const r = await fetch(`${HUB_URL}/api/models-catalog${force ? '?refresh=1' : ''}`);
            if (r.ok) setModelsCatalog(await r.json());
          } else if (part === 'whitelist') {
            const r = await fetch(`${HUB_URL}/api/model-whitelist${force ? '?refresh=1' : ''}`);
            if (r.ok) setWhitelistData(await r.json());
          } else if (part === 'platformExtensions') {
            const r = await fetch(`${HUB_URL}/api/platform-extensions`);
            if (r.ok) setPlatformExtensions(await r.json());
          } else if (part === 'tokens') {
            const d = customDays !== null ? customDays : tokenDays;
            const r = await fetch(`${HUB_URL}/api/token-analytics?days=${d}`);
            if (r.ok) setTokenAnalytics(await r.json());
          } else if (part === 'harness') {
            const r = await fetch(`${HUB_URL}/api/harness`);
            if (r.ok) setHarnessData(await r.json());
          }
        } catch {}
      }, [tokenDays]);

      const applyWhitelistSync = React.useCallback((payload, { preserveDraft = false } = {}) => {
        if (!payload) return;
        if (payload.quota) setQuota(payload.quota);
        if (payload.cliAuth) setCliAuth(payload.cliAuth);
        if (payload.catalog) setModelsCatalog(payload.catalog);
        if (payload.tokenAnalytics) setTokenAnalytics(payload.tokenAnalytics);
        if (payload.modelWhitelist) {
          if (preserveDraft) {
            setWhitelistData((prev) => ({
              ...(prev || payload.modelWhitelist),
              enabledEngines: payload.modelWhitelist.enabledEngines,
              updatedAt: payload.modelWhitelist.updatedAt,
            }));
          } else {
            setWhitelistData(payload.modelWhitelist);
          }
        }
      }, []);

      const refreshAll = React.useCallback(async () => {
        setRefreshing(true);
        try {
          const res = await fetch(`${HUB_URL}/api/refresh-all`, { method: 'POST' });
          if (res.ok) {
            const d = await res.json();
            if (d.quota) setQuota(d.quota);
            if (d.cliAuth) setCliAuth(d.cliAuth);
            if (d.projectMap) setProjectMap(d.projectMap);
            if (d.modelsCatalog) setModelsCatalog(d.modelsCatalog);
            if (d.modelWhitelist) setWhitelistData(d.modelWhitelist);
            if (d.platformExtensions) setPlatformExtensions(d.platformExtensions);
            if (d.tokenAnalytics) setTokenAnalytics(d.tokenAnalytics);
            fetchPart('harness', false);
            showToast('已完成全平台自动校准与数据刷新');
          }
        } catch {
          showToast('无法连接本地 Workbench Hub (127.0.0.1:4310)');
        } finally {
          setRefreshing(false);
        }
      }, [fetchPart, showToast]);

      React.useEffect(() => {
        fetchPart('quota', false);
        fetchPart('cliAuth', false);
        const timer = window.setInterval(() => fetchPart('quota', false), 120_000);
        return () => window.clearInterval(timer);
      }, [fetchPart]);

      React.useEffect(() => {
        if (!drawerOpen) return;
        // Fast non-blocking cached load on open (zero `?refresh=1` stalls!)
        fetchPart('quota', false);
        fetchPart('whitelist', false);
        fetchPart('platformExtensions', false);
        fetchPart('modelsCatalog', false);
        fetchPart('tokens', false);
        fetchPart('projectMap', false);
        fetchPart('cliAuth', false);
      }, [drawerOpen, fetchPart]);

      React.useEffect(() => {
        return uiBus.on((evt) => {
          if (evt.type === 'usage-popover:open') {
            if (hoverCloseTimerRef.current) { window.clearTimeout(hoverCloseTimerRef.current); hoverCloseTimerRef.current = null; }
            fetchPart('quota', false);
            setUsagePop((prev) => ({
              open: true,
              rect: evt.rect || prev.rect,
              pinned: evt.pinned || prev.pinned,
              dismissModelMenu: evt.dismissModelMenu || prev.dismissModelMenu,
            }));
          } else if (evt.type === 'usage-popover:hover-leave') {
            hoverCloseTimerRef.current = window.setTimeout(() => {
              setUsagePop((prev) => (prev.pinned ? prev : { ...prev, open: false }));
            }, 220);
          }
        });
      }, [fetchPart]);

      React.useEffect(() => {
        const onKey = (e) => {
          if (e.key !== 'Escape') return;
          // 严禁在中文输入法组合中、文本框/下拉框聚焦时、或模型测试侧滑打开时误触发关闭
          if (e.isComposing || e.keyCode === 229) return;
          const activeEl = document.activeElement;
          const tag = activeEl?.tagName;
          if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || activeEl?.isContentEditable) return;
          if (testSlideOpenRef.current) return;
          if (usagePop.open) setUsagePop((p) => ({ ...p, open: false, pinned: false }));
          else if (drawerOpen) setDrawerOpen(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
      }, [drawerOpen, usagePop.open]);

      const handleAuthUpdated = React.useCallback((engineKey, auth) => {
        if (!engineKey || !auth) return;
        setCliAuth((prev) => {
          const prevItems = Array.isArray(prev?.items) ? prev.items : [];
          const exists = prevItems.some((x) => x.cliKey === engineKey);
          const nextItems = exists
            ? prevItems.map((x) => (x.cliKey === engineKey ? auth : x))
            : [...prevItems, auth];
          return { ...(prev || {}), updatedAt: new Date().toISOString(), items: nextItems };
        });
      }, []);

      const top = quota?.topPriorityBurn;
      const enabledMap = whitelistData?.enabledEngines || {};
      const hasUnauthCli = (cliAuth?.items || []).some((x) => enabledMap[x.cliKey] !== false && x.loggedIn === false);
      const pillPct = top?.remainingPercent ?? null;
      const pillText = top && pillPct != null
        ? `Workbench · ${String(top.group || top.name).split(' ')[0]} ${pillPct}%`
        : 'All-in-One Workbench';

      const handleOpenFromPill = React.useCallback(() => {
        setUsagePop({ open: false, rect: null, pinned: false, dismissModelMenu: null });
        setDrawerOpen(true);
      }, []);

      const handleReloadPart = React.useCallback((part, force = false) => {
        fetchPart(part, force);
      }, [fetchPart]);

      const handleChangeTokenDays = React.useCallback((d) => {
        setTokenDays(d);
        fetchPart('tokens', false, d);
      }, [fetchPart]);

      const handleCloseDrawer = React.useCallback(() => setDrawerOpen(false), []);

      return h(React.Fragment, null,
        h(WorkbenchTopPill, { pillPct, pillText, hasUnauthCli, onOpen: handleOpenFromPill }),

        // Antigravity-Style Usage Popover
        h(AntigravityUsagePopover, {
          T, state: usagePop, quota, refreshing,
          onRefresh: () => { setRefreshing(true); fetchPart('quota', true).finally(() => setRefreshing(false)); },
          onOpenDrawer: (t) => { setDrawerTab(t || 'quota'); setDrawerOpen(true); },
          onHoverEnter: () => { if (hoverCloseTimerRef.current) { window.clearTimeout(hoverCloseTimerRef.current); hoverCloseTimerRef.current = null; } },
          onHoverLeave: () => { hoverCloseTimerRef.current = window.setTimeout(() => setUsagePop((p) => (p.pinned ? p : { ...p, open: false })), 220); },
          onClose: () => setUsagePop({ open: false, rect: null, pinned: false, dismissModelMenu: null }),
        }),

        // Frosted Glass Floating Drawer (single-pass blur + memoized sub-tabs)
        h(AllInOneDrawer, {
          T,
          open: drawerOpen, initialTab: drawerTab,
          quota, cliAuth, projectMap, whitelistData, platformExtensions,
          tokenAnalytics, tokenDays,
          onChangeTokenDays: handleChangeTokenDays,
          harnessData, refreshing,
          onRefreshAll: refreshAll,
          onReloadPart: handleReloadPart,
          onApplySync: applyWhitelistSync,
          onAuthUpdated: handleAuthUpdated,
          onTestOpenChange: handleTestOpenChange,
          onClose: handleCloseDrawer,
          onToast: showToast,
        }),

        // Crisp Toast (no blur needed on transient pill)
        toastMsg && h('div', {
          className: 'aow-pop aow-nodrag',
          style: {
            position: 'fixed', right: '22px', bottom: '24px', zIndex: 1800,
            padding: '10px 16px', borderRadius: '12px',
            background: T.popoverBg,
            border: `1px solid ${T.accentBorder}`, color: T.ink,
            fontSize: '12.5px', fontWeight: 600, boxShadow: '0 12px 28px rgba(0, 0, 0, 0.34)',
            pointerEvents: 'none',
          },
        }, toastMsg)
      );
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register('allinone-workbench', {
          zh: { label: 'All-in-One Workbench' },
          en: { label: 'All-in-One Workbench' },
        }), 'allinone-workbench: locale');

        ctx.effect(() => ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'allinone-workbench-overlay',
          order: 6,
          locale: 'allinone-workbench',
        }, () => h(AllInOneOverlayHost, { key: 'aow-overlay-host' }))), 'allinone-workbench: shell.overlay');

        ctx.effect(() => ctx.slots.inject('conversation.input.model.options', () => ctx.slots.register({
          name: 'conversation.input.model.options',
          id: 'allinone-workbench-view-usage',
          order: 90,
          locale: 'allinone-workbench',
        }, (props) => h(ModelMenuViewUsageRow, { dismiss: props?.dismiss }))), 'allinone-workbench: view-usage');
      },
    };
  },
});
