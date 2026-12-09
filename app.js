{
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const key = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const JOURS = ['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'];
const MOIS = ['janv.','févr.','mars','avr.','mai','juin','juil.','août','sept.','oct.','nov.','déc.'];

const cfg = window.FAMILLE_CONFIG || {};
const show = v => ['#vLogin','#vRefus','#vApp'].forEach(id => $(id).hidden = id !== v);
let toastT;
const toast = t => { const e = $('#toast'); e.textContent = t; e.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => e.hidden = true, 3500); };

if (!window.supabase || !cfg.supabaseUrl || cfg.supabaseUrl === 'A_REMPLIR') {
  $('#who').textContent = 'Configuration à terminer';
  show('#vLogin'); $('#bLogin').disabled = true;
  $('#loginMsg').textContent = "L'appli n'est pas encore reliée à sa base de données.";
} else {
const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey);
let recettes = new Map(), repas = new Map(), courses = new Map(), prenoms = {}, me = null, chan = null;
const monday = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
let wk = monday(new Date());
const days = () => [...Array(7)].map((_, i) => { const d = new Date(wk); d.setDate(d.getDate() + i); return d; });
const who = e => e ? (prenoms[(e || '').toLowerCase()] || '') : '';
const fail = (err, msg) => { console.error(err); toast(msg || "Ça n'a pas marché, réessaie."); };

/* ---------- rendu ---------- */
function renderWeek() {
  const ds = days(), end = ds[6], today = key(new Date());
  $('#wkTitle').textContent = `Du ${ds[0].getDate()} ${MOIS[ds[0].getMonth()]} au ${end.getDate()} ${MOIS[end.getMonth()]}`;
  $('#grid').innerHTML = ds.map((d, i) => {
    const k = key(d);
    const cell = m => {
      const p = repas.get(k + '_' + m), lab = m === 'midi' ? 'Midi' : 'Soir';
      if (p) return `<button class="cell full" data-k="${k}_${m}"><span class="s">${lab}</span><span class="m">${esc(p.texte)}</span>${p.note ? `<span class="by">${esc(p.note)}</span>` : ''}${who(p.maj_par) ? `<span class="by"> · ${esc(who(p.maj_par))}</span>` : ''}</button>`;
      return `<button class="cell" data-k="${k}_${m}"><span class="s">${lab}</span><span class="m small">+ Ajouter</span></button>`;
    };
    return `<div class="day${k === today ? ' today' : ''}"><h3>${JOURS[i]}<b>${d.getDate()}</b></h3>${cell('midi')}${cell('soir')}</div>`;
  }).join('');
}
function renderRecs() {
  const q = $('#q').value.trim().toLowerCase();
  const all = [...recettes.values()].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  const list = all.filter(r => !q || (r.nom + ' ' + r.ingredients.join(' ') + ' ' + r.tags.join(' ')).toLowerCase().includes(q));
  $('#recList').innerHTML = all.map(r => `<option value="${esc(r.nom)}">`).join('');
  $('#recs').innerHTML = list.length ? list.map(r => `<div class="rec"><div><b>${esc(r.nom)}</b><div>${r.tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div><div class="small">${esc(r.ingredients.slice(0, 6).join(', '))}${r.ingredients.length > 6 ? '…' : ''}${who(r.cree_par) ? ' · ajoutée par ' + esc(who(r.cree_par)) : ''}</div></div><div class="act"><button data-shop="${esc(r.id)}">Aux courses</button><button data-edit="${esc(r.id)}">Modifier</button></div></div>`).join('')
    : `<p class="empty">${q ? 'Aucune recette ne correspond.' : 'Le carnet est vide. Ajoutez vos plats de famille.'}</p>`;
}
function renderCourses() {
  const list = [...courses.values()].sort((a, b) => (a.fait - b.fait) || a.created_at.localeCompare(b.created_at));
  $('#courses').innerHTML = list.length ? list.map(c => `<li class="${c.fait ? 'done' : ''}"><input type="checkbox" data-chk="${esc(c.id)}" ${c.fait ? 'checked' : ''} aria-label="Coché"><span>${esc(c.label)}</span>${who(c.cree_par) ? `<span class="small" style="flex:none">${esc(who(c.cree_par))}</span>` : ''}<button class="x" data-rm="${esc(c.id)}" aria-label="Supprimer">✕</button></li>`).join('')
    : `<li class="empty">Rien à acheter pour l'instant.</li>`;
  $('#clearDone').hidden = !list.some(c => c.fait);
}
const renderAll = () => { renderWeek(); renderRecs(); renderCourses(); };

