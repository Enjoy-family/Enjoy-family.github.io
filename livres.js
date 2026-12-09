// Module Livres : recherche dans Open Library (ou Google Books), bibliothèque de la famille, avis de chacun.
{
const $ = s => document.querySelector(s);
const norm = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const STAT = { envie: 'Envie', en_cours: 'En cours', lu: 'Lu' };
let ctx = null, livres = new Map(), avis = [], filtre = 'tous', chan = null, res = [];

window.addEventListener('famille:pret', e => { ctx = e.detail; charger(); ecouter(); });

async function charger() {
  const [l, a] = await Promise.all([ctx.sb.from('livres').select('*'), ctx.sb.from('livres_avis').select('*')]);
  if (l.error || a.error) { console.error(l.error || a.error); return ctx.toast('Impossible de charger la bibliothèque.'); }
  livres = new Map(l.data.map(x => [x.id, x])); avis = a.data; rendre();
}
function ecouter() {
  if (chan) return;
  chan = ctx.sb.channel('livres')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'livres' }, ({ eventType, new: n, old: o }) => { eventType === 'DELETE' ? livres.delete(o.id) : livres.set(n.id, n); rendre(); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'livres_avis' }, () => charger())
    .subscribe();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx) charger(); });

const avisDe = id => avis.filter(a => a.livre_id === id);
const monAvis = id => avis.find(a => a.livre_id === id && norm(a.email) === norm(ctx.me));
const coeur = id => avisDe(id).some(a => a.note >= 4);
const couv = (l, cls = '') => l.couverture ? `<img src="${ctx.esc(l.couverture)}" alt="" loading="lazy" class="${cls}" onerror="this.style.visibility='hidden'">` : `<div class="nocov ${cls}">${ctx.esc(l.titre)}</div>`;

/* ---------- bibliothèque ---------- */
function rendre() {
  if (!ctx) return;
  const q = norm($('#bFind').value.trim());
  let list = [...livres.values()].filter(l => {
    const m = monAvis(l.id);
    if (filtre === 'envie' && m?.statut !== 'envie') return false;
    if (filtre === 'en_cours' && !avisDe(l.id).some(a => a.statut === 'en_cours')) return false;
    if (filtre === 'lu' && !avisDe(l.id).some(a => a.statut === 'lu')) return false;
    if (filtre === 'coeur' && !coeur(l.id)) return false;
    if (filtre === 'maison' && !l.a_la_maison) return false;
    if (!q) return true;
    const qui = avisDe(l.id).map(a => ctx.who(a.email)).join(' ');
    return norm(l.titre + ' ' + l.auteurs.join(' ') + ' ' + qui).includes(q);
  });
  list.sort((a, b) => b.created_at.localeCompare(a.created_at));
  $('#bCount').textContent = livres.size ? `${livres.size} livre${livres.size > 1 ? 's' : ''}` : '';
  $('#bLib').innerHTML = list.length ? list.map(l => {
    const av = avisDe(l.id);
    const badges = av.filter(a => a.statut).map(a => `<span class="badge ${a.statut === 'lu' ? 'lu' : ''}">${ctx.esc(ctx.who(a.email) || '?')} · ${STAT[a.statut]}${a.note ? ' ' + '★'.repeat(a.note) : ''}</span>`).join('');
    return `<button class="bk" data-id="${ctx.esc(l.id)}">${couv(l)}<b>${ctx.esc(l.titre)}</b><span class="meta">${ctx.esc(l.auteurs.join(', '))}</span><span>${l.a_la_maison ? '<span class="badge home">À la maison</span>' : ''}${badges}</span></button>`;
  }).join('') : `<p class="empty">${livres.size ? 'Aucun livre ne correspond.' : 'La bibliothèque est vide. Cherche un livre ci-dessus pour l\'ajouter.'}</p>`;
}
$('#bFind').addEventListener('input', rendre);
$('#bFilt').addEventListener('click', e => {
  const b = e.target.closest('[data-f]'); if (!b) return;
  filtre = b.dataset.f; document.querySelectorAll('#bFilt button').forEach(x => x.classList.toggle('on', x === b)); rendre();
});

