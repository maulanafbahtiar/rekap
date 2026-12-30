// ===== ISI DUA BARIS INI =====
const API_URL = 'https://script.google.com/macros/s/AKfycbwJOnC-_sIkpqIhi-ydlm4oVPduxSCn12HrcEKl1NHu5xc1zTd6vYMzzaxVVR_MsJFf/exec';
const CLIENT_ID = '183583449572-2m7qcl79hmlcgadp57f8vppueabg0b6p.apps.googleusercontent.com';
// =============================
const SUMBER = ['Cash','Brimo','Jago','Gopay','ShopeePay','Mandiri'];
const NETRAL = ['Pemindahan Dana','Tarik Tunai','Top Up','Sisa Bulan Lalu'];
const $ = s => document.querySelector(s);
const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const set = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const rp = n => (n < 0 ? '-' : '') + 'Rp ' + Math.abs(Math.round(n)).toLocaleString('id-ID');
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const iso = d => new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const hari = (s, n) => { const d = new Date(s + 'T12:00'); d.setDate(d.getDate() + n); return iso(d); };
const today = () => { const t = iso(new Date()); return t < '2027-01-01' ? '2027-01-01' : t > '2027-12-31' ? '2027-12-31' : t; };
const uid = () => crypto.randomUUID();

let token = get('token', ''), data = get('data', {tx: [], pos: {out: [], in: []}}), queue = get('queue', []);
let tab = 'home', period = 'month', from = today(), to = today(), filter = {q: '', cat: '', date: ''};
let loading = false, chain = Promise.resolve();

