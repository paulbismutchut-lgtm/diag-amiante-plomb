/* Diag Amiante & Plomb — Avant Travaux : application terrain (PWA, 100 % locale) */
'use strict';

const LS_KEY = 'diagAP.v1';
const SEUIL_PLOMB = 1; // mg/cm²
const ETATS = ['Bon', 'Dégradé', 'Très dégradé', 'Non évalué'];
const TYPES_BIEN = ['Maison', 'Appartement', 'Immeuble', 'Local commercial', 'Autre'];
const RESULTATS = { en_attente: 'En attente', positif: 'Positif', negatif: 'Négatif' };
const MATERIAUX_PRELEVEMENT = [
  'Dalle de sol',
  'Dalle de sol + colle noire',
  'Colle carrelage au sol',
  'Colle de plinthe carrelage',
  'Colle de faïence murale',
  'Enduit/peinture au mur',
  'Enduit/peinture au plafond',
  'Flocage',
  'Calorifugeage',
  'Faux-plafond',
  'Conduit fibro-ciment',
  'Étanchéité bitumineuse'
];
const LOCALISATIONS_PLOMB = ['Sol', 'Plafond', 'Façade', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P'];
const ETAGES = ['Sous-sol', 'Rez-de-chaussée', 'R+1', 'R+2', 'R+3'];
const PAROIS = ['Porte + bâti', 'Bâti de porte', 'Porte', 'Mur', 'Plinthes', 'Plafond', 'Moulure au plafond', 'Fenêtre + bâti', 'Bâti de fenêtre', 'Fenêtre', 'Volet', 'Garde-corps', 'Embrasure', 'Allège', 'Escalier', 'Limon escalier', 'Marche', 'Contremarche', 'Main courante', 'Barreaudage', 'Placard', 'Façade', 'Soubassement'];
const SUPPORTS = ['Plâtre', 'Béton', 'Bois', 'Métal'];
const ETATS_MESURE = ['Bon', 'Dégradé', 'Ecaillé'];
const VALEURS = [];
for (let i = 0; i <= 23; i++) VALEURS.push((i / 10).toFixed(1));

let DB = load();
let PENDING_PHOTO = null;
let PENDING_PLAN_POS = null;
let PENDING_PLAN_CH = null;
let CURRENT_CH = null;
let objectURLs = [];

/* ---------- stockage ---------- */
function load() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    const db = raw ? JSON.parse(raw) : { chantiers: [] };
    db.chantiers.forEach((c) => {
      if (!c.plans) c.plans = [];
      c.plans.forEach((pl) => { if (!pl.kind) pl.kind = 'pdf'; });
    });
    return db;
  } catch (e) { return { chantiers: [] }; }
}
function save() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(DB)); }
  catch (e) { alert('Stockage plein : exportez vos données (JSON) puis supprimez des photos.'); }
}

/* ---------- petites aides ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const fmtDate = (ts) => ts ? new Date(ts + (String(ts).length === 10 ? 'T12:00:00' : '')).toLocaleDateString('fr-FR') : '—';
const today = () => new Date().toISOString().slice(0, 10);
const getChantier = (id) => DB.chantiers.find((c) => c.id === id);
const getPiece = (ch, pid) => ch.pieces.find((p) => p.id === pid);
const getPrel = (ch, ref) => ch.prelevements.find((p) => p.ref === ref);
function nextPrelRef(ch) {
  let n = ch.prelevements.length + 1;
  while (ch.prelevements.some((p) => p.ref === 'P-' + n)) n++;
  return 'P-' + n;
}

/* ---------- photos (IndexedDB) ---------- */
function openIDB() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('diag-photos', 2);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('photos')) d.createObjectStore('photos', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('files')) d.createObjectStore('files', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function putPhoto(id, blob) {
  const d = await openIDB();
  return new Promise((res, rej) => {
    const t = d.transaction('photos', 'readwrite');
    t.objectStore('photos').put({ id, blob });
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
  });
}
async function getPhoto(id) {
  const d = await openIDB();
  return new Promise((res, rej) => {
    const q = d.transaction('photos', 'readonly').objectStore('photos').get(id);
    q.onsuccess = () => res(q.result ? q.result.blob : undefined);
    q.onerror = () => rej(q.error);
  });
}
async function delPhoto(id) {
  const d = await openIDB();
  return new Promise((res, rej) => {
    const t = d.transaction('photos', 'readwrite');
    t.objectStore('photos').delete(id);
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
  });
}
async function putFile(id, blob) {
  const d = await openIDB();
  return new Promise((res, rej) => {
    const t = d.transaction('files', 'readwrite');
    t.objectStore('files').put({ id, blob });
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
  });
}
async function getFile(id) {
  const d = await openIDB();
  return new Promise((res, rej) => {
    const q = d.transaction('files', 'readonly').objectStore('files').get(id);
    q.onsuccess = () => res(q.result || undefined);
    q.onerror = () => rej(q.error);
  });
}
async function delFile(id) {
  const d = await openIDB();
  return new Promise((res, rej) => {
    const t = d.transaction('files', 'readwrite');
    t.objectStore('files').delete(id);
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
  });
}
async function fileToPhotoId(file) {
  let source;
  try {
    source = await Promise.race([
      createImageBitmap(file),
      new Promise((_, rej) => setTimeout(() => rej(new Error('delai')), 8000))
    ]);
  } catch (e) {
    const url = URL.createObjectURL(file);
    source = await new Promise((res, rej) => {
      const img = new Image();
      const timer = setTimeout(() => rej(new Error('delai image')), 8000);
      img.onload = () => { clearTimeout(timer); res(img); };
      img.onerror = () => { clearTimeout(timer); rej(new Error('image illisible')); };
      img.src = url;
    });
  }
  const max = 1280;
  const scale = Math.min(1, max / Math.max(source.width, source.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(source.width * scale));
  c.height = Math.max(1, Math.round(source.height * scale));
  c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.8));
  const id = uid();
  await putPhoto(id, blob);
  return id;
}
function allPhotoRefs(ch) {
  const refs = [];
  ch.pieces.forEach((p) => {
    p.elements.forEach((e) => (e.photos || []).forEach((id) => refs.push(id)));
    p.plombMesures.forEach((m) => (m.photos || []).forEach((id) => refs.push(id)));
  });
  ch.prelevements.forEach((pr) => (pr.photos || []).forEach((id) => refs.push(id)));
  return refs;
}
function removePhotoEverywhere(ch, id) {
  ch.pieces.forEach((p) => {
    p.elements.forEach((e) => { e.photos = (e.photos || []).filter((x) => x !== id); });
    p.plombMesures.forEach((m) => { m.photos = (m.photos || []).filter((x) => x !== id); });
  });
  ch.prelevements.forEach((pr) => { pr.photos = (pr.photos || []).filter((x) => x !== id); });
}
function cleanupPhotos(ch, beforeRefs) {
  const after = new Set(allPhotoRefs(ch));
  beforeRefs.forEach((id) => { if (!after.has(id)) delPhoto(id).catch(() => {}); });
}

/* ---------- badges ---------- */
function badgeResultat(r) {
  if (r === 'positif') return '<span class="badge bad">Positif</span>';
  if (r === 'negatif') return '<span class="badge ok">Négatif</span>';
  return '<span class="badge warn">En attente</span>';
}

/* ---------- écrans ---------- */
function screenHome() {
  const list = DB.chantiers.slice().sort((a, b) => b.createdAt - a.createdAt);
  return `
  <section class="hero">
    <h2>Repérage amiante &amp; plomb</h2>
    <p>Diagnostic avant travaux : relevés de terrain, prélèvements, mesures XRF, photos et synthèse.</p>
  </section>
  <section class="card">
    <div class="card-head">
      <h3>Chantiers (${list.length})</h3>
      <div class="row" style="margin-top:0">
        <button type="button" class="btn ghost sm" data-action="export-all">Exporter tout</button>
        <button type="button" class="btn ghost sm" data-action="import-all">Importer</button>
      </div>
    </div>
    ${list.length === 0 ? '<p class="empty">Aucun chantier pour le moment. Touchez « + » en bas à droite pour créer votre premier chantier.</p>' : ''}
    <ul class="list">
      ${list.map((ch) => `
      <li>
        <button type="button" class="list-item" data-action="open-chantier" data-id="${ch.id}">
          <span class="li-main">
            <strong>${esc(ch.ref || 'Sans référence')}</strong>
            <span class="li-sub">${esc(ch.adresse || '')}${ch.ville ? ', ' + esc(ch.ville) : ''}</span>
            <span class="li-sub">Visite du ${fmtDate(ch.dateVisite)}</span>
          </span>
          <span class="li-stats">
            <span class="chip">${ch.pieces.length} pièce(s)</span>
            <span class="chip ${ch.prelevements.filter((p) => p.resultat === 'en_attente').length ? 'warn' : 'ok'}">${ch.prelevements.filter((p) => p.resultat === 'en_attente').length} prél. en attente</span>
          </span>
        </button>
      </li>`).join('')}
    </ul>
  </section>
  <p class="disclaimer">Outil d'aide au repérage sur le terrain. Ne remplace pas le rapport réglementaire ni les résultats du laboratoire accrédité (COFRAC).</p>`;
}