/* ---------- recherche : Open Library (puis Google Books en secours) ---------- */
async function chercherOL(q, isbn) {
  const url = 'https://openlibrary.org/search.json?limit=15&fields=key,title,subtitle,author_name,first_publish_year,cover_i&' + (isbn ? 'isbn=' + isbn : 'q=' + encodeURIComponent(q));
  const j = await (await fetch(url)).json();
  return (j.docs || []).map(d => ({ gid: 'ol:' + d.key, titre: d.title + (d.subtitle ? ' — ' + d.subtitle : ''), auteurs: d.author_name || [], annee: d.first_publish_year ? String(d.first_publish_year) : '', couverture: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : '', description: '' }));
}
async function chercherGoogle(q, isbn) {
  const r = await fetch('https://www.googleapis.com/books/v1/volumes?maxResults=12&printType=books&q=' + encodeURIComponent(isbn ? 'isbn:' + isbn : q));
  if (!r.ok) return [];
  const j = await r.json();
  return (j.items || []).map(it => {
    const v = it.volumeInfo || {};
    const img = (v.imageLinks?.thumbnail || v.imageLinks?.smallThumbnail || '').replace(/^http:/, 'https:').replace('&edge=curl', '');
    return { gid: it.id, titre: (v.title || '') + (v.subtitle ? ' — ' + v.subtitle : ''), auteurs: v.authors || [], annee: (v.publishedDate || '').slice(0, 4), couverture: img, description: (v.description || '').replace(/<[^>]+>/g, ' ').slice(0, 2000) };
  });
}
async function descriptionOL(gid) {
  try {
    const j = await (await fetch('https://openlibrary.org' + gid.slice(3) + '.json')).json();
    const d = typeof j.description === 'string' ? j.description : j.description?.value || '';
    return d.slice(0, 2000);
  } catch { return ''; }
}
$('#bSearchF').addEventListener('submit', async e => {
  e.preventDefault();
  const q = $('#bQ').value.trim(); if (!q || !ctx) return;
  $('#bSearchB').disabled = true; $('#bRes').hidden = false; $('#bRes').innerHTML = '<p class="small">Recherche…</p>';
  const isbn = q.replace(/[\s-]/g, ''); const estIsbn = /^\d{9}[\dX](\d{3})?$/i.test(isbn) ? isbn : '';
  try {
    res = [];
    try { res = await chercherOL(q, estIsbn); } catch (err) { console.warn(err); }
    if (!res.length) { try { res = await chercherGoogle(q, estIsbn); } catch (err) { console.warn(err); } }
    res = res.filter(x => x.titre);
    const deja = new Set([...livres.values()].map(l => l.gid));
    $('#bRes').innerHTML = res.length ? res.map((x, i) => `<div class="it">${couv(x)}<div><b>${ctx.esc(x.titre)}</b><span class="small">${ctx.esc(x.auteurs.slice(0, 3).join(', '))}${x.annee ? ' · ' + ctx.esc(x.annee) : ''}</span></div>${deja.has(x.gid) ? '<span class="small">Déjà là</span>' : `<button type="button" data-i="${i}">Ajouter</button>`}</div>`).join('') + '<button type="button" id="bResClose">Fermer la recherche</button>'
      : '<p class="small">Aucun résultat. Essaie avec le nom de l\'auteur, moins de mots, ou l\'ISBN au dos du livre.</p><button type="button" id="bResClose">Fermer</button>';
  } catch (err) { console.error(err); $('#bRes').innerHTML = '<p class="small">La recherche ne répond pas, réessaie dans un instant.</p>'; }
  $('#bSearchB').disabled = false;
});
$('#bRes').addEventListener('click', async e => {
  if (e.target.id === 'bResClose') { $('#bRes').hidden = true; $('#bQ').value = ''; return; }
  const b = e.target.closest('[data-i]'); if (!b) return;
  b.disabled = true;
  const x = { ...res[+b.dataset.i] };
  if (!x.description && x.gid.startsWith('ol:')) x.description = await descriptionOL(x.gid);
  x.auteurs = x.auteurs.slice(0, 5);
  const { data, error } = await ctx.sb.from('livres').insert({ ...x, ajoute_par: ctx.me }).select().single();
  if (error) { b.disabled = false; console.error(error); return ctx.toast(/duplicate/.test(error.message) ? 'Ce livre est déjà dans la bibliothèque.' : "L'ajout n'a pas marché."); }
  livres.set(data.id, data); b.outerHTML = '<span class="small">Ajouté ✓</span>'; rendre(); ouvrir(data.id);
});