function toast(m) { const t = $('#toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(t.h); t.h = setTimeout(() => t.style.display = 'none', 3500); }
async function api(body) {
  const r = await fetch(API_URL, {method: 'POST', headers: {'Content-Type': 'text/plain'}, body: JSON.stringify({token, ...body})});
  const j = await r.json();
  if (!j.ok) {
    if (j.error === 'SESI_HABIS') { token = ''; set('token', ''); loginView(); }
    const e = new Error(j.error); e.server = true; throw e;
  }
  return j;
}
// Semua permintaan antre berurutan supaya data tidak saling menimpa.
const antre = fn => chain = chain.then(fn).catch(e => toast(e.server ? e.message : 'Belum tersambung. Cek internet.'));

function sync() {
  antre(async () => {
    while (token && queue.some(x => !x.error)) {
      const job = queue.find(x => !x.error);
      try {
        const r = await api({action: 'add', uid: job.uid, tx: job.tx});
        data.tx.push(...r.tx); queue = queue.filter(x => x !== job);
        set('data', data); set('queue', queue); toast('Tersimpan di spreadsheet'); render();
      } catch (e) {
        if (!e.server || e.message === 'SESI_HABIS') throw e;
        job.error = e.message; set('queue', queue); render(); toast('Gagal: ' + e.message);
      }
    }
  });
}
function load() {
  sync();
  antre(async () => {
    if (!token) return;
    loading = true; render();
    try { const r = await api({action: 'load'}); data = {tx: r.tx, pos: r.pos}; set('data', data); }
    finally { loading = false; render(); }
  });
}
function kirim(tx) { queue.push({uid: uid(), tx}); set('queue', queue); $('#sheet').close(); render(); toast(navigator.onLine ? 'Dicatat, sedang dikirim' : 'Dicatat di HP, dikirim saat online'); sync(); }

function loginView() {
  $('#view').innerHTML = '<div class="empty"><p>Masuk dengan akun Google pemilik spreadsheet.</p><br><div id="g"></div></div>';
  const start = () => {
    if (!window.google) return setTimeout(start, 300);
    google.accounts.id.initialize({client_id: CLIENT_ID, callback: async res => {
      try { token = (await api({action: 'login', idToken: res.credential})).token; set('token', token); load(); }
      catch (e) { toast(e.message); }
    }});
    google.accounts.id.renderButton($('#g'), {size: 'large'});
  };
  start();
}

const semua = () => [...data.tx, ...queue.flatMap(j => j.tx.map(t => ({...t, pending: j.uid, error: j.error})))];
const sum = a => a.reduce((s, t) => s + t.amount, 0);
function rentang() {
  const t = today();
  if (period === 'day') return [t, t, hari(t, -1), hari(t, -1)];
  if (period === 'week') { const s = hari(t, -((new Date(t + 'T12:00').getDay() + 6) % 7)); return [s, hari(s, 6), hari(s, -7), hari(s, -1)]; }
  if (period === 'month') { const s = t.slice(0, 8) + '01', e = iso(new Date(+t.slice(0, 4), +t.slice(5, 7), 0, 12)), p = hari(s, -1); return [s, e, p.slice(0, 8) + '01', p]; }
  const n = Math.round((new Date(to) - new Date(from)) / 864e5) + 1;
  return [from, to, hari(from, -n), hari(from, -1)];
}
const antara = (a, b) => semua().filter(t => t.date >= a && t.date <= b && !NETRAL.includes(t.desc));
const chips = (list, val, attr) => '<div class="chips">' + list.map(([v, l]) => `<button type="button" ${attr}="${esc(v)}" class="${v === val ? 'on' : ''}">${esc(l)}</button>`).join('') + '</div>';

function perKategori(list, kind) {
  const a = list.filter(t => t.kind === kind), total = sum(a), g = {};
  a.forEach(t => { g[t.cat] ??= {n: 0, p: {}}; g[t.cat].n += t.amount; g[t.cat].p[t.desc] = (g[t.cat].p[t.desc] || 0) + t.amount; });
  if (!total) return '<p class="empty">Belum ada transaksi di periode ini.</p>';
  return Object.entries(g).sort((x, y) => y[1].n - x[1].n).map(([c, v]) => `<details><summary class="row"><span>${esc(c)} (${(v.n / total * 100).toFixed(1)}%)</span><b>${rp(v.n)}</b></summary>${Object.entries(v.p).map(([d, n]) => `<div class="row"><small>${esc(d)} (${(n / total * 100).toFixed(1)}%)</small><small>${rp(n)}</small></div>`).join('')}</details><div class="bar ${kind === 'out' ? 'o' : ''}" style="width:${v.n / total * 100}%"></div>`).join('');
}
function tren(list, a, b) {
  const bulanan = (new Date(b) - new Date(a)) / 864e5 > 62, g = {};
  list.forEach(t => { const k = bulanan ? t.date.slice(0, 7) : t.date; g[k] ??= {in: 0, out: 0}; g[k][t.kind] += t.amount; });
  const max = Math.max(1, ...Object.values(g).flatMap(v => [v.in, v.out]));
  return Object.keys(g).length ? '<div class="trend">' + Object.keys(g).sort().map(k => `<div title="Masuk ${rp(g[k].in)}, keluar ${rp(g[k].out)}"><i style="height:${g[k].in / max * 120}px"></i><i style="height:${g[k].out / max * 120}px"></i><span>${k.slice(bulanan ? 5 : 8)}</span></div>`).join('') + '</div><small>Hijau: pemasukan. Merah: pengeluaran.</small>' : '<p class="empty">Grafik muncul setelah ada transaksi.</p>';
}

function home() {
  const [a, b, pa, pb] = rentang(), l = antara(a, b), prev = antara(pa, pb);
  const out = l.filter(t => t.kind === 'out'), masuk = sum(l) - sum(out), keluar = sum(out);
  const lalu = sum(prev.filter(t => t.kind === 'out'));
  const akhir = b < today() ? b : today(), n = Math.max(1, Math.round((new Date(akhir) - new Date(a)) / 864e5) + 1);
  const g = {}; out.forEach(t => g[t.cat] = (g[t.cat] || 0) + t.amount);
  const top = Object.entries(g).sort((x, y) => y[1] - x[1])[0];
  return chips([['day','Hari ini'],['week','Minggu ini'],['month','Bulan ini'],['custom','Custom']], period, 'data-period')
    + (period === 'custom' ? `<input type="date" id="from" value="${from}" aria-label="Dari"><input type="date" id="to" value="${to}" aria-label="Sampai">` : '')
    + `<section class="saldo">Saldo bersih<b>${rp(masuk - keluar)}</b><div><span>Masuk<br>${rp(masuk)}</span><span>Keluar<br>${rp(keluar)}</span></div></section>
    <h2>Insight</h2>
    <div class="row"><span>Pengeluaran terbesar</span><b>${top ? esc(top[0]) + ', ' + rp(top[1]) : '-'}</b></div>
    <div class="row"><span>Rata-rata keluar per hari</span><b>${rp(keluar / n)}</b></div>
    <div class="row"><span>Dibanding periode lalu</span><b>${lalu ? (keluar >= lalu ? 'Naik ' : 'Turun ') + Math.abs((keluar - lalu) / lalu * 100).toFixed(0) + '%' : 'Belum ada data'}</b></div>
    <h2>Pemasukan vs pengeluaran</h2>${tren(l, a, b)}
    <h2>Pengeluaran per kategori</h2>${perKategori(l, 'out')}
    <h2>Pemasukan per kategori</h2>${perKategori(l, 'in')}`;
}

let shown = [];
function rows() {
  shown = semua().filter(t => (!filter.cat || t.cat === filter.cat) && (!filter.date || t.date === filter.date) && [t.desc, t.note, t.source].join(' ').toLowerCase().includes(filter.q.toLowerCase()))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.row || 999) - (a.row || 999));
  return shown.slice(0, 150).map((t, i) => `<div class="row" data-i="${i}" role="button" tabindex="0"><span>${esc(t.desc)}<br><small>${t.date}, ${esc(t.source)} ${esc(t.note)} ${t.error ? '(gagal: ' + esc(t.error) + ')' : t.pending ? '(menunggu)' : ''}</small></span><span class="${t.kind}">${t.kind === 'in' ? '+' : '-'} ${rp(t.amount)}</span></div>`).join('') || '<p class="empty">Tidak ada transaksi.</p>';
}
function history() {
  const cats = [...new Set(semua().map(t => t.cat))];
  return `<input id="q" placeholder="Cari transaksi" value="${esc(filter.q)}"><select id="cat"><option value="">Semua kategori</option>${cats.map(c => `<option ${c === filter.cat ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select><input type="date" id="fdate" value="${filter.date}" aria-label="Filter tanggal"><div id="list">${rows()}</div>`;
}
const options = (sel) => SUMBER.map(s => `<option ${s === sel ? 'selected' : ''}>${s}</option>`).join('');
function move() {
  return `<h2>Pindah dana antar sumber</h2><form id="mform">Dari<select id="a">${options('Brimo')}</select>Ke<select id="b">${options('Cash')}</select>Nominal<input id="mamt" inputmode="numeric" required>Tanggal<input type="date" id="mdate" value="${today()}" min="2027-01-01" max="2027-12-31" required><button class="primary">Pindahkan</button></form>`;
}
function render() {
  if (!token) return;
  $('#status').textContent = loading ? 'Memuat data dari spreadsheet…' : queue.length ? queue.length + ' catatan belum terkirim' : 'Tersinkron';
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  if (tab === 'move' && $('#mform')) return;
  if (tab === 'history' && $('#list')) { $('#list').innerHTML = rows(); return; }
  $('#view').innerHTML = {home, history, move}[tab]();
}

const angka = v => Number(String(v).replace(/\D/g, ''));
const format = el => el.value = angka(el.value) ? angka(el.value).toLocaleString('id-ID') : '';

function formTx(old) {
  if (!data.pos.out.length) return toast('Tunggu data pertama selesai dimuat');
  let kind = old?.kind || 'out', desc = old?.desc || '', source = old?.source || get('source', 'Cash');
  const d = $('#sheet');
  d.innerHTML = `<form id="f"><div id="k"></div><input id="amount" inputmode="numeric" placeholder="Rp 0" aria-label="Nominal" value="${old ? old.amount.toLocaleString('id-ID') : ''}"><div id="p"></div><div id="s"></div><input type="date" id="date" min="2027-01-01" max="2027-12-31" value="${old?.date || today()}" required><input id="note" placeholder="Catatan (opsional)" value="${esc(old?.note || '')}"><button class="primary">Simpan</button> <button type="button" id="close">Batal</button></form>`;
  const draw = () => {
    d.querySelector('#k').innerHTML = chips([['out','Pengeluaran'],['in','Pemasukan']], kind, 'data-k');
    d.querySelector('#p').innerHTML = chips(data.pos[kind].map(p => [p.desc, p.desc]), desc, 'data-p');
    d.querySelector('#s').innerHTML = chips(SUMBER.map(s => [s, s]), source, 'data-s');
  };
  draw();
  d.querySelector('form').onclick = e => {
    const x = e.target.dataset;
    if (x.k) { kind = x.k; desc = ''; }
    if (x.p) desc = x.p;
    if (x.s) source = x.s;
    if (x.k || x.p || x.s) draw();
    if (e.target.id === 'close') d.close();
  };
  d.querySelector('#amount').oninput = e => format(e.target);
  d.querySelector('form').onsubmit = e => {
    e.preventDefault();
    const amount = angka(d.querySelector('#amount').value), p = data.pos[kind].find(p => p.desc === desc);
    if (!amount) return toast('Isi nominal lebih dari 0');
    if (!p) return toast('Pilih pos dulu');
    const t = {kind, amount, desc, cat: p.cat, source, date: d.querySelector('#date').value, note: d.querySelector('#note').value.trim()};
    set('source', source);
    if (!old) return kirim([t]);
    d.close(); ubah({action: 'edit', old: [old], tx: [t]}, 'Perubahan tersimpan');
  };
  d.showModal();
  if (!old) d.querySelector('#amount').focus();
}
function ubah(body, pesan) {
  toast('Menyimpan…');
  const id = uid();
  antre(async () => {
    const r = await api({uid: id, ...body});
    const sama = (a, b) => a.sheet === b.sheet && a.kind === b.kind && a.row === b.row;
    data.tx = data.tx.filter(t => !body.old.some(o => sama(o, t))).concat(r.tx);
    set('data', data); render(); toast(pesan);
  });
}
function detail(t) {
  const d = $('#sheet'), pindah = NETRAL.includes(t.desc);
  d.innerHTML = `<h2>${esc(t.desc)}, ${rp(t.amount)}</h2><p>${t.date}, ${esc(t.source)}</p><br>${pindah || t.pending ? '' : '<button id="e">Edit</button> '}<button id="h" class="out">Hapus</button> <button id="c">Tutup</button>`;
  d.onclick = e => {
    if (e.target.id === 'c') d.close();
    if (e.target.id === 'e') { d.close(); formTx(t); }
    if (e.target.id !== 'h') return;
    if (e.target.textContent === 'Hapus') { e.target.textContent = 'Ya, hapus'; return; }
    d.close();
    if (t.pending) {
      if (!t.error) return toast('Masih dikirim. Coba lagi setelah terkirim.');
      queue = queue.filter(j => j.uid !== t.pending); set('queue', queue); return render();
    }
    const pair = t.desc === 'Pemindahan Dana' || t.desc === 'Tarik Tunai'
      ? data.tx.find(x => x.kind !== t.kind && x.desc === t.desc && x.date === t.date && x.amount === t.amount) : null;
    ubah({action: 'del', old: pair ? [t, pair] : [t]}, 'Transaksi dihapus');
  };
  d.showModal();
}

document.addEventListener('click', e => {
  if (!token || $('#sheet').contains(e.target)) return;
  const x = e.target.closest('[data-tab],[data-period],[data-i],#add');
  if (!x) return;
  if (x.id === 'add') { $('#sheet').onclick = null; return formTx(); }
  if (x.dataset.i) return detail(shown[x.dataset.i]);
  if (x.dataset.tab) { tab = x.dataset.tab; $('#view').innerHTML = ''; }
  if (x.dataset.period) period = x.dataset.period;
  render();
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.i) detail(shown[e.target.dataset.i]); });
document.addEventListener('input', e => {
  if (e.target.id === 'mamt') format(e.target);
  const k = {q: 'q', cat: 'cat', fdate: 'date'}[e.target.id];
  if (k) { filter[k] = e.target.value; $('#list').innerHTML = rows(); }
});
document.addEventListener('change', e => {
  if (e.target.id === 'from') from = e.target.value || from;
  else if (e.target.id === 'to') to = e.target.value || to;
  else return;
  if (to < from) to = from;
  render();
});
document.addEventListener('submit', e => {
  if (e.target.id !== 'mform') return;
  e.preventDefault();
  const a = $('#a').value, b = $('#b').value, amount = angka($('#mamt').value);
  if (a === b) return toast('Sumber asal dan tujuan harus berbeda');
  if (!amount) return toast('Isi nominal lebih dari 0');
  const t = {amount, date: $('#mdate').value, desc: b === 'Cash' ? 'Tarik Tunai' : 'Pemindahan Dana', cat: 'Balancing', note: a + ' ke ' + b};
  e.target.reset();
  kirim([{...t, kind: 'out', source: a}, {...t, kind: 'in', source: b}]);
});
addEventListener('online', sync);
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
if (token) { render(); load(); } else loginView();
