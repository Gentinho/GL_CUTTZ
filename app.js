/* ═══════════════════════════════════════════════════
   GL_CUTTZ – app.js  (Firebase Firestore Edition)
═══════════════════════════════════════════════════ */

'use strict';

// ─── Firebase (CDN ESM) ─────────────────────────────
import { initializeApp }
  from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import {
  getFirestore, collection,
  addDoc, updateDoc, deleteDoc, doc,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey:            "AIzaSyCZJzmKQX82vx2pxZCuO3amLRrpscOMXmE",
  authDomain:        "gl-cuttz.firebaseapp.com",
  projectId:         "gl-cuttz",
  storageBucket:     "gl-cuttz.firebasestorage.app",
  messagingSenderId: "102225512964",
  appId:             "1:102225512964:web:d5a73a977a84e46b398351"
};

const fbApp = initializeApp(firebaseConfig);
const db    = getFirestore(fbApp);

const COL = {
  clients:      () => collection(db, 'clients'),
  appointments: () => collection(db, 'appointments'),
  requests:     () => collection(db, 'requests'),
  groups:       () => collection(db, 'groups'),
};

// ─── App State ──────────────────────────────────────
const State = {
  adminPw:        'GL2025',
  mode:           null,
  clientName:     null,
  clientGroup:    null,
  adminCalDate:   new Date(),
  clientCalDate:  new Date(),
  selectedDay:    null,
  pendingApptDay: null,
  clients:        [],
  appointments:   [],
  requests:       [],
  groups:         [],
};

// ─── Firestore Live Listeners ────────────────────────
let _unsubs = [];

function startListeners() {
  _unsubs.forEach(u => u());
  _unsubs = [];

  _unsubs.push(onSnapshot(COL.clients(), snap => {
    State.clients = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    if (State.mode === 'admin') { App.renderClients(); App.refreshStats(); }
  }));

  _unsubs.push(onSnapshot(COL.appointments(), snap => {
    State.appointments = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    if (State.mode === 'admin') {
      App.refreshStats();
      App.renderRecentPayments();
      App.renderAdminCal();
      if (State.selectedDay) App.showDayDetail(State.selectedDay);
    }
  }));

  _unsubs.push(onSnapshot(COL.requests(), snap => {
    State.requests = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    if (State.mode === 'admin') { App.renderRequests(); App.refreshStats(); App.renderAdminCal(); }
    if (State.mode === 'client') App.renderClientCal();
  }));

  _unsubs.push(onSnapshot(COL.groups(), snap => {
    State.groups = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    if (State.mode === 'admin') App.renderGroups();
  }));
}

function stopListeners() { _unsubs.forEach(u => u()); _unsubs = []; }

// ─── Util ────────────────────────────────────────────
const MONTHS_DE = ['Januar','Februar','März','April','Mai','Juni',
                   'Juli','August','September','Oktober','November','Dezember'];