/* ---------- fiche livre ---------- */
let cur = null, stat = null, note = 0;
const majSeg = () => document.querySelectorAll('#mlStat button').forEach(b => b.classList.toggle('on', b.dataset.s === stat));
const majStars = () => { $('#mlStars').innerHTML = [1, 2, 3, 4, 5].map(n => `<button type="button" data-n="${n}" class="${n <= note ? 'on' : ''}" aria-label="${n} étoile${n > 1 ? 's' : ''}">★</button>`).join(''); };
function ouvrir(id) {
  const l = livres.get(id); if (!l) return; cur = id;
  const m = monAvis(id) || {};
  stat = m.statut || null; note = m.note || 0;
  $('#mlImg').src = l.couverture || ''; $('#mlImg').hidden = !l.couverture;
  $('#mlT').textContent = l.titre; $('#mlA').textContent = [l.auteurs.join(', '), l.annee].filter(Boolean).join(' · ');
  $('#mlD').textContent = l.description; $('#mlC').value = m.commentaire || ''; $('#mlHome').checked = l.a_la_maison;
  const autres = avisDe(id).filter(a => norm(a.email) !== norm(ctx.me));
  $('#mlOthers').innerHTML = autres.map(a => `<div class="avis"><b>${ctx.esc(ctx.who(a.email) || '?')}</b> · ${a.statut ? STAT[a.statut] : ''}${a.note ? ' · ' + '★'.repeat(a.note) : ''}${a.commentaire ? `<div>${ctx.esc(a.commentaire)}</div>` : ''}</div>`).join('');
  majSeg(); majStars();
  $('#mLivre').classList.add('on');
}
$('#bLib').addEventListener('click', e => { const b = e.target.closest('.bk'); if (b) ouvrir(b.dataset.id); });
$('#mlStat').addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (!b) return; stat = stat === b.dataset.s ? null : b.dataset.s; majSeg(); });
$('#mlStars').addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (!b) return; note = note === +b.dataset.n ? 0 : +b.dataset.n; if (note && !stat) stat = 'lu'; majSeg(); majStars(); });
$('#fLivre').addEventListener('submit', async e => {
  e.preventDefault();
  const l = livres.get(cur), home = $('#mlHome').checked, com = $('#mlC').value.trim();
  if (home !== l.a_la_maison) {
    const { error } = await ctx.sb.from('livres').update({ a_la_maison: home }).eq('id', cur);
    if (error) return ctx.toast("L'enregistrement n'a pas marché.");
    l.a_la_maison = home;
  }
  const m = monAvis(cur);
  if (stat || note || com) {
    const row = { livre_id: cur, email: ctx.me, statut: stat, note: note || null, commentaire: com, updated_at: new Date().toISOString() };
    const { error } = await ctx.sb.from('livres_avis').upsert(row);
    if (error) { console.error(error); return ctx.toast("L'enregistrement n'a pas marché."); }
    avis = avis.filter(a => a !== m); avis.push(row);
  } else if (m) {
    await ctx.sb.from('livres_avis').delete().match({ livre_id: cur, email: m.email });
    avis = avis.filter(a => a !== m);
  }
  $('#mLivre').classList.remove('on'); rendre();
});
$('#mlDel').onclick = async () => {
  const l = livres.get(cur); if (!l) return;
  if ($('#mlDel').dataset.sure !== cur) { $('#mlDel').dataset.sure = cur; $('#mlDel').textContent = 'Confirmer le retrait'; return; }
  const { error } = await ctx.sb.from('livres').delete().eq('id', cur);
  $('#mlDel').dataset.sure = ''; $('#mlDel').textContent = 'Retirer';
  if (error) return ctx.toast("Le retrait n'a pas marché.");
  livres.delete(cur); avis = avis.filter(a => a.livre_id !== cur); $('#mLivre').classList.remove('on'); rendre();
};
new MutationObserver(() => { if (!$('#mLivre').classList.contains('on')) { $('#mlDel').dataset.sure = ''; $('#mlDel').textContent = 'Retirer'; } }).observe($('#mLivre'), { attributes: true, attributeFilter: ['class'] });
}