/* ---------- données ---------- */
async function loadAll() {
  const [m, r, p, c] = await Promise.all([
    sb.from('membres').select('email,prenom'),
    sb.from('recettes').select('*'),
    sb.from('repas').select('*'),
    sb.from('courses').select('*')
  ]);
  if (m.error || r.error || p.error || c.error) return fail(m.error || r.error || p.error || c.error, 'Impossible de charger les données.');
  prenoms = Object.fromEntries((m.data || []).map(x => [x.email.toLowerCase(), x.prenom]));
  recettes = new Map(r.data.map(x => [x.id, x]));
  repas = new Map(p.data.map(x => [x.jour + '_' + x.moment, x]));
  courses = new Map(c.data.map(x => [x.id, x]));
  renderAll();
}
function live() {
  if (chan) return;
  const upd = (map, k) => ({ eventType, new: n, old: o }) => {
    if (eventType === 'DELETE') map.delete(k(o)); else map.set(k(n), n);
    renderAll();
  };
  chan = sb.channel('famille')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'recettes' }, upd(recettes, x => x.id))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'repas' }, upd(repas, x => x.jour + '_' + x.moment))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'courses' }, upd(courses, x => x.id))
    .subscribe();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && me) loadAll(); });

/* ---------- session ---------- */
async function onSession(session) {
  me = session?.user?.email || null;
  $('#logout').hidden = !me;
  if (!me) { $('#who').textContent = ''; return show('#vLogin'); }
  const { data, error } = await sb.rpc('est_membre');
  if (error || !data) { $('#who').textContent = me; return show('#vRefus'); }
  const { data: moi } = await sb.from('membres').select('prenom').ilike('email', me).maybeSingle();
  $('#who').textContent = moi?.prenom ? `Bonjour ${moi.prenom}` : me;
  show('#vApp');
  await loadAll(); live();
}
// setTimeout : ne jamais appeler Supabase directement dans ce rappel (sinon blocage)
sb.auth.onAuthStateChange((ev, session) => { if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT' || ev === 'INITIAL_SESSION') setTimeout(() => onSession(session), 0); });

$('#fLogin').addEventListener('submit', async e => {
  e.preventDefault();
  const email = $('#email').value.trim(); if (!email) return;
  $('#bLogin').disabled = true; $('#loginMsg').textContent = 'Envoi…';
  const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } });
  $('#bLogin').disabled = false;
  if (error) { $('#loginMsg').textContent = /rate|seconds/i.test(error.message) ? 'Trop de demandes : attends une minute avant de redemander un code.' : "L'envoi a échoué. Réessaie dans une minute."; return; }
  $('#fLogin').hidden = true; $('#fCode').hidden = false; $('#code').focus();
  $('#loginMsg').textContent = `E-mail envoyé à ${email}. Ouvre le lien qu'il contient dans ce même navigateur (ou tape le code s'il y en a un). Pense à regarder dans les spams.`;
});
$('#fCode').addEventListener('submit', async e => {
  e.preventDefault();
  const token = $('#code').value.replace(/\D/g, ''); if (!token) return;
  $('#bCode').disabled = true; $('#loginMsg').textContent = 'Vérification…';
  const { error } = await sb.auth.verifyOtp({ email: $('#email').value.trim(), token, type: 'email' });
  $('#bCode').disabled = false;
  $('#loginMsg').textContent = error ? 'Code incorrect ou expiré. Vérifie-le ou redemande un code.' : '';
});
$('#bBack').onclick = () => { $('#fCode').hidden = true; $('#fLogin').hidden = false; $('#code').value = ''; $('#loginMsg').textContent = ''; };
$('#logout').onclick = () => sb.auth.signOut();

/* ---------- fenêtres ---------- */
const open = m => { $(m).classList.add('on'); setTimeout(() => $(m).querySelector('input')?.focus(), 30); };
const close = () => document.querySelectorAll('.modal').forEach(m => m.classList.remove('on'));
document.querySelectorAll('[data-close]').forEach(b => b.onclick = close);
document.querySelectorAll('.modal').forEach(m => m.addEventListener('click', e => { if (e.target === m) close(); }));
document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });

/* ---------- repas ---------- */
let curK = null;
$('#grid').addEventListener('click', e => {
  const c = e.target.closest('.cell'); if (!c) return;
  curK = c.dataset.k; const p = repas.get(curK) || {}; const [d, m] = curK.split('_'); const dt = new Date(d + 'T12:00');
  $('#mmT').textContent = `${JOURS[(dt.getDay() + 6) % 7]} ${dt.getDate()} ${MOIS[dt.getMonth()]} — ${m}`;
  $('#mmIn').value = p.texte || ''; $('#mmNote').value = p.note || '';
  open('#mMeal');
});
$('#fMeal').addEventListener('submit', async e => {
  e.preventDefault();
  const [jour, moment] = curK.split('_'), texte = $('#mmIn').value.trim();
  const { error } = texte
    ? await sb.from('repas').upsert({ jour, moment, texte, note: $('#mmNote').value.trim(), maj_par: me, updated_at: new Date().toISOString() })
    : await sb.from('repas').delete().match({ jour, moment });
  if (error) return fail(error);
  if (texte) repas.set(curK, { jour, moment, texte, note: $('#mmNote').value.trim(), maj_par: me }); else repas.delete(curK);
  close(); renderWeek();
});
$('#mmDel').onclick = async () => {
  const [jour, moment] = curK.split('_');
  const { error } = await sb.from('repas').delete().match({ jour, moment });
  if (error) return fail(error);
  repas.delete(curK); close(); renderWeek();
};
const move = n => { wk = new Date(wk); wk.setDate(wk.getDate() + n); renderWeek(); };
$('#prev').onclick = () => move(-7); $('#next').onclick = () => move(7);
$('#now').onclick = () => { wk = monday(new Date()); renderWeek(); };

/* ---------- recettes ---------- */
let curR = null;
$('#q').addEventListener('input', renderRecs);
$('#addRec').onclick = () => { curR = null; $('#mrT').textContent = 'Nouvelle recette'; $('#fRec').reset(); $('#rDel').hidden = true; open('#mRec'); };
$('#recs').addEventListener('click', async e => {
  const ed = e.target.closest('[data-edit]'), sh = e.target.closest('[data-shop]');
  if (ed) {
    curR = ed.dataset.edit; const r = recettes.get(curR);
    $('#mrT').textContent = 'Modifier la recette'; $('#rName').value = r.nom; $('#rIng').value = r.ingredients.join('\n');
    $('#rTags').value = r.tags.join(', '); $('#rNote').value = r.note || ''; $('#rDel').hidden = false; open('#mRec');
  }
  if (sh) {
    const r = recettes.get(sh.dataset.shop);
    const have = new Set([...courses.values()].filter(c => !c.fait).map(c => c.label.toLowerCase()));
    const rows = r.ingredients.filter(i => !have.has(i.toLowerCase())).map(label => ({ label, cree_par: me }));
    if (!rows.length) return toast('Tout est déjà sur la liste.');
    const { data, error } = await sb.from('courses').insert(rows).select();
    if (error) return fail(error);
    data.forEach(c => courses.set(c.id, c)); renderCourses();
    toast(`${rows.length} ingrédient${rows.length > 1 ? 's' : ''} ajouté${rows.length > 1 ? 's' : ''} aux courses.`);
  }
});
$('#fRec').addEventListener('submit', async e => {
  e.preventDefault();
  const row = {
    nom: $('#rName').value.trim(),
    ingredients: $('#rIng').value.split('\n').map(s => s.trim()).filter(Boolean),
    tags: $('#rTags').value.split(',').map(s => s.trim()).filter(Boolean),
    note: $('#rNote').value.trim()
  };
  if (!row.nom) return;
  const q = curR ? sb.from('recettes').update(row).eq('id', curR).select().single() : sb.from('recettes').insert({ ...row, cree_par: me }).select().single();
  const { data, error } = await q;
  if (error) return fail(error);
  recettes.set(data.id, data); close(); renderRecs();
});
$('#rDel').onclick = async () => {
  if (!curR) return;
  const { error } = await sb.from('recettes').delete().eq('id', curR);
  if (error) return fail(error);
  recettes.delete(curR); close(); renderRecs();
};

/* ---------- courses ---------- */
$('#cForm').addEventListener('submit', async e => {
  e.preventDefault(); const label = $('#cIn').value.trim(); if (!label) return;
  const { data, error } = await sb.from('courses').insert({ label, cree_par: me }).select().single();
  if (error) return fail(error);
  courses.set(data.id, data); $('#cIn').value = ''; renderCourses();
});
$('#courses').addEventListener('change', async e => {
  const id = e.target.dataset.chk; if (!id) return;
  const { error } = await sb.from('courses').update({ fait: e.target.checked }).eq('id', id);
  if (error) return fail(error);
  courses.get(id).fait = e.target.checked; renderCourses();
});
$('#courses').addEventListener('click', async e => {
  const b = e.target.closest('[data-rm]'); if (!b) return;
  const { error } = await sb.from('courses').delete().eq('id', b.dataset.rm);
  if (error) return fail(error);
  courses.delete(b.dataset.rm); renderCourses();
});
$('#clearDone').onclick = async () => {
  const ids = [...courses.values()].filter(c => c.fait).map(c => c.id);
  const { error } = await sb.from('courses').delete().in('id', ids);
  if (error) return fail(error);
  ids.forEach(id => courses.delete(id)); renderCourses();
};
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
