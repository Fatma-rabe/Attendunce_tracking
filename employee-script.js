window._supabaseLib = window.supabase;
(function() {
    'use strict';

    // =========================================================
    // 1. CONFIGURATION
    // =========================================================
    const CONFIG = {
        SUPABASE_URL: 'https://dkxbsedkqvdyzoaturhu.supabase.co',
        SUPABASE_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRreGJzZWRrcXZkeXpvYXR1cmh1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU2NDk2MTMsImV4cCI6MjA5MTIyNTYxM30.JLo059VvcrlXaiOnFmrfshLgnUfQdjwjjdEJkgPOd9M',
        UPDATE_INTERVAL: 8000,     // 8 seconds between pings
        NOISE_FILTER_METERS: 2,    // Ignore movements smaller than 2m
        STALE_PING_SEC: 15         // Mark offline if >15s old
    };

    // =========================================================
    // 2. STATE MANAGEMENT
    // =========================================================
    const state = {
        isTracking: false,
        timerLoc: null,
        timerUi: null,
        lastTs: null,
        lastLat: null,
        lastLng: null,
        userId: '',
        db: null
    };

    // =========================================================
    // 3. UI CONTROLLERS
    // =========================================================
    const DOM = {
        uid: document.getElementById('uid'),
        btnStart: document.getElementById('btnStart'),
        btnStop: document.getElementById('btnStop'),
        panel: document.getElementById('statusPanel'),
        badge: document.getElementById('badge'),
        lblUid: document.getElementById('lblUid'),
        lblPing: document.getElementById('lblPing'),
        lblAcc: document.getElementById('lblAcc'),
        alert: document.getElementById('alertBox')
    };

    const UI = {
        showMessage: (msg, isError) => {
            DOM.alert.className = `msg show ${isError ? 'error' : 'success'}`;
            DOM.alert.textContent = msg;
            if(!isError) setTimeout(() => DOM.alert.classList.remove('show'), 4000);
        },
        hideMessage: () => DOM.alert.classList.remove('show'),
        setOnline: () => {
            DOM.badge.className = 'badge badge-online';
            DOM.badge.innerHTML = '<div class="pulse"></div> Online';
        },
        setOffline: () => {
            DOM.badge.className = 'badge badge-offline';
            DOM.badge.textContent = 'Offline';
            DOM.lblPing.textContent = '—';
            DOM.lblAcc.textContent = '—';
        },
        sanitize: (str) => {
            const div = document.createElement('div');
            div.textContent = str;
            return div.innerHTML;
        }
    };

    // =========================================================
    // 4. UTILITIES & MATH
    // =========================================================
    // Calculate distance between coords in meters (Haversine)
    function calcDistance(lat1, lon1, lat2, lon2) {
        if(!lat1 || !lon1) return Infinity;
        const R = 6371e3;
        const p1 = lat1 * Math.PI/180, p2 = lat2 * Math.PI/180;
        const dp = (lat2-lat1) * Math.PI/180, dl = (lon2-lon1) * Math.PI/180;
        const a = Math.sin(dp/2)**2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl/2)**2;
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    }

    const getPos = () => new Promise((res, rej) => navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }));

    // =========================================================
    // 5. SERVICES (SUPABASE)
    // =========================================================
    async function initDB() {
        if(!state.db && window._supabaseLib) {
            state.db = window._supabaseLib.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_KEY);
        }
        return !!state.db;
    }

    async function pushLocation(lat, lng, acc) {
        if (!await initDB()) return false;
        
        // Noise filter (prevent jumping if moving < NOISE_FILTER_METERS)
        const dist = calcDistance(state.lastLat, state.lastLng, lat, lng);
        if (state.lastLat && dist < CONFIG.NOISE_FILTER_METERS) {
            // Still consider it a valid ping update for heartbeat
            lat = state.lastLat; 
            lng = state.lastLng;
        } else {
            state.lastLat = lat;
            state.lastLng = lng;
        }

        const ts = new Date().toISOString();
        try {
            // 1. Update latest loc
            const { error: e1 } = await state.db.from('locations').upsert(
                { user_id: state.userId, lat, lng, updated_at: ts },
                { onConflict: 'user_id' }
            );
            if(e1) throw e1;

            // 2. History insert (async detach)
            state.db.from('location_history').insert({ user_id: state.userId, lat, lng, created_at: ts }).then();

            state.lastTs = Date.now();
            DOM.lblAcc.textContent = `±${Math.round(acc)}m`;
            UI.hideMessage();
            return true;
        } catch (err) {
            console.error('[TrackHQ] Sync Error:', err);
            UI.showMessage('Network degraded. Retrying safely...', true);
            return false;
        }
    }

    // =========================================================
    // 6. CORE LOGIC
    // =========================================================
    function tickUI() {
        if(!state.lastTs) return;
        const sec = Math.floor((Date.now() - state.lastTs) / 1000);
        DOM.lblPing.textContent = sec < 3 ? 'Just now' : `${sec}s ago`;
        
        if (sec > CONFIG.STALE_PING_SEC) {
            UI.setOffline();
        } else if (DOM.badge.textContent.includes('Offline')) {
            UI.setOnline();
        }
    }

    async function doPing() {
        try {
            const pos = await getPos();
            await pushLocation(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy);
        } catch (e) {
            console.warn('[TrackHQ] Geo fetch issue:', e.message);
        }
    }

    async function start() {
        const inputId = DOM.uid.value.trim();
        // Validation
        if (!/^[a-zA-Z0-9-_]{3,20}$/.test(inputId)) {
            return UI.showMessage('Invalid ID (use 3-20 letters/numbers/-/_)', true);
        }
        if(!navigator.geolocation) return UI.showMessage('GPS not supported by device', true);

        UI.showMessage('Securing line & finding GPS...', false);
        try {
            await getPos(); // Test permission explicitly
            
            state.userId = inputId;
            state.isTracking = true;
            state.lastTs = null;
            
            DOM.uid.disabled = true;
            DOM.btnStart.style.display = 'none';
            DOM.btnStop.style.display = 'flex';
            DOM.panel.classList.add('visible');
            DOM.lblUid.innerHTML = UI.sanitize(inputId);
            
            UI.setOnline();
            
            await doPing(); // First ping
            
            // Scheduling
            if(state.timerLoc) clearInterval(state.timerLoc);
            if(state.timerUi) clearInterval(state.timerUi);
            
            state.timerLoc = setInterval(doPing, CONFIG.UPDATE_INTERVAL);
            state.timerUi = setInterval(tickUI, 1000);

        } catch (err) {
            UI.showMessage(err.code === 1 ? 'Location permission denied' : 'Could not lock GPS signal', true);
        }
    }

    function stop() {
        if(!state.isTracking) return;
        
        clearInterval(state.timerLoc);
        clearInterval(state.timerUi);
        state.timerLoc = null;
        state.timerUi = null;
        state.isTracking = false;
        
        DOM.uid.disabled = false;
        DOM.btnStart.style.display = 'flex';
        DOM.btnStop.style.display = 'none';
        
        UI.setOffline();
        UI.showMessage('Tracking safely terminated.', false);
    }

    // =========================================================
    // 7. EVENT LISTENERS
    // =========================================================
    DOM.btnStart.addEventListener('click', start);
    DOM.btnStop.addEventListener('click', stop);
    DOM.uid.addEventListener('keypress', e => { if(e.key === 'Enter') start(); });
    
    // Auto-fill UID from login session
    const savedUid = localStorage.getItem('user_id');
    if (savedUid) {
        DOM.uid.value = savedUid;
        DOM.uid.disabled = true; // Securely bound to session
    }

    // Auto-stop on unload to prevent zombie processes
    window.addEventListener('beforeunload', () => { if(state.isTracking) stop(); });

})();