function dateKey(y, m, d) {
  return `${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
}
function genCode() { return Math.random().toString(36).substring(2,8).toUpperCase(); }
function initials(name) { return name.split(' ').map(p=>p[0]||'').join('').substring(0,2).toUpperCase(); }

let _toastTimer = null;
function toast(msg, duration = 2800) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => el.classList.add('hidden'), duration);
}
function show(id)  { document.getElementById(id).classList.remove('hidden'); }
function hide(id)  { document.getElementById(id).classList.add('hidden'); }
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.add('hidden'));
  document.getElementById(id).classList.remove('hidden');
}

// ─── Main App ────────────────────────────────────────
const App = {

  /* ── AUTH ─────────────────────────────────────── */

  showLogin() {
    document.getElementById('login-error').classList.add('hidden');
    document.getElementById('admin-pw').value = '';
    show('modal-login');
    setTimeout(() => document.getElementById('admin-pw').focus(), 150);
  },

  doAdminLogin() {
    if (document.getElementById('admin-pw').value === State.adminPw) {
      hide('modal-login');
      State.mode = 'admin';
      showScreen('screen-admin');
      startListeners();
      App.refreshAdmin();
    } else {
      show('login-error');
    }
  },

  showGroupJoin() {
    document.getElementById('join-name').value = '';
    document.getElementById('join-code').value = '';
    document.getElementById('join-error').classList.add('hidden');
    show('modal-join');
    setTimeout(() => document.getElementById('join-name').focus(), 150);
  },

  async doJoinGroup() {
    const name = document.getElementById('join-name').value.trim();
    const code = document.getElementById('join-code').value.trim().toUpperCase().replace(/\s+/g,'');
    if (!name) { toast('Bitte Name eingeben'); return; }

    // Find group in Firestore
    const group = State.groups.find(g => g.code === code);
    if (!group) {
      // Groups might not be loaded yet – fetch once
      const { getDocs } = await import("https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js");
      const snap = await getDocs(COL.groups());
      const all  = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      State.groups = all;
      const found = all.find(g => g.code === code);
      if (!found) { show('join-error'); return; }
    }

    const grp = State.groups.find(g => g.code === code);
    if (!grp) { show('join-error'); return; }

    // Add member
    if (!grp.members) grp.members = [];
    if (!grp.members.includes(name)) {
      grp.members.push(name);
      await updateDoc(doc(db, 'groups', grp.id), { members: grp.members });
    }

    hide('modal-join');
    State.mode = 'client';
    State.clientName  = name;
    State.clientGroup = grp.code;
    document.getElementById('client-name-label').textContent = name;
    showScreen('screen-client');
    startListeners();
    App.renderClientCal();
  },

  logout() {
    stopListeners();
    State.mode = null;
    showScreen('screen-splash');
  },

  logoutClient() {
    stopListeners();
    State.mode = null;
    State.clientName  = null;
    State.clientGroup = null;
    showScreen('screen-splash');
  },

  /* ── MODALS ───────────────────────────────────── */

  closeModal(id) { hide(id); },

  openAddClient(clientId = null) {
    document.getElementById('client-modal-title').textContent =
      clientId ? 'Kunde bearbeiten' : 'Kunde hinzufügen';
    document.getElementById('edit-client-id').value = clientId || '';
    document.getElementById('client-name').value  = '';
    document.getElementById('client-phone').value = '';
    document.getElementById('client-note').value  = '';
    if (clientId) {
      const c = State.clients.find(x => x.id === clientId);
      if (c) {
        document.getElementById('client-name').value  = c.name;
        document.getElementById('client-phone').value = c.phone || '';
        document.getElementById('client-note').value  = c.note  || '';
      }
    }
    show('modal-add-client');
  },

  async saveClient() {
    const id    = document.getElementById('edit-client-id').value;
    const name  = document.getElementById('client-name').value.trim();
    const phone = document.getElementById('client-phone').value.trim();
    const note  = document.getElementById('client-note').value.trim();
    if (!name) { toast('Name ist Pflichtfeld'); return; }
    if (id) {
      await updateDoc(doc(db, 'clients', id), { name, phone, note });
    } else {
      await addDoc(COL.clients(), { name, phone, note, created: Date.now() });
    }
    hide('modal-add-client');
    toast(id ? 'Kunde aktualisiert ✓' : 'Kunde hinzugefügt ✓');
  },

  async deleteClient(id) {
    if (!confirm('Kunde wirklich löschen?')) return;
    await deleteDoc(doc(db, 'clients', id));
    toast('Kunde gelöscht');
  },

  openAddAppointment() {
    const sel = document.getElementById('appt-client');
    sel.innerHTML = State.clients.length
      ? State.clients.map(c => `<option value="${c.id}">${c.name}</option>`).join('')
      : '<option value="">– Kein Kunde –</option>';
    document.getElementById('appt-amount').value = '';
    document.getElementById('appt-note').value   = '';
    document.getElementById('appt-time').value   = '10:00';
    show('modal-add-appt');
  },

  async saveAppointment() {
    const clientId = document.getElementById('appt-client').value;
    const time     = document.getElementById('appt-time').value;
    const amount   = parseFloat(document.getElementById('appt-amount').value) || 0;
    const note     = document.getElementById('appt-note').value.trim();
    const day      = State.selectedDay;
    if (!day) { toast('Kein Tag ausgewählt'); return; }
    const client = State.clients.find(c => c.id === clientId);
    await addDoc(COL.appointments(), {
      day, clientId, clientName: client ? client.name : 'Unbekannt',
      time, amount, note, ts: Date.now()
    });
    hide('modal-add-appt');
    toast('Termin eingetragen ✓');
  },

  /* ── ADMIN MAIN ───────────────────────────────── */

  refreshAdmin() {
    App.refreshStats();
    App.renderRequests();
    App.renderRecentPayments();
    App.renderAdminCal();
    App.renderClients();
    App.renderGroups();
    document.getElementById('dash-month-label').textContent =
      MONTHS_DE[new Date().getMonth()] + ' ' + new Date().getFullYear();
  },

  refreshStats() {
    const now = new Date();
    const y = now.getFullYear(), m = now.getMonth();
    const appts = State.appointments.filter(a => {
      const [ay, am] = a.day.split('-').map(Number);
      return ay === y && (am - 1) === m;
    });
    const revenue = appts.reduce((s, a) => s + (a.amount || 0), 0);
    document.getElementById('stat-revenue').textContent  = 'CHF ' + revenue.toFixed(0);
    document.getElementById('stat-cuts').textContent     = appts.length;
    document.getElementById('stat-requests').textContent = State.requests.filter(r => r.status === 'pending').length;
    document.getElementById('stat-clients').textContent  = State.clients.length;
  },

  renderRequests() {
    const reqs = State.requests.filter(r => r.status === 'pending');
    const el   = document.getElementById('requests-list');
    if (!reqs.length) { el.innerHTML = '<p class="empty-hint">Keine offenen Anfragen</p>'; return; }
    el.innerHTML = reqs.map(r => `
      <div class="request-card">
        <div class="request-info">
          <div class="request-name">🗓 ${r.clientName}</div>
          <div class="request-meta">${r.day} · ${r.time} Uhr${r.note ? ' · '+r.note : ''}</div>
        </div>
        <div class="request-actions">
          <button class="btn-success" onclick="App.acceptRequest('${r.id}')">✓</button>
          <button class="btn-danger"  onclick="App.declineRequest('${r.id}')">✕</button>
        </div>
      </div>`).join('');
  },

  async acceptRequest(id) {
    const req = State.requests.find(r => r.id === id);
    if (!req) return;
    await updateDoc(doc(db, 'requests', id), { status: 'accepted' });
    await addDoc(COL.appointments(), {
      day: req.day, clientId: req.clientId || '',
      clientName: req.clientName, time: req.time,
      amount: 0, note: req.note || '', ts: Date.now()
    });
    toast('Termin bestätigt ✓');
  },

  async declineRequest(id) {
    await updateDoc(doc(db, 'requests', id), { status: 'declined' });
    toast('Anfrage abgelehnt');
  },

  renderRecentPayments() {
    const appts = [...State.appointments]
      .filter(a => a.amount > 0)
      .sort((a, b) => b.ts - a.ts)
      .slice(0, 8);
    const el = document.getElementById('recent-payments');
    if (!appts.length) { el.innerHTML = '<p class="empty-hint">Noch keine Einnahmen erfasst</p>'; return; }
    el.innerHTML = appts.map(a => `
      <div class="payment-row">
        <div>
          <div class="payment-name">${a.clientName}</div>
          <div class="payment-meta">${a.day} · ${a.time} Uhr${a.note ? ' · '+a.note : ''}</div>
        </div>
        <div class="payment-amount">CHF ${a.amount}</div>
      </div>`).join('');
  },

  /* ── ADMIN CALENDAR ───────────────────────────── */

  calPrev() {
    State.adminCalDate = new Date(State.adminCalDate.getFullYear(), State.adminCalDate.getMonth()-1, 1);
    State.selectedDay  = null; hide('day-detail'); App.renderAdminCal();
  },
  calNext() {
    State.adminCalDate = new Date(State.adminCalDate.getFullYear(), State.adminCalDate.getMonth()+1, 1);
    State.selectedDay  = null; hide('day-detail'); App.renderAdminCal();
  },

  renderAdminCal() {
    const date = State.adminCalDate;
    const y = date.getFullYear(), m = date.getMonth();
    document.getElementById('admin-cal-label').textContent = MONTHS_DE[m] + ' ' + y;
    const today = dateKey(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());
    const grid  = document.getElementById('admin-cal-grid');
    grid.innerHTML = App._buildCalHTML(y, m, today, dk => {
      const hasAppt = State.appointments.some(a => a.day === dk);
      const hasReq  = State.requests.some(r => r.day === dk && r.status === 'pending');
      let cls = '';
      if (dk === State.selectedDay) cls = 'selected';
      else if (hasReq)  cls = 'has-request';
      else if (hasAppt) cls = 'has-appt';
      const dot = (hasAppt || hasReq) && dk !== State.selectedDay ? '<span class="dot"></span>' : '';
      return { cls, dot };
    });
    grid.querySelectorAll('.cal-day:not(.empty)').forEach(el => {
      el.addEventListener('click', () => {
        State.selectedDay = el.dataset.key;
        App.renderAdminCal();
        App.showDayDetail(el.dataset.key);
      });
    });
  },

  showDayDetail(dk) {
    const [y, m, d] = dk.split('-').map(Number);
    document.getElementById('day-detail-title').textContent =
      `${d}. ${MONTHS_DE[m-1]} ${y}`;
    const appts = [...State.appointments]
      .filter(a => a.day === dk)
      .sort((a,b) => a.time.localeCompare(b.time));
    const list = document.getElementById('day-appointments');
    list.innerHTML = appts.length
      ? appts.map(a => `
          <div class="appt-row">
            <div class="appt-info">
              <span class="appt-time">${a.time}</span>${a.clientName}
              ${a.note ? `<span style="color:var(--gray-lt);font-size:.78rem"> · ${a.note}</span>` : ''}
            </div>
            <div style="display:flex;align-items:center;gap:.5rem">
              ${a.amount > 0 ? `<span class="appt-amount">CHF ${a.amount}</span>` : ''}
              <button class="btn-danger" onclick="App.deleteAppt('${a.id}','${dk}')">✕</button>
            </div>
          </div>`).join('')
      : '<p class="empty-hint">Keine Termine</p>';
    show('day-detail');
  },

  async deleteAppt(id, dk) {
    await deleteDoc(doc(db, 'appointments', id));
    toast('Termin gelöscht');
  },

  /* ── CLIENTS ──────────────────────────────────── */

  renderClients(filter = '') {
    let clients = filter
      ? State.clients.filter(c => c.name.toLowerCase().includes(filter.toLowerCase()))
      : State.clients;
    const el = document.getElementById('clients-list');
    if (!clients.length) { el.innerHTML = '<p class="empty-hint">Noch keine Kunden erfasst</p>'; return; }
    el.innerHTML = clients.map(c => {
      const total = State.appointments.filter(a => a.clientId === c.id).reduce((s,a)=>s+(a.amount||0),0);
      const count = State.appointments.filter(a => a.clientId === c.id).length;
      return `
        <div class="client-card">
          <div class="client-avatar">${initials(c.name)}</div>
          <div class="client-info">
            <div class="client-cname">${c.name}</div>
            <div class="client-cmeta">
              ${c.phone||''}${c.phone&&c.note?' · ':''}${c.note||''}
              ${count ? ` · ${count} Schnitt${count!==1?'e':''}` : ''}
            </div>
          </div>
          ${total > 0 ? `<div class="client-ctotal">CHF ${total}</div>` : ''}
          <div class="client-actions">
            <button class="icon-btn" onclick="App.openAddClient('${c.id}')">✏️</button>
            <button class="icon-btn" onclick="App.deleteClient('${c.id}')">🗑</button>
          </div>
        </div>`;
    }).join('');
  },

  filterClients() {
    App.renderClients(document.getElementById('client-search').value);
  },

  /* ── GROUPS ───────────────────────────────────── */

  async createGroup() {
    const name = prompt('Gruppenname:');
    if (!name) return;
    const code = genCode();
    await addDoc(COL.groups(), { name, code, members: [], created: Date.now() });
    toast(`Gruppe "${name}" erstellt · Code: ${code}`);
  },

  renderGroups() {
    const el = document.getElementById('groups-list');
    if (!State.groups.length) {
      el.innerHTML = '<p class="empty-hint">Noch keine Gruppen. Erstelle eine, damit Kunden beitreten können.</p>';
      return;
    }
    el.innerHTML = State.groups.map(g => `
      <div class="group-card">
        <div class="group-name">${g.name}</div>
        <div class="group-code">${g.code}</div>
        <div class="group-members">
          👥 ${(g.members||[]).length} Mitglied${(g.members||[]).length!==1?'er':''}
          ${(g.members||[]).length ? ': ' + g.members.join(', ') : ''}
        </div>
        <div class="group-hint">Diesen Code an deine Kunden weitergeben</div>
        <div style="margin-top:.75rem;display:flex;gap:.5rem">
          <button class="btn-secondary" style="font-size:.8rem;padding:.5rem .8rem" onclick="App.copyCode('${g.code}')">📋 Code kopieren</button>
          <button class="btn-danger" onclick="App.deleteGroup('${g.id}')">Löschen</button>
        </div>
      </div>`).join('');
  },

  copyCode(code) {
    navigator.clipboard.writeText(code).catch(()=>{});
    toast(`Code ${code} kopiert ✓`);
  },

  async deleteGroup(id) {
    if (!confirm('Gruppe wirklich löschen?')) return;
    await deleteDoc(doc(db, 'groups', id));
    toast('Gruppe gelöscht');
  },

  /* ── CLIENT CALENDAR ──────────────────────────── */

  clientCalPrev() {
    State.clientCalDate = new Date(State.clientCalDate.getFullYear(), State.clientCalDate.getMonth()-1, 1);
    App.renderClientCal();
  },
  clientCalNext() {
    State.clientCalDate = new Date(State.clientCalDate.getFullYear(), State.clientCalDate.getMonth()+1, 1);
    App.renderClientCal();
  },

  renderClientCal() {
    const date = State.clientCalDate;
    const y = date.getFullYear(), m = date.getMonth();
    document.getElementById('client-cal-label').textContent = MONTHS_DE[m] + ' ' + y;
    const today    = new Date();
    const todayKey = dateKey(today.getFullYear(), today.getMonth(), today.getDate());
    const myReqs   = State.requests.filter(r => r.clientName === State.clientName);
    const grid     = document.getElementById('client-cal-grid');
    grid.innerHTML = App._buildCalHTML(y, m, todayKey, dk => {
      if (dk < todayKey) return { cls: 'empty', dot: '' };
      const booked  = State.appointments.some(a => a.day === dk);
      const pending = myReqs.some(r => r.day === dk && r.status === 'pending');
      const mine    = myReqs.some(r => r.day === dk && r.status === 'accepted');
      let cls = 'day-free';
      if (booked || mine) cls = 'day-booked';
      else if (pending)   cls = 'day-pending';
      return { cls, dot: '' };
    });
    grid.querySelectorAll('.cal-day:not(.empty):not(.day-booked):not(.day-pending)').forEach(el => {
      el.addEventListener('click', () => {
        State.pendingApptDay = el.dataset.key;
        App.openBookingModal(el.dataset.key);
      });
    });
  },

  openBookingModal(dk) {
    const [y, m, d] = dk.split('-').map(Number);
    document.getElementById('book-date-label').textContent = `📅 ${d}. ${MONTHS_DE[m-1]} ${y}`;
    document.getElementById('book-time').value = '10:00';
    document.getElementById('book-note').value = '';
    show('modal-book');
  },

  async sendBookingRequest() {
    const dk   = State.pendingApptDay;
    const time = document.getElementById('book-time').value;
    const note = document.getElementById('book-note').value.trim();
    if (!dk) { toast('Fehler: kein Tag ausgewählt'); return; }
    await addDoc(COL.requests(), {
      day: dk, time, note,
      clientName: State.clientName,
      clientId: '', status: 'pending', ts: Date.now()
    });
    hide('modal-book');
    toast('Anfrage gesendet ✓ Dein Barber wird bestätigen.');
  },

  /* ── TAB SWITCHING ────────────────────────────── */

  switchTab(btn) {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.tab).classList.add('active');
  },

  /* ── CALENDAR HTML BUILDER ────────────────────── */

  _buildCalHTML(y, m, todayKey, dayFn) {
    const firstDay    = new Date(y, m, 1).getDay();
    const offset      = firstDay === 0 ? 6 : firstDay - 1;
    const daysInMonth = new Date(y, m+1, 0).getDate();
    let html = '';
    for (let i = 0; i < offset; i++) html += '<div class="cal-day empty"></div>';
    for (let d = 1; d <= daysInMonth; d++) {
      const dk      = dateKey(y, m, d);
      const isToday = dk === todayKey;
      const { cls, dot } = dayFn(dk);
      html += `<div class="cal-day ${cls}${isToday?' today':''}" data-key="${dk}">
                 <span class="day-num">${d}</span>${dot}
               </div>`;
    }
    return html;
  }
};

/* ── Keyboard ───────────────────────────────────────── */
document.addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    const modal = document.querySelector('.modal:not(.hidden)');
    if (!modal) return;
    if (modal.id === 'modal-login')      App.doAdminLogin();
    if (modal.id === 'modal-join')       App.doJoinGroup();
    if (modal.id === 'modal-add-client') App.saveClient();
    if (modal.id === 'modal-add-appt')   App.saveAppointment();
    if (modal.id === 'modal-book')       App.sendBookingRequest();
  }
  if (e.key === 'Escape') {
    document.querySelectorAll('.modal:not(.hidden)').forEach(m => m.classList.add('hidden'));
  }
});

/* ── Service Worker ─────────────────────────────────── */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () =>
    navigator.serviceWorker.register('./sw.js').catch(e => console.warn('SW:', e))
  );
}

/* ── Expose globally ────────────────────────────────── */
window.App = App;

// Preload groups so join works even before admin logs in
import("https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js")
  .then(({ getDocs }) => getDocs(collection(db, 'groups')))
  .then(snap => { State.groups = snap.docs.map(d => ({ id: d.id, ...d.data() })); });
