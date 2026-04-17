window._supabaseLib = window.supabase;
(function() {
    'use strict';

    // =========================================================
    // CONFIGURATION
    // =========================================================
    const CONFIG = {
        SUPABASE_URL: 'https://dkxbsedkqvdyzoaturhu.supabase.co',
        SUPABASE_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRreGJzZWRrcXZkeXpvYXR1cmh1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU2NDk2MTMsImV4cCI6MjA5MTIyNTYxM30.JLo059VvcrlXaiOnFmrfshLgnUfQdjwjjdEJkgPOd9M',
        OFFLINE_THRESHOLD_SEC: 15,
        POLL_FALLBACK_MS: 5000,
        COLORS: ['#3b82f6', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981', '#06b6d4']
    };

    // =========================================================
    // STATE & INITIALIZATION
    // =========================================================
    const state = {
        users: new Map(),      // userId -> userData object
        markers: new Map(),    // userId -> Leaflet Marker
        lines: new Map(),      // userId -> Leaflet Polyline
        history: new Map(),    // userId -> array of [lat, lng]
        activeUid: null
    };

    const DB = (window._supabaseLib || window.supabase).createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_KEY);

    // Initialize Map
    const map = L.map('map', { zoomControl: false }).setView([20, 0], 3);
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);

    // =========================================================
    // UTILITIES
    // =========================================================
    const sanitize = str => { const d=document.createElement('div'); d.textContent=str; return d.innerHTML; };
    const parseDate = str => str ? new Date(str.replace(' ', 'T') + (!str.includes('Z') && !str.match(/[+-]\d{2}:\d{2}/) ? 'Z' : '')) : new Date(0);
    const isOnline = ts => (Date.now() - parseDate(ts).getTime()) / 1000 <= CONFIG.OFFLINE_THRESHOLD_SEC;
    const timeAgo = ts => {
        const sec = Math.floor((Date.now() - parseDate(ts).getTime()) / 1000);
        if (sec < 5) return 'just now';
        if (sec < 60) return `${sec}s ago`;
        if (sec < 3600) return `${Math.floor(sec/60)}m ago`;
        return `${Math.floor(sec/3600)}h ago`;
    };
    const getColor = uid => {
        let hash = 0; for(let i=0; i<uid.length; i++) hash = uid.charCodeAt(i) + ((hash << 5) - hash);
        return CONFIG.COLORS[Math.abs(hash) % CONFIG.COLORS.length];
    };
    const getInitials = uid => {
        const parts = uid.split(/[-_\s]/);
        if (parts.length > 1 && parts[1].length > 0) return (parts[0][0] + parts[1][0]).toUpperCase();
        return uid.substring(0, 2).toUpperCase();
    };

    // =========================================================
    // RENDER LOGIC
    // =========================================================
    function renderSidebar() {
        const query = document.getElementById('searchInput').value.toLowerCase();
        const listEl = document.getElementById('empList');
        
        // Sort: Online first, then recently updated
        const sorted = Array.from(state.users.values())
            .filter(u => u.user_id.toLowerCase().includes(query))
            .sort((a,b) => {
                const onA = isOnline(a.updated_at), onB = isOnline(b.updated_at);
                if (onA !== onB) return onB - onA; // true casts to 1, false to 0
                return parseDate(b.updated_at) - parseDate(a.updated_at);
            });

        let onCnt = 0;

        listEl.innerHTML = sorted.map(u => {
            const uid = sanitize(u.user_id);
            const on = isOnline(u.updated_at);
            if(on) onCnt++;
            
            const init = getInitials(uid);
            const col = getColor(uid);
            const activeCls = state.activeUid === u.user_id ? 'active' : '';

            return `
            <div class="emp-card ${activeCls}" onclick="window._focusEmp('${uid}')">
                <div class="emp-info">
                    <div class="avatar" style="color:${col};background:${col}33">
                        ${init}
                        <div class="status-dot ${on ? 'on' : 'off'}"></div>
                    </div>
                    <div class="emp-details">
                        <h3>${uid}</h3>
                        <p>${on ? '<span style="color:var(--success)">Online</span>' : 'Offline'} • ${timeAgo(u.updated_at)}</p>
                    </div>
                </div>
            </div>`;
        }).join('');

        if (sorted.length === 0) {
            listEl.innerHTML = `<div style="padding: 2rem; text-align: center; color: var(--text-muted); font-size: 0.85rem;">No employees found</div>`;
        }

        // Update stats
        document.getElementById('cntOn').textContent = onCnt;
        document.getElementById('cntOff').textContent = state.users.size - onCnt;
        document.getElementById('cntTot').textContent = state.users.size;
    }

    function createPopupHtml(u) {
        const uid = sanitize(u.user_id);
        const on = isOnline(u.updated_at);
        return `
            <div class="pp-title">${uid}</div>
            <div class="pp-row"><span class="pp-k">Status</span><span class="pp-v" style="color:${on ? 'var(--success)' : 'var(--danger)'}">${on ? 'Online' : 'Offline'}</span></div>
            <div class="pp-row"><span class="pp-k">Last seen</span><span class="pp-v">${timeAgo(u.updated_at)}</span></div>
            <div class="pp-row"><span class="pp-k">Coords</span><span class="pp-v" style="font-family:monospace; font-size:0.8rem;">${Number(u.lat).toFixed(5)}, ${Number(u.lng).toFixed(5)}</span></div>
        `;
    }

    function updateMapMarker(u) {
        const uid = u.user_id;
        const latlng = [u.lat, u.lng];
        const on = isOnline(u.updated_at);
        
        const icon = L.divIcon({
            className: '',
            iconAnchor: [16, 32],
            popupAnchor: [0, -36],
            html: `<div class="custom-marker ${on ? 'online' : 'offline'}"><div class="marker-inner"></div></div>`
        });

        if (state.markers.has(uid)) {
            const m = state.markers.get(uid);
            m.setLatLng(latlng);
            m.setIcon(icon);
            // Only update popup content if it's open to prevent flickering
            if (m.isPopupOpen()) {
                m.setPopupContent(createPopupHtml(u));
            } else {
                m.bindPopup(createPopupHtml(u));
            }
        } else {
            const m = L.marker(latlng, { icon }).addTo(map);
            m.bindPopup(createPopupHtml(u));
            state.markers.set(uid, m);
        }
    }

    function updatePolyline(uid) {
        const path = state.history.get(uid);
        if(!path || path.length < 2) return;
        
        if (state.lines.has(uid)) {
            state.lines.get(uid).setLatLngs(path);
        } else {
            const line = L.polyline(path, { color: getColor(uid), weight: 3, opacity: 0.6, dashArray: '5, 5' }).addTo(map);
            state.lines.set(uid, line);
        }
    }

    function processLocationRecord(rec) {
        if (!rec || !rec.user_id) return;
        
        state.users.set(rec.user_id, rec);
        updateMapMarker(rec);
        
        // Auto update history tail
        if(!state.history.has(rec.user_id)) state.history.set(rec.user_id, []);
        const hist = state.history.get(rec.user_id);
        const pt = [rec.lat, rec.lng];
        
        // Add if changed (filter tiny noisy float changes)
        if(hist.length === 0 || Math.abs(hist[hist.length-1][0] - pt[0]) > 0.00001 || Math.abs(hist[hist.length-1][1] - pt[1]) > 0.00001) {
            hist.push(pt);
            if(hist.length > 200) hist.shift(); // Keep last 200 pts
            updatePolyline(rec.user_id);
        }
        
        renderSidebar();
    }

    window._focusEmp = (uid) => {
        state.activeUid = uid;
        const u = state.users.get(uid);
        if (u) {
            map.flyTo([u.lat, u.lng], 16, { animate: true, duration: 0.8 });
            if(state.markers.has(uid)) state.markers.get(uid).openPopup();
        }
        renderSidebar();
    };

    // =========================================================
    // DATA FETCHING & SYNC
    // =========================================================
    async function initialLoad() {
        try {
            // Load latest locations
            const { data: locs, error: e1 } = await DB.from('locations').select('*');
            if(!e1 && locs) {
                locs.forEach(processLocationRecord);
                if(locs.length > 0) {
                    const bounds = L.latLngBounds(locs.map(l => [l.lat, l.lng]));
                    map.fitBounds(bounds, { padding: [50, 50], maxZoom: 15 });
                }
            }

            // Load quick history trail
            const { data: hist, error: e2 } = await DB.from('location_history')
                .select('user_id, lat, lng')
                .order('created_at', { ascending: true }) // Older to newer
                .limit(800); // Prevent massive payloads
                
            if(!e2 && hist) {
                hist.forEach(h => {
                    if(!state.history.has(h.user_id)) state.history.set(h.user_id, []);
                    state.history.get(h.user_id).push([h.lat, h.lng]);
                });
                state.history.forEach((pts, uid) => updatePolyline(uid));
            }
        } catch(e) { console.error("Load failed", e); }
    }

    // Backup polling loop
    async function poll() {
        try {
            const { data } = await DB.from('locations').select('*');
            if(data) data.forEach(rec => {
                const ext = state.users.get(rec.user_id);
                if(!ext || parseDate(rec.updated_at) > parseDate(ext.updated_at)) {
                    processLocationRecord(rec);
                }
            });
        } catch (err) {
            console.warn('[Poll Error]', err);
        }
    }

    // Initialize
    document.getElementById('searchInput').addEventListener('input', renderSidebar);
    
    initialLoad().then(() => {
        // Subscribe to real-time events immediately after load
        DB.channel('public-locations')
          .on('postgres_changes', { event: '*', schema: 'public', table: 'locations' }, p => {
              if (p.new) processLocationRecord(p.new);
          })
          .subscribe();
          
        DB.channel('public-location-history')
          .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'location_history' }, p => {
              if(p.new && p.new.user_id) {
                  const uid = p.new.user_id;
                  if(!state.history.has(uid)) state.history.set(uid, []);
                  const pt = [p.new.lat, p.new.lng];
                  const hist = state.history.get(uid);
                  if(hist.length === 0 || Math.abs(hist[hist.length-1][0] - pt[0]) > 0.00001 || Math.abs(hist[hist.length-1][1] - pt[1]) > 0.00001) {
                      hist.push(pt);
                      if (hist.length > 200) hist.shift();
                      updatePolyline(uid);
                  }
              }
          })
          .subscribe();
          
        setInterval(poll, CONFIG.POLL_FALLBACK_MS);
        setInterval(renderSidebar, 2000); // UI heartbeat refresher to update timestamps and online/offline statuses
    });

})();