function screenChantierForm(ch) {
  const v = ch || {};
  return `
  <section class="card">
    <div class="card-head"><h3>${ch ? 'Modifier le chantier' : 'Nouveau chantier'}</h3></div>
    <form data-form="chantier" data-id="${ch ? ch.id : ''}">
      <label>Référence chantier</label>
      <input name="ref" value="${esc(v.ref || '')}" placeholder="ex: 2025-014">
      <label>Adresse</label>
      <input name="adresse" value="${esc(v.adresse || '')}" placeholder="N° et rue">
      <div class="grid2">
        <div><label>Code postal</label><input name="cp" value="${esc(v.cp || '')}"></div>
        <div><label>Ville</label><input name="ville" value="${esc(v.ville || '')}"></div>
      </div>
      <label>Client / demandeur</label>
      <input name="client" value="${esc(v.client || '')}">
      <label>Téléphone</label>
      <input name="tel" value="${esc(v.tel || '')}" inputmode="tel">
      <div class="grid2">
        <div><label>Date de visite</label><input type="date" name="dateVisite" value="${v.dateVisite || today()}"></div>
        <div><label>Type de bien</label><select name="typeBien">${TYPES_BIEN.map((t) => `<option ${v.typeBien === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      </div>
      <label>Objet des travaux</label>
      <textarea name="objet" rows="2">${esc(v.objet || '')}</textarea>
      <label>Diagnostiqueur</label>
      <input name="diagnostiqueur" value="${esc(v.diagnostiqueur || '')}" placeholder="Nom du diagnostiqueur certifié">
      <div class="row end">
        <button type="button" class="btn ghost" data-action="back">Annuler</button>
        <button type="submit" class="btn primary">${ch ? 'Enregistrer' : 'Créer le chantier'}</button>
      </div>
    </form>
  </section>`;
}

function screenDashboard(ch) {
  const enAttente = ch.prelevements.filter((p) => p.resultat === 'en_attente').length;
  const nbElements = ch.pieces.reduce((n, p) => n + p.elements.length, 0);
  const maxPlomb = Math.max(0, ...ch.pieces.flatMap((p) => p.plombMesures.map((m) => parseFloat(m.valeur) || 0)));
  return `
  <section class="card">
    <div class="card-head"><h3>${esc(ch.ref || 'Chantier')}</h3><span class="chip">${fmtDate(ch.dateVisite)}</span></div>
    <dl class="infos">
      <div><dt>Adresse</dt><dd>${esc([ch.adresse, ch.cp, ch.ville].filter(Boolean).join(', ') || '—')}</dd></div>
      <div><dt>Client</dt><dd>${esc(ch.client || '—')}${ch.tel ? ' — ' + esc(ch.tel) : ''}</dd></div>
      <div><dt>Type de bien</dt><dd>${esc(ch.typeBien || '—')}</dd></div>
      <div><dt>Objet des travaux</dt><dd>${esc(ch.objet || '—')}</dd></div>
      <div><dt>Diagnostiqueur</dt><dd>${esc(ch.diagnostiqueur || '—')}</dd></div>
    </dl>
  </section>
  <section class="stats">
    <div class="stat"><b>${ch.pieces.length}</b><span>pièces</span></div>
    <div class="stat"><b>${nbElements}</b><span>matériaux repérés</span></div>
    <div class="stat"><b>${ch.prelevements.length}</b><span>prélèvements</span></div>
    <div class="stat ${enAttente ? 'warn' : ''}"><b>${enAttente}</b><span>en attente labo</span></div>
    <div class="stat ${maxPlomb >= SEUIL_PLOMB ? 'bad' : ''}"><b>${maxPlomb ? maxPlomb.toFixed(2) : '—'}</b><span>max plomb (mg/cm²)</span></div>
  </section>
  <nav class="menu">
    <button type="button" class="menu-btn" data-action="goto" data-hash="#/chantier/${ch.id}/pieces">Pièces et repérage plomb</button>
    <button type="button" class="menu-btn" data-action="goto" data-hash="#/chantier/${ch.id}/prelevements">Prélèvements (${enAttente} en attente)</button>
    <button type="button" class="menu-btn" data-action="goto" data-hash="#/chantier/${ch.id}/plans">Plans PDF (${ch.plans.length})</button>
    <button type="button" class="menu-btn" data-action="goto" data-hash="#/chantier/${ch.id}/photos">Photos (${allPhotoRefs(ch).length})</button>
    <button type="button" class="menu-btn" data-action="goto" data-hash="#/chantier/${ch.id}/synthese">Synthèse / rapport</button>
    <button type="button" class="menu-btn ghost" data-action="goto" data-hash="#/chantier/${ch.id}/edit">Modifier les infos</button>
    <button type="button" class="menu-btn danger" data-action="del-chantier" data-id="${ch.id}">Supprimer le chantier</button>
  </nav>`;
}

function screenPieces(ch) {
  return `
  <section class="card">
    <div class="card-head"><h3>Ajouter une pièce</h3></div>
    <form data-form="piece" data-id="${ch.id}">
      <div class="grid2">
        <div><label>Bâtiment</label><input name="batiment" placeholder="ex: Bâtiment A"></div>
        <div><label>Étage</label>
          <select name="etage" id="p-etage">
            <option value="">(choisir…)</option>
            ${ETAGES.map((e) => `<option>${esc(e)}</option>`).join('')}
            <option value="__autre">Autre (à préciser)…</option>
          </select>
          <input name="etageAutre" id="p-etage-autre" placeholder="Précisez l'étage" style="display:none;margin-top:6px">
        </div>
      </div>
      <div class="grid2">
        <div><label>Nom de la pièce</label><input name="nom" required placeholder="ex: Séjour, Chambre 1"></div>
        <div><label>Surface (m²)</label><input name="surface" inputmode="decimal" placeholder="ex: 18"></div>
      </div>
      <div class="row end"><button type="button" class="btn primary" data-action="add-piece">Ajouter</button></div>
    </form>
  </section>
  <section class="card">
    <div class="card-head"><h3>Pièces (${ch.pieces.length})</h3></div>
    ${ch.pieces.length === 0 ? '<p class="empty">Aucune pièce. Ajoutez la première ci-dessus.</p>' : `
    <ul class="list">
      ${ch.pieces.map((p) => `
      <li>
        <button type="button" class="list-item" data-action="open-piece" data-id="${ch.id}" data-pid="${p.id}">
          <span class="li-main">
            <strong>${esc(p.nom)}</strong>
            <span class="li-sub">${[p.batiment ? 'Bât. ' + esc(p.batiment) : '', p.etage ? esc(p.etage) : '', p.surface ? esc(p.surface) + ' m²' : ''].filter(Boolean).join(' · ') || '—'}</span>
            <span class="li-sub">${p.plombMesures.length} mesure(s) plomb</span>
          </span>
        </button>
        <button type="button" class="del" data-action="del-piece" data-id="${ch.id}" data-pid="${p.id}" title="Supprimer la pièce">×</button>
      </li>`).join('')}
    </ul>`}
  </section>`;
}

function screenPiece(ch, pid) {
  const p = getPiece(ch, pid);
  if (!p) return '<p class="empty">Pièce introuvable.</p>';
  return `
  <section class="card">
    <div class="card-head"><h3>${esc(p.nom)}</h3>${p.surface ? `<span class="chip">${esc(p.surface)} m²</span>` : ''}</div>
    <p class="li-sub" style="margin:0">${[p.batiment ? 'Bâtiment ' + esc(p.batiment) : '', p.etage ? 'Étage ' + esc(p.etage) : ''].filter(Boolean).join(' · ') || '—'}</p>
  </section>

  <section class="card">
    <div class="card-head"><h3>Plomb — mesures XRF (${p.plombMesures.length})</h3><span class="chip">seuil ${SEUIL_PLOMB} mg/cm²</span></div>
    <form data-form="mesure" data-id="${ch.id}" data-pid="${pid}">
      <div class="grid2">
        <div><label>Zone</label>
          <select name="zone" id="m-zone">
            <option value="">(choisir…)</option>
            ${LOCALISATIONS_PLOMB.map((l) => `<option>${esc(l)}</option>`).join('')}
            <option value="__autre">Autre (à préciser)…</option>
          </select>
          <input name="zoneAutre" id="m-zone-autre" placeholder="Précisez la zone" style="display:none;margin-top:6px">
        </div>
        <div><label>Localisation / paroi</label>
          <select name="localisation" id="m-localisation">
            <option value="">(choisir…)</option>
            ${PAROIS.map((l) => `<option>${esc(l)}</option>`).join('')}
            <option value="__autre">Autre (à préciser)…</option>
          </select>
          <input name="localisationAutre" id="m-localisation-autre" placeholder="Précisez la paroi" style="display:none;margin-top:6px">
        </div>
      </div>
      <div class="grid2">
        <div><label>Support / revêtement</label>
          <select name="support" id="m-support">
            <option value="">(choisir…)</option>
            ${SUPPORTS.map((s) => `<option>${esc(s)}</option>`).join('')}
            <option value="__autre">Autre (à préciser)…</option>
          </select>
          <input name="supportAutre" id="m-support-autre" placeholder="Précisez le support" style="display:none;margin-top:6px">
        </div>
        <div><label>Valeur (mg/cm²)</label>
          <select name="valeur" id="m-valeur">
            <option value="">(choisir…)</option>
            ${VALEURS.map((v) => `<option value="${v}">${v}</option>`).join('')}
            <option value="__autre">Autre (à préciser)…</option>
          </select>
          <input name="valeurAutre" id="m-valeur-autre" type="number" step="0.01" min="0" placeholder="valeur en mg/cm²" style="display:none;margin-top:6px">
        </div>
      </div>
      <label>État</label>
      <select name="etat" id="m-etat">
        <option value="">(choisir…)</option>
        ${ETATS_MESURE.map((e) => `<option>${esc(e)}</option>`).join('')}
        <option value="__autre">Autre (à préciser)…</option>
      </select>
      <input name="etatAutre" id="m-etat-autre" placeholder="Précisez l'état" style="display:none;margin-top:6px">
      <label>Commentaire</label>
      <textarea name="commentaire" rows="2"></textarea>
      <div class="row end"><button type="button" class="btn primary" data-action="add-mesure">Ajouter la mesure</button></div>
    </form>
    <ul class="list">
    ${p.plombMesures.map((m) => {
      const val = parseFloat(m.valeur) || 0;
      const dep = val >= SEUIL_PLOMB;
      return `
      <li class="block">
        <div class="el-head"><strong>${esc((m.zone ? 'Zone ' + m.zone + ' — ' : '') + (m.localisation || 'Mesure'))}</strong>${dep ? '<span class="badge bad">≥ 1 mg/cm²</span>' : '<span class="badge ok">&lt; 1 mg/cm²</span>'}</div>
        <p class="li-sub" style="margin:4px 0"><b>${val.toFixed(2)} mg/cm²</b>${m.support ? ' · ' + esc(m.support) : ''}${m.etat ? ' · état : ' + esc(m.etat) : ''}</p>
        ${m.commentaire ? `<p class="li-sub" style="margin:2px 0">${esc(m.commentaire)}</p>` : ''}
        <div class="thumbs">${(m.photos || []).map((id) => `<img data-photoid="${id}" data-action="view-photo" data-photo="${id}" alt="photo">`).join('')}</div>
        <div class="row">
          <button type="button" class="btn ghost sm" data-action="mesure-photo" data-id="${ch.id}" data-pid="${pid}" data-mid="${m.id}">+ Photo</button>
          <button type="button" class="btn ghost sm danger" data-action="del-mesure" data-id="${ch.id}" data-pid="${pid}" data-mid="${m.id}">Supprimer</button>
        </div>
      </li>`;
    }).join('')}
    </ul>
  </section>`;
}

function screenPrelevements(ch) {
  return `
  <section class="card">
    <div class="card-head"><h3>Prélèvement standalone</h3></div>
    <form data-form="prelevement" data-id="${ch.id}">
      <div class="grid2">
        <div><label>Pièce</label><select name="pieceId"><option value="">(hors pièce)</option>${ch.pieces.map((p) => `<option value="${p.id}">${esc(p.nom)}</option>`).join('')}</select></div>
        <div><label>Matériau</label>
          <select name="materiau" id="prel-materiau">
            ${MATERIAUX_PRELEVEMENT.map((m) => `<option>${esc(m)}</option>`).join('')}
            <option value="__autre">Autre (préciser)…</option>
          </select>
          <input name="materiauAutre" id="prel-materiau-autre" placeholder="Précisez le matériau" style="display:none;margin-top:6px">
        </div>
      </div>
      <div class="grid2">
        <div><label>Date de prélèvement</label><input type="date" name="datePrel" value="${today()}"></div>
        <div><label>Laboratoire</label><input name="labo" placeholder="ex: Eurofins"></div>
      </div>
      <label>Description du prélèvement</label>
      <textarea name="description" rows="2" placeholder="ex: angle nord-ouest du séjour, sous la fenêtre"></textarea>
      ${ch.plans.length ? `
      <label>Plan — touchez le plan pour localiser le prélèvement</label>
      <select id="prel-plan-select">${ch.plans.map((pl) => `<option value="${pl.id}">${esc(pl.name)} (${pl.pageCount} p.)</option>`).join('')}</select>
      <div id="prel-plan-viewer" class="plan-viewer small"></div>
      <p class="li-sub" id="prel-plan-pos" style="margin-top:6px">Position : non définie</p>` : '<p class="li-sub">Aucun plan PDF importé pour ce chantier (voir le menu « Plans PDF » du chantier).</p>'}
      <div class="row end"><button type="button" class="btn primary" data-action="add-prelevement">Ajouter</button></div>
    </form>
  </section>
  <section class="card">
    <div class="card-head"><h3>Prélèvements (${ch.prelevements.length})</h3></div>
    ${ch.prelevements.length === 0 ? '<p class="empty">Aucun prélèvement.</p>' : `
    <ul class="list">
      ${ch.prelevements.slice().sort((a, b) => a.ref.localeCompare(b.ref)).map((p) => `
      <li class="block">
        <div class="el-head"><strong>${esc(p.ref)}</strong> ${badgeResultat(p.resultat)}</div>
        <p class="li-sub" style="margin:4px 0">${esc(p.materiau)}${p.pieceNom ? ' · ' + esc(p.pieceNom) : ''} · prélevé le ${fmtDate(p.datePrel)}</p>
        ${p.description ? `<p class="li-sub" style="margin:2px 0">Description : ${esc(p.description)}</p>` : ''}
        ${p.plan ? `<p class="li-sub" style="margin:2px 0">Plan : <button type="button" class="linklike" data-action="open-plan" data-id="${ch.id}" data-planid="${esc(p.plan.planId)}">${esc(planName(ch, p.plan.planId))}</button> — page ${p.plan.page} (${Math.round(p.plan.x * 100)}%, ${Math.round(p.plan.y * 100)}%)</p>` : ''}
        <div class="grid2">
          <div><label>Laboratoire</label><input data-autosave="labo" data-ch="${ch.id}" data-ref="${esc(p.ref)}" value="${esc(p.labo || '')}"></div>
          <div><label>Résultat du labo</label>
            <select data-autosave="resultat" data-ch="${ch.id}" data-ref="${esc(p.ref)}">
              <option value="en_attente" ${p.resultat === 'en_attente' ? 'selected' : ''}>En attente</option>
              <option value="positif" ${p.resultat === 'positif' ? 'selected' : ''}>Positif (amiante détectée)</option>
              <option value="negatif" ${p.resultat === 'negatif' ? 'selected' : ''}>Négatif</option>
            </select>
          </div>
        </div>
        <div class="thumbs">${(p.photos || []).map((id) => `<img data-photoid="${id}" data-action="view-photo" data-photo="${id}" alt="photo">`).join('')}</div>
        <div class="row">
          <button type="button" class="btn ghost sm" data-action="prelevement-photo" data-id="${ch.id}" data-ref="${esc(p.ref)}">+ Photo</button>
          <button type="button" class="btn ghost sm danger" data-action="del-prelevement" data-id="${ch.id}" data-ref="${esc(p.ref)}">Supprimer</button>
        </div>
      </li>`).join('')}
    </ul>`}
  </section>`;
}

function screenPhotos(ch) {
  const refs = allPhotoRefs(ch);
  return `
  <section class="card">
    <div class="card-head"><h3>Photos du chantier (${refs.length})</h3></div>
    ${refs.length === 0
      ? '<p class="empty">Aucune photo. Ajoutez-en depuis une pièce avec le bouton « + Photo ».</p>'
      : `<div class="gallery">${refs.map((id) => `
        <div class="gitem">
          <img data-photoid="${id}" data-action="view-photo" data-photo="${id}" alt="photo">
          <button type="button" class="del" data-action="del-photo" data-id="${ch.id}" data-photo="${id}" title="Supprimer">×</button>
        </div>`).join('')}</div>`}
  </section>`;
}

function buildSynthese(ch) {
  const L = [];
  L.push('RELEVÉ DE REPÉRAGE AMIANTE & PLOMB — AVANT TRAVAUX');
  L.push('Généré le ' + new Date().toLocaleString('fr-FR'));
  L.push('');
  L.push('Chantier : ' + (ch.ref || '—'));
  L.push('Adresse : ' + [ch.adresse, ch.cp, ch.ville].filter(Boolean).join(', '));
  L.push('Client : ' + (ch.client || '—') + (ch.tel ? ' (' + ch.tel + ')' : ''));
  L.push('Date de visite : ' + fmtDate(ch.dateVisite));
  L.push('Type de bien : ' + (ch.typeBien || '—'));
  L.push('Objet des travaux : ' + (ch.objet || '—'));
  L.push('Diagnostiqueur : ' + (ch.diagnostiqueur || '—'));
  L.push('');
  ch.pieces.forEach((p) => {
    L.push('— Pièce : ' + p.nom + (p.surface ? ' (' + p.surface + ' m²)' : '') + (p.batiment ? ' — bât. ' + p.batiment : '') + (p.etage ? ', étage ' + p.etage : ''));
    L.push('  Amiante : ' + (p.amianteEffectue ? 'repérage effectué' : 'repérage NON effectué'));
    p.elements.forEach((e) => {
      const prel = e.prelevementRef ? getPrel(ch, e.prelevementRef) : null;
      L.push('    • ' + e.categorie + (e.description ? ' — ' + e.description : '') +
        ' | état : ' + (e.etat || '—') +
        (prel ? ' | prélèvement ' + prel.ref + ' : ' + RESULTATS[prel.resultat] : ' | pas de prélèvement') +
        (e.photos && e.photos.length ? ' | ' + e.photos.length + ' photo(s)' : ''));
    });
    if (p.plombMesures.length) {
      const max = Math.max(...p.plombMesures.map((m) => parseFloat(m.valeur) || 0));
      L.push('  Plomb : ' + p.plombMesures.length + ' mesure(s), max ' + max.toFixed(2) + ' mg/cm²' +
        (max >= SEUIL_PLOMB ? ' — DÉPASSEMENT du seuil de ' + SEUIL_PLOMB + ' mg/cm²' : ''));
      p.plombMesures.forEach((m) => {
        const v = parseFloat(m.valeur) || 0;
        const loc = (m.zone ? 'zone ' + m.zone + (m.localisation ? ' — ' : '') : '') + (m.localisation || 'mesure');
        L.push('    • ' + loc + ' : ' + v.toFixed(2) + ' mg/cm²' +
          (m.support ? ' (' + m.support + ')' : '') + (m.etat ? ' | état : ' + m.etat : '') + (v >= SEUIL_PLOMB ? '  [≥ ' + SEUIL_PLOMB + ' mg/cm²]' : ''));
      });
    } else {
      L.push('  Plomb : aucune mesure');
    }
    L.push('');
  });
  const enAttente = ch.prelevements.filter((p) => p.resultat === 'en_attente');
  L.push('Prélèvements en attente de résultat : ' + (enAttente.length ? enAttente.map((p) => p.ref + ' (' + p.materiau + (p.description ? ', ' + p.description : '') + ')' + (p.plan ? ' — plan « ' + (planName(ch, p.plan.planId) || '?') + ' » p.' + p.plan.page : '')).join(' ; ') : 'aucun'));
  L.push('');
  L.push('Avertissement : relevé terrain d’aide au repérage, à confronter aux résultats du laboratoire accrédité et à intégrer au rapport réglementaire.');
  return L.join('\n');
}

function screenSynthese(ch) {
  const txt = buildSynthese(ch);
  return `
  <section class="card">
    <div class="card-head"><h3>Synthèse du chantier</h3></div>
    <div class="row" style="margin-top:0">
      <button type="button" class="btn primary sm" data-action="synth-copy" data-id="${ch.id}">Copier</button>
      <button type="button" class="btn ghost sm" data-action="synth-share" data-id="${ch.id}">Partager…</button>
      <button type="button" class="btn ghost sm" data-action="synth-txt" data-id="${ch.id}">Télécharger .txt</button>
      <button type="button" class="btn ghost sm" data-action="export-chantier" data-id="${ch.id}">Exporter JSON</button>
      <button type="button" class="btn primary sm" data-action="synth-docx" data-id="${ch.id}">Word (.docx)</button>
    </div>
    <pre class="synthese">${esc(txt)}</pre>
  </section>`;
}

/* ---------- plans PDF ---------- */
function planName(ch, planId) {
  const pl = (ch.plans || []).find((x) => x.id === planId);
  return pl ? pl.name : '';
}
function nbMarkers(ch, planId) {
  return ch.prelevements.filter((p) => p.plan && p.plan.planId === planId).length;
}
function screenPlans(ch) {
  return `
  <section class="card">
    <div class="card-head"><h3>Plans du chantier (${ch.plans.length})</h3></div>
    <div class="row" style="margin-top:0">
      <button type="button" class="btn primary sm" data-action="upload-plan" data-id="${ch.id}">+ Importer un plan (PDF ou image)</button>
    </div>
    ${ch.plans.length === 0 ? '<p class="empty">Aucun plan. Importez un PDF (plan de masse, plan de niveau, coupe…) ou une photo (plan pris en photo) pour localiser les prélèvements en touchant le plan.</p>' : `
    <ul class="list">
      ${ch.plans.map((pl) => `
      <li>
        <button type="button" class="list-item" data-action="open-plan" data-id="${ch.id}" data-planid="${pl.id}">
          <span class="li-main">
            <strong>${esc(pl.name)}</strong>
            <span class="li-sub">${pl.kind === 'image' ? 'image' : pl.pageCount + ' page(s)'} · ${nbMarkers(ch, pl.id)} prélèvement(s) localisé(s)</span>
          </span>
        </button>
        <button type="button" class="del" data-action="del-plan" data-id="${ch.id}" data-planid="${pl.id}" title="Supprimer le plan">×</button>
      </li>`).join('')}
    </ul>`}
  </section>`;
}
function screenPlan(ch, planId) {
  const pl = ch.plans.find((x) => x.id === planId);
  if (!pl) return '<p class="empty">Plan introuvable.</p>';
  return `
  <section class="card">
    <div class="card-head"><h3>${esc(pl.name)}</h3><span class="chip">${pl.pageCount} page(s)</span></div>
    <div id="plan-viewer" class="plan-viewer" data-planid="${pl.id}"></div>
    <p class="li-sub" style="margin-top:8px">Les repères sont les prélèvements localisés. Touchez un repère pour retirer sa localisation.</p>
  </section>`;
}
function prelPlanPick(pos) {
  PENDING_PLAN_POS = pos;
  const lbl = $('#prel-plan-pos');
  if (lbl) lbl.textContent = 'Position : page ' + pos.page + ' (' + Math.round(pos.x * 100) + '%, ' + Math.round(pos.y * 100) + '%)';
  const viewer = $('#prel-plan-viewer');
  if (viewer) {
    viewer.querySelectorAll('.plan-marker.temp').forEach((n) => n.remove());
    const overlay = viewer.querySelector('.plan-page[data-page="' + pos.page + '"] .plan-overlay');
    if (overlay) {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'plan-marker temp';
      dot.style.left = (pos.x * 100) + '%';
      dot.style.top = (pos.y * 100) + '%';
      dot.textContent = 'ici';
      overlay.appendChild(dot);
    }
  }
}
async function mountPlanViewer(container, ch, planId, opts) {
  const pl = (ch.plans || []).find((x) => x.id === planId);
  if (!pl) { container.innerHTML = '<p class="empty">Plan introuvable.</p>'; return; }
  container.innerHTML = '<p class="empty">Chargement du plan…</p>';
  const markers = ch.prelevements.filter((p) => p.plan && p.plan.planId === planId);
  const finishPage = (wrap, overlay, pageNum) => {
    markers.filter((mk) => mk.plan.page === pageNum).forEach((mk) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'plan-marker';
      dot.style.left = (mk.plan.x * 100) + '%';
      dot.style.top = (mk.plan.y * 100) + '%';
      dot.textContent = mk.ref;
      dot.title = 'Retirer la localisation de ' + mk.ref;
      dot.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (opts.interactive) return;
        if (confirm('Retirer la localisation du prélèvement ' + mk.ref + ' sur ce plan ?')) {
          mk.plan = null;
          save();
          render();
        }
      });
      overlay.appendChild(dot);
    });
    if (opts.interactive) {
      overlay.addEventListener('click', (ev) => {
        const rect = overlay.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        let x = (ev.clientX - rect.left) / rect.width;
        let y = (ev.clientY - rect.top) / rect.height;
        if (!isFinite(x) || !isFinite(y)) return;
        x = Math.min(1, Math.max(0, x));
        y = Math.min(1, Math.max(0, y));
        opts.onPick({ planId, page: pageNum, x, y });
      });
    }
  };
  try {
    const rec = await getFile(pl.fileId);
    if (!rec) throw new Error('fichier introuvable');
    container.innerHTML = '';
    if (pl.kind === 'image') {
      const wrap = document.createElement('div');
      wrap.className = 'plan-page';
      wrap.dataset.page = '1';
      const img = document.createElement('img');
      img.style.width = '100%';
      img.style.display = 'block';
      img.src = URL.createObjectURL(rec.blob);
      const overlay = document.createElement('div');
      overlay.className = 'plan-overlay';
      wrap.appendChild(img);
      wrap.appendChild(overlay);
      finishPage(wrap, overlay, 1);
      container.appendChild(wrap);
      return;
    }
    if (!window.pdfjsLib) { container.innerHTML = '<p class="empty">Lecteur PDF indisponible (vendor/pdf.min.js manquant).</p>'; return; }
    const buf = await rec.blob.arrayBuffer();
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(2, Math.max(0.5, (container.clientWidth || 600) / base.width));
      const viewport = page.getViewport({ scale });
      const wrap = document.createElement('div');
      wrap.className = 'plan-page';
      wrap.dataset.page = String(pageNum);
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
      const overlay = document.createElement('div');
      overlay.className = 'plan-overlay';
      wrap.appendChild(canvas);
      wrap.appendChild(overlay);
      finishPage(wrap, overlay, pageNum);
      container.appendChild(wrap);
    }
  } catch (e) {
    container.innerHTML = '<p class="empty">Erreur de lecture du plan : ' + esc(e.message) + '</p>';
  }
}

/* ---------- export Word (.docx) ---------- */
function xmlEsc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function wP(txt, style) {
  return '<w:p>' + (style ? '<w:pPr><w:pStyle w:val="' + style + '"/></w:pPr>' : '') +
    '<w:r><w:t xml:space="preserve">' + xmlEsc(txt) + '</w:t></w:r></w:p>';
}
function wCell(txt, bold) {
  return '<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/></w:tcPr><w:p><w:r><w:rPr>' + (bold ? '<w:b/>' : '') + '</w:rPr><w:t xml:space="preserve">' + xmlEsc(txt) + '</w:t></w:r></w:p></w:tc>';
}
function wTbl(headers, rows) {
  let s = wTblOpen();
  s += '<w:tr>' + headers.map((h) => wCell(h, true)).join('') + '</w:tr>';
  rows.forEach((r) => { s += '<w:tr>' + r.map((c) => wCell(c, false)).join('') + '</w:tr>'; });
  return s + '</w:tbl>';
}
let docPrCounter = 100;
function wDrawing(relId, cx, cy, name) {
  const id = ++docPrCounter;
  return '<w:r><w:drawing>' +
    '<wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">' +
    '<wp:extent cx="' + cx + '" cy="' + cy + '"/>' +
    '<wp:effectExtent l="0" t="0" r="0" b="0"/>' +
    '<wp:docPr id="' + id + '" name="' + xmlEsc(name) + '"/>' +
    '<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>' +
    '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
    '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
    '<pic:nvPicPr><pic:cNvPr id="' + id + '" name="' + xmlEsc(name) + '"/><pic:cNvPicPr/></pic:nvPicPr>' +
    '<pic:blipFill><a:blip r:embed="' + relId + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
    '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>' +
    '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
}
function wImagePara(relId, cx, cy, name) {
  return '<w:p>' + wDrawing(relId, cx, cy, name) + '</w:p>';
}
function wPhotoCell(mediaList) {
  if (!mediaList || !mediaList.length) return wCell('—', false);
  const paras = mediaList.map((im) => '<w:p>' + wDrawing(im.relId, im.cx, im.cy, im.name) + '</w:p>').join('');
  return '<w:tc><w:tcPr><w:tcW w:w="1500" w:type="dxa"/></w:tcPr>' + paras + '</w:tc>';
}
const W_BORDERS = '<w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((b) => '<w:' + b + ' w:val="single" w:sz="4" w:space="0" w:color="999999"/>').join('') + '</w:tblBorders>';
function wTblOpen() {
  return '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/>' + W_BORDERS + '<w:tblLayout w:type="fixed"/></w:tblPr>';
}
async function imgSize(blob) {
  try {
    const bmp = await Promise.race([createImageBitmap(blob), new Promise((_, rej) => setTimeout(() => rej(new Error('delai')), 5000))]);
    return { w: bmp.width, h: bmp.height };
  } catch (e) {
    try {
      const url = URL.createObjectURL(blob);
      const img = await Promise.race([
        new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('delai')), 5000))
      ]);
      URL.revokeObjectURL(url);
      return { w: img.naturalWidth || 1000, h: img.naturalHeight || 750 };
    } catch (e2) { return { w: 1000, h: 750 }; }
  }
}
function drawMarkers(ctx, W, H, list) {
  list.forEach((m) => {
    const x = m.plan.x * W;
    const y = m.plan.y * H;
    const r = Math.max(14, W * 0.018);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(179,38,30,0.92)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold ' + Math.max(16, Math.round(W * 0.028)) + 'px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(m.ref, x, y);
  });
}
async function buildDocxBlob(ch) {
  if (!window.JSZip) throw new Error('JSZip indisponible');
  if (!window.pdfjsLib) throw new Error('lecteur PDF indisponible');
  const zip = new JSZip();
  const images = [];
  const imgRels = [];
  let imgN = 0;
  for (const pl of (ch.plans || [])) {
    const markers = ch.prelevements.filter((p) => p.plan && p.plan.planId === pl.id);
    if (!markers.length) continue;
    const rec = await getFile(pl.fileId);
    if (!rec) continue;
    if (pl.kind === 'image') {
      imgN++;
      const name = 'image' + imgN + '.jpg';
      const sz = await imgSize(rec.blob);
      let outBlob = rec.blob;
      try {
        const bmp = await createImageBitmap(rec.blob);
        const canvas = document.createElement('canvas');
        canvas.width = sz.w;
        canvas.height = sz.h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(bmp, 0, 0, sz.w, sz.h);
        drawMarkers(ctx, sz.w, sz.h, markers.filter((m) => m.plan.page === 1));
        outBlob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
      } catch (e) { /* image telle quelle si le décodage échoue */ }
      zip.file('word/media/' + name, outBlob || rec.blob);
      const cx = 5943600;
      images.push({
        relId: 'rIdImg' + imgN, name, cx, cy: Math.round(cx * sz.h / sz.w), planId: pl.id, planName: pl.name, page: 1,
        refs: markers.map((m) => m.ref + ' (' + Math.round(m.plan.x * 100) + '%, ' + Math.round(m.plan.y * 100) + '%)').join(', ')
      });
      imgRels.push({ relId: 'rIdImg' + imgN, name });
      continue;
    }
    const buf = await rec.blob.arrayBuffer();
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
    const pagesWith = [...new Set(markers.map((m) => m.plan.page))].sort((a, b) => a - b);
    for (const pageNum of pagesWith) {
      const page = await pdf.getPage(pageNum);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(2.5, 1000 / base.width);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
      drawMarkers(canvas.getContext('2d'), canvas.width, canvas.height, markers.filter((m) => m.plan.page === pageNum));
      const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
      if (!blob) continue;
      imgN++;
      const name = 'image' + imgN + '.jpg';
      zip.file('word/media/' + name, blob);
      const cx = 5943600;
      const cy = Math.round(cx * canvas.height / canvas.width);
      images.push({
        relId: 'rIdImg' + imgN, name, cx, cy, planId: pl.id, planName: pl.name, page: pageNum,
        refs: markers.filter((m) => m.plan.page === pageNum).map((m) => m.ref + ' (' + Math.round(m.plan.x * 100) + '%, ' + Math.round(m.plan.y * 100) + '%)').join(', ')
      });
      imgRels.push({ relId: 'rIdImg' + imgN, name });
    }
  }
  // photos (prélèvements, mesures, matériaux) -> media du docx
  const photoMediaOf = async (photoIds) => {
    const out = [];
    for (const pid of (photoIds || [])) {
      const b = await getPhoto(pid).catch(() => null);
      if (!b) continue;
      imgN++;
      const ext = b.type === 'image/png' ? 'png' : 'jpg';
      const name = 'image' + imgN + '.' + ext;
      zip.file('word/media/' + name, b);
      const sz = await imgSize(b);
      const cx = 822960;
      out.push({ relId: 'rIdImg' + imgN, name, cx, cy: Math.round(cx * sz.h / sz.w) });
      imgRels.push({ relId: 'rIdImg' + imgN, name });
    }
    return out;
  };
  for (const pr of ch.prelevements) pr.photoMedia = await photoMediaOf(pr.photos);
  for (const pc of ch.pieces) {
    for (const m of pc.plombMesures) m.photoMedia = await photoMediaOf(m.photos);
    for (const el of pc.elements) el.photoMedia = await photoMediaOf(el.photos);
  }
  const body = [];
  body.push(wP('RELEVÉ DE REPÉRAGE AMIANTE & PLOMB — AVANT TRAVAUX', 'Heading1'));
  body.push(wP('Document généré le ' + new Date().toLocaleString('fr-FR') + ' (application DiagTravaux)'));
  body.push(wP(''));
  body.push(wP('1. Chantier', 'Heading1'));
  body.push(wTbl(['Champ', 'Valeur'], [
    ['Référence', ch.ref || '—'],
    ['Adresse', [ch.adresse, ch.cp, ch.ville].filter(Boolean).join(', ')],
    ['Client / demandeur', (ch.client || '—') + (ch.tel ? ' — ' + ch.tel : '')],
    ['Date de visite', fmtDate(ch.dateVisite)],
    ['Type de bien', ch.typeBien || '—'],
    ['Objet des travaux', ch.objet || '—'],
    ['Diagnostiqueur', ch.diagnostiqueur || '—']
  ]));
  body.push(wP(''));
  body.push(wP('2. Prélèvements', 'Heading1'));
  if (ch.prelevements.length) {
    let t = wTblOpen();
    t += '<w:tr>' + ['Réf.', 'Matériau', 'Pièce', 'Photos'].map((h) => wCell(h, true)).join('') + '</w:tr>';
    ch.prelevements.slice().sort((a, b) => a.ref.localeCompare(b.ref)).forEach((pr) => {
      t += '<w:tr>' + wCell(pr.ref, false) + wCell(pr.materiau || '', false) + wCell(pr.pieceNom || '', false) + wPhotoCell(pr.photoMedia) + '</w:tr>';
    });
    body.push(t + '</w:tbl>');
    const locs = ch.prelevements.filter((p) => p.plan)
      .map((p) => p.ref + ' → « ' + (planName(ch, p.plan.planId) || '?') + ' » p.' + p.plan.page + ' (' + Math.round(p.plan.x * 100) + '%, ' + Math.round(p.plan.y * 100) + '%)');
    if (locs.length) body.push(wP('Localisations sur plan : ' + locs.join(' ; ')));
  } else body.push(wP('Aucun prélèvement.'));
  body.push(wP(''));
  body.push(wP('3. Repérage par pièce', 'Heading1'));
  ch.pieces.forEach((pc) => {
    body.push(wP('Pièce : ' + pc.nom + (pc.surface ? ' (' + pc.surface + ' m²)' : '') + (pc.batiment ? ' — bâtiment ' + pc.batiment : '') + (pc.etage ? ', étage ' + pc.etage : ''), 'Heading2'));
    if (pc.elements.length) {
      body.push(wP('Amiante — matériaux repérés :'));
      body.push(wTbl(['Catégorie', 'Description', 'État', 'Commentaire', 'Prélèvement', 'Résultat labo', 'Photos'],
        pc.elements.map((e) => {
          const prel = e.prelevementRef ? getPrel(ch, e.prelevementRef) : null;
          return [e.categorie || '', e.description || '', e.etat || '', e.commentaire || '', prel ? prel.ref : '—', prel ? (RESULTATS[prel.resultat] || '') : '—', String((e.photos || []).length)];
        })));
    }
    if (pc.plombMesures.length) {
      body.push(wP('Plomb — mesures XRF (seuil ' + SEUIL_PLOMB + ' mg/cm²) :'));
      let t = wTblOpen();
      t += '<w:tr>' + ['Zone', 'Localisation', 'Support', 'Valeur (mg/cm²)', 'État', 'Commentaire', 'Photos'].map((h) => wCell(h, true)).join('') + '</w:tr>';
      pc.plombMesures.forEach((m) => {
        const v = parseFloat(m.valeur) || 0;
        t += '<w:tr>' + wCell(m.zone || '', false) + wCell(m.localisation || '', false) + wCell(m.support || '', false) +
          wCell(v.toFixed(2) + (v >= SEUIL_PLOMB ? ' (DÉPASSÉ)' : ''), false) + wCell(m.etat || '', false) + wCell(m.commentaire || '', false) + wPhotoCell(m.photoMedia) + '</w:tr>';
      });
      body.push(t + '</w:tbl>');
    } else body.push(wP('Plomb : aucune mesure.'));
    body.push(wP(''));
  });
  body.push(wP('4. Tableau récapitulatif des mesures plomb', 'Heading1'));
  const allMesures = [];
  ch.pieces.forEach((pc) => pc.plombMesures.forEach((m) => allMesures.push({ pc, m })));
  if (allMesures.length) {
    let t = wTblOpen();
    t += '<w:tr>' + ['Bâtiment', 'Étage', 'Pièce', 'Zone', 'Localisation', 'Support', 'Valeur', 'Photos'].map((h) => wCell(h, true)).join('') + '</w:tr>';
    allMesures.forEach(({ pc, m }) => {
      const v = parseFloat(m.valeur) || 0;
      t += '<w:tr>' + wCell(pc.batiment || '', false) + wCell(pc.etage || '', false) + wCell(pc.nom || '', false) + wCell(m.zone || '', false) +
        wCell(m.localisation || '', false) + wCell(m.support || '', false) + wCell(v.toFixed(2) + ' mg/cm²' + (v >= SEUIL_PLOMB ? ' DÉPASSÉ' : ''), false) + wPhotoCell(m.photoMedia) + '</w:tr>';
    });
    body.push(t + '</w:tbl>');
  } else body.push(wP('Aucune mesure plomb.'));
  body.push(wP(''));
  body.push(wP('5. Plans et localisations des prélèvements', 'Heading1'));
  if (!(ch.plans || []).length) body.push(wP('Aucun plan importé.'));
  (ch.plans || []).forEach((pl) => {
    const imgs = images.filter((i) => i.planId === pl.id);
    if (!imgs.length) { body.push(wP(pl.name + ' : aucun prélèvement localisé sur ce plan.')); return; }
    body.push(wP(pl.name + ' (' + pl.pageCount + ' page(s))', 'Heading2'));
    imgs.forEach((im) => {
      body.push(wImagePara(im.relId, im.cx, im.cy, im.name));
      body.push(wP('Page ' + im.page + ' — repères : ' + im.refs));
    });
  });
  body.push(wP(''));
  body.push(wP('6. Synthèse', 'Heading1'));
  buildSynthese(ch).split('\n').forEach((line) => body.push(wP(line === '' ? ' ' : line)));
  body.push(wP(''));
  body.push(wP('Avertissement : relevé terrain d’aide au repérage, à confronter aux résultats du laboratoire accrédité (COFRAC) et à intégrer au rapport réglementaire.'));
  const documentXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<w:body>' + body.join('') +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>' +
    '</w:body></w:document>';
  const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>';
  const docRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    imgRels.map((im) => '<Relationship Id="' + im.relId + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/' + im.name + '"/>').join('') +
    '</Relationships>';
  const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Default Extension="jpg" ContentType="image/jpeg"/>' +
    '<Default Extension="png" ContentType="image/png"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
    '</Types>';
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:spacing w:before="280" w:after="140"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="34"/><w:szCs w:val="34"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:spacing w:before="220" w:after="100"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="27"/><w:szCs w:val="27"/></w:rPr></w:style>' +
    '</w:styles>';
  zip.file('[Content_Types].xml', contentTypes);
  zip.file('_rels/.rels', rels);
  zip.file('word/_rels/document.xml.rels', docRels);
  zip.file('word/document.xml', documentXml);
  zip.file('word/styles.xml', styles);
  return await zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}
async function exportDocx(ch) {
  toast('Génération du document Word…');
  const blob = await buildDocxBlob(ch);
  const name = (ch.ref || 'chantier') + '-synthese.docx';
  const file = new File([blob], name, { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ title: 'Synthèse ' + (ch.ref || ''), files: [file] }); return; } catch (e) { /* partage annulé */ }
  }
  download(name, blob);
}

/* ---------- rendu + routage ---------- */
function parseHash() {
  const raw = (location.hash || '#/').slice(2);
  return raw.split('/').filter(Boolean).map(decodeURIComponent);
}

function render() {
  objectURLs.forEach((u) => URL.revokeObjectURL(u));
  objectURLs = [];
  CURRENT_CH = null;
  const seg = parseHash();
  const app = $('#app');
  const back = $('#btn-back');
  const fab = $('#fab');
  let html = '';
  let title = 'Diag Amiante & Plomb';
  let sub = 'Repérage avant travaux';

  if (seg.length === 0) {
    html = screenHome(); fab.hidden = false; back.hidden = true;
  } else if (seg[0] === 'nouveau') {
    html = screenChantierForm(null); title = 'Nouveau chantier'; fab.hidden = true; back.hidden = false;
  } else if (seg[0] === 'chantier') {
    const ch = getChantier(seg[1]);
    CURRENT_CH = ch || null;
    back.hidden = false; fab.hidden = true;
    if (!ch) {
      html = '<p class="empty">Chantier introuvable.</p>';
    } else {
      const s = seg[2] || 'resume';
      if (s === 'resume') {
        html = screenDashboard(ch); title = ch.ref || 'Chantier';
        sub = [ch.adresse, ch.ville].filter(Boolean).join(', ') || 'Tableau de bord';
      } else if (s === 'edit') {
        html = screenChantierForm(ch); title = 'Modifier le chantier'; sub = ch.ref || '';
      } else if (s === 'pieces') {
        html = screenPieces(ch); title = 'Pièces et repérage plomb'; sub = ch.ref || '';
      } else if (s === 'piece') {
        html = screenPiece(ch, seg[3]);
        const p = getPiece(ch, seg[3]);
        title = p ? p.nom : 'Pièce'; sub = ch.ref || '';
      } else if (s === 'prelevements') {
        html = screenPrelevements(ch); title = 'Prélèvements'; sub = ch.ref || '';
      } else if (s === 'plans') {
        html = screenPlans(ch); title = 'Plans PDF'; sub = ch.ref || '';
      } else if (s === 'plan') {
        html = screenPlan(ch, seg[3]); title = 'Plan'; sub = ch.ref || '';
      } else if (s === 'photos') {
        html = screenPhotos(ch); title = 'Photos'; sub = ch.ref || '';
      } else if (s === 'synthese') {
        html = screenSynthese(ch); title = 'Synthèse'; sub = ch.ref || '';
      } else {
        html = '<p class="empty">Page introuvable.</p>';
      }
    }
  } else {
    html = '<p class="empty">Page introuvable.</p>'; back.hidden = false; fab.hidden = true;
  }

  app.innerHTML = html;
  $('#app-title').textContent = title;
  $('#app-sub').textContent = sub;
  $$('img[data-photoid]', app).forEach((img) => {
    getPhoto(img.dataset.photoid)
      .then((b) => { if (b) { const u = URL.createObjectURL(b); objectURLs.push(u); img.src = u; } })
      .catch(() => {});
  });
  const viewer = $('#plan-viewer');
  if (viewer && CURRENT_CH) mountPlanViewer(viewer, CURRENT_CH, viewer.dataset.planid, { interactive: false });
  const pviewer = $('#prel-plan-viewer');
  if (pviewer && CURRENT_CH && CURRENT_CH.plans.length) {
    const psel = $('#prel-plan-select');
    mountPlanViewer(pviewer, CURRENT_CH, psel ? psel.value : CURRENT_CH.plans[0].id, { interactive: true, onPick: prelPlanPick });
  }
  window.scrollTo(0, 0);
}

/* ---------- actions ---------- */
function saveChantier(form) {
  const id = form.dataset.id;
  const data = Object.fromEntries(new FormData(form).entries());
  let chId = id;
  if (id) {
    Object.assign(getChantier(id), data);
  } else {
    const ch = { id: uid(), createdAt: Date.now(), pieces: [], prelevements: [], ...data };
    DB.chantiers.push(ch);
    chId = ch.id;
  }
  save();
  location.hash = '#/chantier/' + chId;
}

function dispatch(e) {
  const t = e.target.closest('[data-action]');
  if (!t) return;
  const a = t.dataset.action;
  const d = t.dataset;
  const ch = d.id ? getChantier(d.id) : null;

  switch (a) {
    case 'back':
      if (history.length > 1) history.back(); else location.hash = '#/';
      break;
    case 'home': location.hash = '#/'; break;
    case 'goto': location.hash = d.hash; break;
    case 'new-chantier': location.hash = '#/nouveau'; break;
    case 'open-chantier': location.hash = '#/chantier/' + d.id; break;
    case 'del-chantier':
      if (ch && confirm('Supprimer le chantier « ' + (ch.ref || '') + ' » et toutes ses données ?')) {
        DB.chantiers = DB.chantiers.filter((c) => c.id !== ch.id);
        save();
        location.hash = '#/';
      }
      break;
    case 'open-plan': location.hash = '#/chantier/' + d.id + '/plan/' + d.planid; break;
    case 'upload-plan': PENDING_PLAN_CH = d.id; $('#plan-file-input').click(); break;
    case 'del-plan': {
      if (ch && confirm('Supprimer ce plan ? Les localisations de prélèvements associées seront perdues.')) {
        const pl = ch.plans.find((x) => x.id === d.planid);
        ch.plans = ch.plans.filter((x) => x.id !== d.planid);
        ch.prelevements.forEach((p) => { if (p.plan && p.plan.planId === d.planid) p.plan = null; });
        if (pl) delFile(pl.fileId).catch(() => {});
        save(); render();
      }
      break;
    }
    case 'add-piece': {
      const f = $('form[data-form="piece"]');
      const c = f && getChantier(f.dataset.id);
      if (!c) break;
      const fd = new FormData(f);
      const nom = (fd.get('nom') || '').trim();
      if (!nom) { alert('Indiquez un nom de pièce.'); return; }
      let etage = fd.get('etage');
      if (etage === '__autre') etage = (fd.get('etageAutre') || '').trim() || 'Autre';
      c.pieces.push({ id: uid(), nom, surface: fd.get('surface') || '', batiment: (fd.get('batiment') || '').trim(), etage: etage || '', amianteEffectue: false, elements: [], plombMesures: [] });
      save(); render();
      break;
    }
    case 'open-piece': location.hash = '#/chantier/' + d.id + '/piece/' + d.pid; break;
    case 'del-piece': {
      const p = ch && getPiece(ch, d.pid);
      if (p && confirm('Supprimer la pièce « ' + p.nom + ' » ?')) {
        ch.pieces = ch.pieces.filter((x) => x.id !== d.pid);
        ch.prelevements.forEach((pr) => { if (pr.pieceId === d.pid) { pr.pieceId = ''; pr.pieceNom = ''; } });
        save(); render();
      }
      break;
    }
    case 'toggle-amiante': {
      const p = ch && getPiece(ch, d.pid);
      if (p) { p.amianteEffectue = t.checked; save(); }
      break;
    }
    case 'add-element': {
      const f = $('form[data-form="element"]');
      const c = f && getChantier(f.dataset.id);
      const p = c && getPiece(c, f.dataset.pid);
      if (!p) break;
      const fd = new FormData(f);
      let categorie = fd.get('categorie');
      if (categorie === '__autre') categorie = (fd.get('categorieAutre') || '').trim() || 'Autre';
      const el = {
        id: uid(),
        categorie,
        description: fd.get('description') || '',
        etat: fd.get('etat'),
        commentaire: fd.get('commentaire') || '',
        prelevementRef: null,
        photos: []
      };
      if (fd.get('prelevement')) {
        const ref = nextPrelRef(c);
        c.prelevements.push({
          id: uid(), ref, pieceId: p.id, pieceNom: p.nom,
          materiau: el.categorie,
          description: el.description || '',
          datePrel: today(), labo: '', resultat: 'en_attente', commentaire: ''
        });
        el.prelevementRef = ref;
      }
      p.elements.unshift(el);
      save(); render();
      break;
    }
    case 'del-element': {
      const p = ch && getPiece(ch, d.pid);
      const el = p && p.elements.find((x) => x.id === d.eid);
      if (el && confirm('Supprimer ce matériau ?')) {
        const before = allPhotoRefs(ch);
        p.elements = p.elements.filter((x) => x.id !== d.eid);
        save();
        cleanupPhotos(ch, before);
        render();
      }
      break;
    }
    case 'element-photo':
      PENDING_PHOTO = { kind: 'element', chId: d.id, pid: d.pid, eid: d.eid };
      $('#file-input').click();
      break;
    case 'mesure-photo':
      PENDING_PHOTO = { kind: 'mesure', chId: d.id, pid: d.pid, mid: d.mid };
      $('#file-input').click();
      break;
    case 'prelevement-photo':
      PENDING_PHOTO = { kind: 'prelevement', chId: d.id, ref: d.ref };
      $('#file-input').click();
      break;
    case 'view-photo': openLightbox(d.photo); break;
    case 'close-lightbox': { const lb = $('#lightbox'); if (lb) lb.classList.remove('open'); break; }
    case 'del-photo':
      if (ch && confirm('Supprimer cette photo ?')) {
        removePhotoEverywhere(ch, d.photo);
        delPhoto(d.photo).catch(() => {});
        save(); render();
      }
      break;
    case 'add-mesure': {
      const f = $('form[data-form="mesure"]');
      const c = f && getChantier(f.dataset.id);
      const p = c && getPiece(c, f.dataset.pid);
      if (!p) break;
      const fd = new FormData(f);
      let valeur = fd.get('valeur');
      if (valeur === '__autre') valeur = fd.get('valeurAutre');
      valeur = parseFloat(valeur);
      if (isNaN(valeur)) { alert('Indiquez une valeur en mg/cm².'); return; }
      let zone = fd.get('zone');
      if (zone === '__autre') zone = (fd.get('zoneAutre') || '').trim() || 'Autre';
      let localisation = fd.get('localisation');
      if (localisation === '__autre') localisation = (fd.get('localisationAutre') || '').trim() || 'Autre';
      let support = fd.get('support');
      if (support === '__autre') support = (fd.get('supportAutre') || '').trim() || 'Autre';
      let etat = fd.get('etat');
      if (etat === '__autre') etat = (fd.get('etatAutre') || '').trim() || 'Autre';
      p.plombMesures.unshift({
        id: uid(),
        zone: zone || '',
        localisation: localisation || '',
        support: support || '',
        valeur,
        etat: etat || '',
        commentaire: fd.get('commentaire') || '',
        photos: []
      });
      save(); render();
      break;
    }
    case 'del-mesure': {
      const p = ch && getPiece(ch, d.pid);
      const m = p && p.plombMesures.find((x) => x.id === d.mid);
      if (m && confirm('Supprimer cette mesure ?')) {
        const before = allPhotoRefs(ch);
        p.plombMesures = p.plombMesures.filter((x) => x.id !== d.mid);
        save();
        cleanupPhotos(ch, before);
        render();
      }
      break;
    }
    case 'add-prelevement': {
      const f = $('form[data-form="prelevement"]');
      const c = f && getChantier(f.dataset.id);
      if (!c) break;
      const fd = new FormData(f);
      const pieceId = fd.get('pieceId');
      const p = pieceId ? getPiece(c, pieceId) : null;
      let materiau = fd.get('materiau');
      if (materiau === '__autre') materiau = (fd.get('materiauAutre') || '').trim() || 'Autre';
      c.prelevements.push({
        id: uid(), ref: nextPrelRef(c),
        pieceId: pieceId || '', pieceNom: p ? p.nom : '',
        materiau: materiau || '',
        description: fd.get('description') || '',
        datePrel: fd.get('datePrel') || today(),
        labo: fd.get('labo') || '',
        resultat: 'en_attente', commentaire: '',
        plan: PENDING_PLAN_POS ? { planId: PENDING_PLAN_POS.planId, page: PENDING_PLAN_POS.page, x: PENDING_PLAN_POS.x, y: PENDING_PLAN_POS.y } : null
      });
      PENDING_PLAN_POS = null;
      save(); render();
      break;
    }
    case 'del-prelevement':
      if (ch && confirm('Supprimer le prélèvement ' + d.ref + ' ?')) {
        const before = allPhotoRefs(ch);
        ch.prelevements = ch.prelevements.filter((p) => p.ref !== d.ref);
        ch.pieces.forEach((p) => p.elements.forEach((e) => { if (e.prelevementRef === d.ref) e.prelevementRef = null; }));
        save();
        cleanupPhotos(ch, before);
        render();
      }
      break;
    case 'synth-copy': if (ch) copyText(buildSynthese(ch)); break;
    case 'synth-share': if (ch) shareText(ch, buildSynthese(ch)); break;
    case 'synth-txt': if (ch) download((ch.ref || 'chantier') + '-synthese.txt', buildSynthese(ch), 'text/plain; charset=utf-8'); break;
    case 'export-chantier': if (ch) download((ch.ref || 'chantier') + '.json', JSON.stringify(ch, null, 2)); break;
    case 'synth-docx':
      if (ch) exportDocx(ch).catch((err) => alert('Export Word impossible : ' + err.message));
      break;
    case 'export-all': download('diag-amiante-plomb-export.json', JSON.stringify(DB, null, 2)); break;
    case 'import-all': $('#import-file').click(); break;
  }
}

/* ---------- utilitaires partage / export ---------- */
function toast(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2200);
}
function fallbackCopy(t) {
  const ta = document.createElement('textarea');
  ta.value = t;
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); toast('Copié dans le presse-papiers'); }
  catch (e) { toast('Copie impossible'); }
  ta.remove();
}
function copyText(t) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(t).then(() => toast('Copié dans le presse-papiers'), () => fallbackCopy(t));
  } else fallbackCopy(t);
}
function shareText(ch, t) {
  if (navigator.share) {
    navigator.share({ title: 'Synthèse ' + (ch.ref || 'chantier'), text: t }).catch(() => {});
  } else copyText(t);
}
function download(name, data, mime) {
  const b = data instanceof Blob ? data : new Blob([data], { type: mime || 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(b);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* ---------- visionneuse photo ---------- */
function openLightbox(photoId) {
  let lb = $('#lightbox');
  if (!lb) {
    lb = document.createElement('div');
    lb.id = 'lightbox';
    lb.innerHTML = '<img alt="photo"><button type="button" class="lb-close" data-action="close-lightbox">×</button>';
    document.body.appendChild(lb);
    lb.addEventListener('click', (ev) => {
      if (ev.target === lb || ev.target.closest('[data-action="close-lightbox"]')) lb.classList.remove('open');
    });
  }
  getPhoto(photoId).then((b) => {
    if (b) {
      const u = URL.createObjectURL(b);
      objectURLs.push(u);
      lb.querySelector('img').src = u;
      lb.classList.add('open');
    }
  });
}

/* ---------- événements ---------- */
document.addEventListener('click', dispatch);
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id === 'prel-plan-select' && CURRENT_CH) {
    PENDING_PLAN_POS = null;
    const lbl = $('#prel-plan-pos');
    if (lbl) lbl.textContent = 'Position : non définie';
    const viewer = $('#prel-plan-viewer');
    if (viewer) mountPlanViewer(viewer, CURRENT_CH, t.value, { interactive: true, onPick: prelPlanPick });
    return;
  }
  if (t.tagName === 'SELECT' && t.id) {
    const autre = document.getElementById(t.id + '-autre');
    if (autre) {
      autre.style.display = t.value === '__autre' ? 'block' : 'none';
      return;
    }
  }
  if (t.matches && t.matches('[data-autosave]')) {
    const ch = getChantier(t.dataset.ch);
    const p = ch && getPrel(ch, t.dataset.ref);
    if (p) {
      p[t.dataset.autosave] = t.value;
      save();
      if (t.dataset.autosave === 'resultat') render();
    }
    return;
  }
  dispatch(e);
});
document.addEventListener('submit', (e) => {
  const f = e.target;
  if (f.matches && f.matches('form[data-form="chantier"]')) {
    e.preventDefault();
    saveChantier(f);
  } else {
    e.preventDefault();
  }
});
$('#file-input').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file || !PENDING_PHOTO) return;
  const ch = getChantier(PENDING_PHOTO.chId);
  if (!ch) { PENDING_PHOTO = null; return; }
  try {
    const id = await fileToPhotoId(file);
    if (PENDING_PHOTO.kind === 'prelevement') {
      const pr = getPrel(ch, PENDING_PHOTO.ref);
      if (pr) { if (!pr.photos) pr.photos = []; pr.photos.push(id); }
    } else {
      const p = getPiece(ch, PENDING_PHOTO.pid);
      if (p) {
        if (PENDING_PHOTO.kind === 'element') {
          const el = p.elements.find((x) => x.id === PENDING_PHOTO.eid);
          if (el) el.photos.push(id);
        } else {
          const m = p.plombMesures.find((x) => x.id === PENDING_PHOTO.mid);
          if (m) m.photos.push(id);
        }
      }
    }
    save();
  } catch (err) {
    alert('Photo non enregistrée : ' + err.message);
  }
  PENDING_PHOTO = null;
  render();
});
$('#plan-file-input').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  const ch = PENDING_PLAN_CH ? getChantier(PENDING_PLAN_CH) : null;
  PENDING_PLAN_CH = null;
  if (!file || !ch) return;
  try {
    const fileId = uid();
    await putFile(fileId, file);
    if (file.type.startsWith('image/')) {
      ch.plans.push({ id: uid(), name: file.name || 'image.jpg', fileId, kind: 'image', pageCount: 1 });
      save(); render(); toast('Image importée comme plan');
      return;
    }
    if (!window.pdfjsLib) throw new Error('lecteur PDF indisponible');
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
    const buf = await file.slice().arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
    ch.plans.push({ id: uid(), name: file.name || 'plan.pdf', fileId, kind: 'pdf', pageCount: pdf.numPages });
    save(); render(); toast('Plan importé : ' + pdf.numPages + ' page(s)');
  } catch (err) {
    alert('Import du plan impossible : ' + err.message);
  }
});
$('#import-file').addEventListener('change', (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const data = JSON.parse(r.result);
      if (!data || !Array.isArray(data.chantiers)) throw new Error('format');
      if (confirm('Remplacer toutes les données actuelles par cet import ?')) {
        DB = data;
        save();
        render();
        toast('Import effectué');
      }
    } catch (err) {
      alert('Fichier JSON invalide.');
    }
  };
  r.readAsText(f);
});
$('#btn-back').addEventListener('click', () => {
  if (history.length > 1) history.back(); else location.hash = '#/';
});
$('#fab').addEventListener('click', () => { location.hash = '#/nouveau'; });
window.addEventListener('hashchange', render);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}

render();
