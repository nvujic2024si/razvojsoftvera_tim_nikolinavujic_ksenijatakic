(function () {
  'use strict';
  const VK = (window.LMS = window.LMS || {});
  const h = React.createElement;
  const { useEffect, useMemo, useState } = React;

  const uloga = () => localStorage.getItem('lms_uloga');
  const JE_NASTAVNIK = () => uloga() === 'NASTAVNIK';
  const JE_STUDENT = () => uloga() === 'STUDENT';

  const text = (value) => value == null || value === '' ? '-' : String(value);
  const studentName = (p) => [p?.student?.ime, p?.student?.prezime].filter(Boolean).join(' ') || p?.student?.email || 'Nepoznat student';
  // Server vraća PredajaResponse: { predajaId, student, rad: { studentskiRadId,
  // nazivZadatka, grupa: { grupaId, nazivGrupe, termin: { terminId, ucionica,
  // provera: { predmet, rok } } } }, poeni, vremena }
  const grp = (p) => p?.rad?.grupa || p?.grupa || {};
  const term = (p) => grp(p)?.termin || p?.termin || {};
  const provera = (p) => term(p)?.provera || {};
  const predmet = (p) => provera(p)?.predmet || {};
  const rok = (p) => provera(p)?.rok || {};
  const groupName = (p) => grp(p)?.nazivGrupe || '-';
  const taskName = (p) => p?.rad?.nazivZadatka || p?.zadatak?.nazivZadatka || '-';
  const isReviewed = (p) => p?.pregledano === true || p?.poeni !== null && p?.poeni !== undefined;
  const STATUS_LABEL = { NIJE_PREUZEO: 'Nije preuzeo', U_IZRADI: 'U izradi', PREDAT: 'Predat' };
  // "Linija 5" / "Linije 5–9" — opseg linija za komentare (linijaOd–linijaDo).
  const opsegLinija = (c) => {
    const od = Number(c?.linijaOd) || 1;
    const do_ = Number(c?.linijaDo) || od;
    return do_ > od ? `Linije ${od}–${do_}` : `Linija ${od}`;
  };

  // Rekurzivna pretraga fajla po imenu unutar foldera (za serverske TODO
  // komentare — fajl može biti ugnježden, npr. src/Main.java).
  async function nadjiFajlPoImenu(dir, basename, depth = 0) {
    if (!dir || depth > 8) return null;
    try {
      const entries = await window.electronAPI.readDirectory(dir);
      const cilj = String(basename || '').toLowerCase();
      for (const e of entries) {
        if (e.type === 'file' && e.name.toLowerCase() === cilj) return e.path;
      }
      for (const e of entries) {
        if (e.type === 'directory') {
          const nadjeno = await nadjiFajlPoImenu(e.path, basename, depth + 1);
          if (nadjeno) return nadjeno;
        }
      }
    } catch (e) { /* folder nedostupan — preskoči */ }
    return null;
  }

  // =====================================================================
  //  ORGANIZACIONA STRANA (samo nastavnik): predmet -> rok -> provera ->
  //  termin -> grupa -> spisak studenata. Redosled je bitan: svaki sledeći
  //  entitet se vezuje za prethodni preko stranog ključa.
  // =====================================================================
  function Organizacija() {
    const [predmeti, setPredmeti] = useState([]);
    const [rokovi, setRokovi] = useState([]);
    const [provere, setProvere] = useState([]);
    const [termini, setTermini] = useState([]);
    const [grupe, setGrupe] = useState([]);
    const [msg, setMsg] = useState('');
    const [busy, setBusy] = useState(false);
    const [f, setF] = useState({
      predmet: { naziv: '', kod: '', dodelaId: '' },
      rok: { naziv: '', godina: new Date().getFullYear() },
      provera: { tip: 'ISPIT', predmetId: '', rokId: '' },
      termin: { ucionica: '', pocetak: '', kraj: '', proveraId: '' },
      grupa: { naziv: '', terminId: '' },
      spisak: { grupaId: '', indeksi: '' },
    });

    async function load() {
      try {
        const [p, r, v, t, g] = await Promise.all([
          VK.api.request('/predmet/all'), VK.api.request('/rok/all'), VK.api.request('/provera/all'),
          VK.api.request('/termin/all'), VK.api.request('/grupa/all'),
        ]);
        setPredmeti(p || []); setRokovi(r || []); setProvere(v || []); setTermini(t || []); setGrupe(g || []);
      } catch (e) { setMsg('Greška pri učitavanju podataka: ' + e.message); }
    }
    useEffect(() => { load(); }, []);

    const set = (sekcija, polje) => (e) => setF((s) => ({ ...s, [sekcija]: { ...s[sekcija], [polje]: e.target.value } }));
    const TIP_LABELA = { ISPIT: 'Ispit', KOLOKVIJUM: 'Kolokvijum' };
    const nazivProvere = (v) => {
      const predmetNaziv = v.predmet?.nazivPredmeta
        || predmeti.find((x) => String(x.predmetId) === String(v.predmetId ?? v.predmet?.predmetId))?.nazivPredmeta
        || '?';
      const rok = v.rok || {};
      const rokNaziv = rok.nazivRoka
        || rokovi.find((x) => String(x.rokId) === String(v.rokId ?? rok.rokId))?.nazivRoka
        || '?';
      const tip = TIP_LABELA[v.tipProvere] || v.tipProvere || '';
      const godina = rok.godina ? ` ${rok.godina}` : '';
      return [tip, predmetNaziv, `(${rokNaziv}${godina})`].filter(Boolean).join(' — ');
    };
    const nazivTermina = (v) => `${v.ucionica} — ${v.vremePocetka ? new Date(v.vremePocetka).toLocaleString('sr-RS') : ''}`;
    // "Grupa A" može postojati u više termina — detalji uvek sadrže i
    // proveru/predmet, učionicu i vreme da nema zabune.
    const detaljiGrupe = (g) => {
      const t = g.termin || {};
      const v = t.provera || provere.find((x) => String(x.provereId) === String(t.proveraId)) || {};
      const p = v.predmet || {};
      const predmetNaziv = p.nazivPredmeta
        || predmeti.find((x) => String(x.predmetId) === String(v.predmetId ?? p.predmetId))?.nazivPredmeta || '';
      const tip = TIP_LABELA[v.tipProvere] || '';
      const vreme = t.vremePocetka ? new Date(t.vremePocetka).toLocaleString('sr-RS', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
      return [[tip, predmetNaziv].filter(Boolean).join(' '), t.ucionica, vreme].filter(Boolean).join(' — ');
    };
    const nazivGrupe = (g) => [g.nazivGrupe, detaljiGrupe(g)].filter(Boolean).join(' — ');

    async function post(endpoint, body, okMsg) {
      setBusy(true); setMsg('');
      try {
        await VK.api.request(endpoint, { method: 'POST', body: JSON.stringify(body) });
        setMsg(okMsg);
        // Osveži reference (novi entiteti se pojavljuju u selectovima)
        const [p, r, v, t, g] = await Promise.all([
          VK.api.request('/predmet/all'), VK.api.request('/rok/all'), VK.api.request('/provera/all'),
          VK.api.request('/termin/all'), VK.api.request('/grupa/all'),
        ]);
        setPredmeti(p || []); setRokovi(r || []); setProvere(v || []); setTermini(t || []); setGrupe(g || []);
      } catch (e) { setMsg('Greška: ' + (e.message || e)); }
      finally { setBusy(false); }
    }

    const inputStyle = { padding: '8px', background: '#1d2021', color: '#ebdbb2', border: '1px solid #504945', borderRadius: '5px' };
    const labelStyle = { color: '#a89984', fontSize: '12px', display: 'block', margin: '10px 0 4px' };
    const card = { background: '#282828', border: '1px solid #504945', borderRadius: '8px', padding: '16px', marginBottom: '16px' };
    const row = { display: 'flex', gap: '10px', flexWrap: 'wrap' };
    const field = { flex: '1', minWidth: '160px' };

    return h('section', { className: 'react-page' },
      h('div', { className: 'page-heading' }, h('div', null, h('h2', null, 'Organizacija provera'), h('p', null, 'Redom: predmet → ispitni rok → provera → termin → grupa → spisak studenata.'))),
      msg && h('p', { className: 'action-msg' }, msg),

      h('div', { style: card },
        h('h3', { style: { marginTop: 0, color: '#83a598' } }, '1. Predmet'),
        h('div', { style: row },
          h('div', { style: field }, h('label', { style: labelStyle }, 'Naziv predmeta'), h('input', { style: { ...inputStyle, width: '100%' }, value: f.predmet.naziv, onChange: set('predmet', 'naziv'), placeholder: 'npr. Razvoj softvera' })),
          h('div', { style: field }, h('label', { style: labelStyle }, 'Šifra'), h('input', { style: { ...inputStyle, width: '100%' }, value: f.predmet.kod, onChange: set('predmet', 'kod'), placeholder: 'npr. RSI-101' })),
          h('div', { style: { alignSelf: 'end' } }, h('button', { disabled: busy || !f.predmet.naziv || !f.predmet.kod, onClick: () => post('/predmet/add', { nazivPredmeta: f.predmet.naziv, kodPredmeta: f.predmet.kod }, 'Predmet dodat.') }, 'Dodaj predmet'))
        ),
        h('div', { style: { ...row, marginTop: '10px', borderTop: '1px solid #3c3836', paddingTop: '10px' } },
          h('div', { style: field }, h('label', { style: labelStyle }, 'Dodeli predmet sebi (potrebno za spisak i monitoring)'), h('select', { style: { ...inputStyle, width: '100%' }, value: f.predmet.dodelaId, onChange: set('predmet', 'dodelaId') }, h('option', { value: '' }, '— izaberi —'), ...predmeti.map((x) => h('option', { key: x.predmetId, value: x.predmetId }, `${x.nazivPredmeta} (${x.kodPredmeta})`)))),
          h('div', { style: { alignSelf: 'end' } }, h('button', {
            disabled: busy || !f.predmet.dodelaId,
            onClick: async () => {
              setBusy(true); setMsg('');
              try {
                const me = await VK.api.request('/auth/me');
                await VK.api.request('/drzipredmet/add', { method: 'POST', body: JSON.stringify({ nastavnikId: me.korisnikId, predmetId: Number(f.predmet.dodelaId) }) });
                setMsg('Predmet dodeljen.');
              } catch (e) { setMsg('Greška: ' + (e.message || e)); }
              finally { setBusy(false); }
            }
          }, 'Dodeli meni'))
        )
      ),

      h('div', { style: card },
        h('h3', { style: { marginTop: 0, color: '#83a598' } }, '2. Ispitni rok'),
        h('div', { style: row },
          h('div', { style: field }, h('label', { style: labelStyle }, 'Naziv roka'), h('input', { style: { ...inputStyle, width: '100%' }, value: f.rok.naziv, onChange: set('rok', 'naziv'), placeholder: 'npr. Januar' })),
          h('div', { style: { width: '120px' } }, h('label', { style: labelStyle }, 'Godina'), h('input', { style: { ...inputStyle, width: '100%' }, type: 'number', value: f.rok.godina, onChange: set('rok', 'godina') })),
          h('div', { style: { alignSelf: 'end' } }, h('button', { disabled: busy || !f.rok.naziv, onClick: () => post('/rok/add', { nazivRoka: f.rok.naziv, godina: Number(f.rok.godina) }, 'Rok dodat.') }, 'Dodaj rok'))
        )
      ),

      h('div', { style: card },
        h('h3', { style: { marginTop: 0, color: '#83a598' } }, '3. Provera (ispit / kolokvijum)'),
        h('div', { style: row },
          h('div', { style: { width: '140px' } }, h('label', { style: labelStyle }, 'Tip'), h('select', { style: { ...inputStyle, width: '100%' }, value: f.provera.tip, onChange: set('provera', 'tip') }, h('option', { value: 'ISPIT' }, 'ISPIT'), h('option', { value: 'KOLOKVIJUM' }, 'KOLOKVIJUM'))),
          h('div', { style: field }, h('label', { style: labelStyle }, 'Predmet'), h('select', { style: { ...inputStyle, width: '100%' }, value: f.provera.predmetId, onChange: set('provera', 'predmetId') }, h('option', { value: '' }, '— izaberi —'), ...predmeti.map((x) => h('option', { key: x.predmetId, value: x.predmetId }, `${x.nazivPredmeta} (${x.kodPredmeta})`)))),
          h('div', { style: field }, h('label', { style: labelStyle }, 'Ispitni rok'), h('select', { style: { ...inputStyle, width: '100%' }, value: f.provera.rokId, onChange: set('provera', 'rokId') }, h('option', { value: '' }, '— izaberi —'), ...rokovi.map((x) => h('option', { key: x.rokId, value: x.rokId }, `${x.nazivRoka} ${x.godina}`)))),
          h('div', { style: { alignSelf: 'end' } }, h('button', { disabled: busy || !f.provera.predmetId || !f.provera.rokId, onClick: () => post('/provera/add', { tipProvere: f.provera.tip, predmetId: Number(f.provera.predmetId), rokId: Number(f.provera.rokId) }, 'Provera dodata.') }, 'Dodaj proveru'))
        )
      ),

      h('div', { style: card },
        h('h3', { style: { marginTop: 0, color: '#83a598' } }, '4. Termin'),
        h('div', { style: row },
          h('div', { style: field }, h('label', { style: labelStyle }, 'Učionica'), h('input', { style: { ...inputStyle, width: '100%' }, value: f.termin.ucionica, onChange: set('termin', 'ucionica'), placeholder: 'npr. PC-12' })),
          h('div', { style: field }, h('label', { style: labelStyle }, 'Provera'), h('select', { style: { ...inputStyle, width: '100%' }, value: f.termin.proveraId, onChange: set('termin', 'proveraId') }, h('option', { value: '' }, '— izaberi —'), ...provere.map((x) => h('option', { key: x.proveraId, value: x.proveraId }, nazivProvere(x))))),
          h('div', { style: field }, h('label', { style: labelStyle }, 'Početak'), h('input', { style: { ...inputStyle, width: '100%' }, type: 'datetime-local', value: f.termin.pocetak, onChange: set('termin', 'pocetak') })),
          h('div', { style: field }, h('label', { style: labelStyle }, 'Kraj'), h('input', { style: { ...inputStyle, width: '100%' }, type: 'datetime-local', value: f.termin.kraj, onChange: set('termin', 'kraj') })),
          h('div', { style: { alignSelf: 'end' } }, h('button', {
            disabled: busy || !f.termin.ucionica || !f.termin.pocetak || !f.termin.kraj || !f.termin.proveraId,
            onClick: () => post('/termin/add', {
              ucionica: f.termin.ucionica,
              vremePocetka: f.termin.pocetak + ':00',
              vremeZavrsetka: f.termin.kraj + ':00',
              proveraId: Number(f.termin.proveraId),
            }, 'Termin dodat.')
          }, 'Dodaj termin'))
        )
      ),

      h('div', { style: card },
        h('h3', { style: { marginTop: 0, color: '#83a598' } }, '5. Grupa'),
        h('div', { style: row },
          h('div', { style: field }, h('label', { style: labelStyle }, 'Naziv grupe'), h('input', { style: { ...inputStyle, width: '100%' }, value: f.grupa.naziv, onChange: set('grupa', 'naziv'), placeholder: 'npr. Grupa 1' })),
          h('div', { style: field }, h('label', { style: labelStyle }, 'Termin'), h('select', { style: { ...inputStyle, width: '100%' }, value: f.grupa.terminId, onChange: set('grupa', 'terminId') }, h('option', { value: '' }, '— izaberi —'), ...termini.map((x) => h('option', { key: x.terminId, value: x.terminId }, nazivTermina(x))))),
          h('div', { style: { alignSelf: 'end' } }, h('button', { disabled: busy || !f.grupa.naziv || !f.grupa.terminId, onClick: () => post('/grupa/add', { nazivGrupe: f.grupa.naziv, terminId: Number(f.grupa.terminId) }, 'Grupa dodata.') }, 'Dodaj grupu'))
        ),
        grupe.length > 0 && h('p', { style: { color: '#a89984', fontSize: '12px', marginBottom: 0 } },
          'Postojeće grupe: ' + grupe.map((g) => g.nazivGrupe).join(', '))
      ),

      h('div', { style: card },
        h('h3', { style: { marginTop: 0, color: '#83a598' } }, '6. Spisak studenata (koji su prijavili ispit)'),
        h('p', { style: { color: '#a89984', fontSize: '13px' } }, 'Brojevi indekasa — jedan u redu, tačno kako su upisani kod studenata (npr. RN 23/2024).'),
        h('div', { style: row },
          h('div', { style: field }, h('label', { style: labelStyle }, 'Grupa'), h('select', { style: { ...inputStyle, width: '100%' }, value: f.spisak.grupaId, onChange: set('spisak', 'grupaId') }, h('option', { value: '' }, '— izaberi —'), ...grupe.map((x) => h('option', { key: x.grupaId, value: x.grupaId }, nazivGrupe(x))))),
          h('div', { style: { flex: '2', minWidth: '220px' } }, h('label', { style: labelStyle }, 'Brojevi indekasa'), h('textarea', { style: { ...inputStyle, width: '100%', minHeight: '90px' }, value: f.spisak.indeksi, onChange: set('spisak', 'indeksi'), placeholder: 'RN 23/2024\nRN 24/2025' }))
        ),
        h('div', { style: { marginTop: '10px' } }, h('button', {
          disabled: busy || !f.spisak.grupaId || !f.spisak.indeksi.trim(),
          onClick: () => post('/prijava-za-proveru/spisak', {
            grupaId: Number(f.spisak.grupaId),
            brojeviIndeksa: f.spisak.indeksi.split(/\r?\n/).map((s) => s.trim()).filter(Boolean),
          }, 'Spisak sačuvan.')
        }, 'Sačuvaj spisak'))
      ),

      h('div', { style: card },
        h('h3', { style: { marginTop: 0, color: '#83a598' } }, '7. Postavi zadatak (ZIP)'),
        h('p', { style: { color: '#a89984', fontSize: '13px' } }, 'Zadatak se dodeljuje odabranoj grupi — svi njeni članovi ga vide u editoru.'),
        h(TaskPostCard, { grupe, labelGrupe: nazivGrupe, detaljiGrupe, onPosted: load })
      )
    );
  }

  function TaskPostCard({ grupe, labelGrupe, detaljiGrupe, onPosted }) {
    const [naziv, setNaziv] = useState('');
    const [grupaId, setGrupaId] = useState('');
    const [program, setProgram] = useState('RN');
    const [fajl, setFajl] = useState(null);
    const [msg, setMsg] = useState('');
    const [busy, setBusy] = useState(false);
    const inputStyle = { padding: '8px', background: '#1d2021', color: '#ebdbb2', border: '1px solid #504945', borderRadius: '5px' };
    const labelStyle = { color: '#a89984', fontSize: '12px', display: 'block', margin: '10px 0 4px' };

    async function postavi() {
      if (!naziv.trim() || !grupaId || !fajl) { setMsg('Popunite sva polja i izaberite ZIP fajl.'); return; }
      if (!fajl.name.endsWith('.zip')) { setMsg('Fajl mora biti .zip.'); return; }
      setBusy(true); setMsg('');
      const fd = new FormData();
      fd.append('nazivZadatka', naziv.trim());
      fd.append('grupaId', grupaId);
      fd.append('studijskiProgram', program);
      fd.append('fajl', fajl);
      try {
        const res = await fetch(`${VK.api.baseUrl}/studentskirad/add`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${VK.api.getToken()}` },
          body: fd
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.detail || 'Server je odbio zahtev.');
        }
        setNaziv(''); setGrupaId(''); setFajl(null);
        setMsg('Zadatak uspešno postavljen!');
        onPosted();
      } catch (e) { setMsg(e.message); }
      finally { setBusy(false); }
    }

    return h('div', null,
      h('div', { style: { display: 'flex', gap: '10px', flexWrap: 'wrap' } },
        h('div', { style: { flex: '1', minWidth: '160px' } }, h('label', { style: labelStyle }, 'Naziv zadatka'),
          h('input', { style: { ...inputStyle, width: '100%' }, value: naziv, onChange: (e) => setNaziv(e.target.value), placeholder: '' })),
        h('div', { style: { flex: '1', minWidth: '220px' } }, h('label', { style: labelStyle }, 'Grupa'),
          h('div', { style: { maxHeight: '150px', overflowY: 'auto', border: '1px solid #504945', borderRadius: '5px', background: '#1d2021' } },
            grupe.length === 0 && h('div', { style: { padding: '8px 10px', color: '#a89984', fontSize: '12px' } }, 'Nema grupa — prvo ih napravite u koraku 5.'),
            grupe.map((g) => {
              const aktivna = String(g.grupaId) === String(grupaId);
              return h('div', {
                key: g.grupaId,
                onClick: () => setGrupaId(String(g.grupaId)),
                style: {
                  padding: '8px 10px', cursor: 'pointer',
                  borderBottom: '1px solid #3c3836',
                  background: aktivna ? '#45475a' : 'transparent',
                  color: '#ebdbb2', fontSize: '13px',
                }
              },
                h('div', { style: { fontWeight: 'bold' } }, g.nazivGrupe),
                h('div', { style: { color: '#a89984', fontSize: '11px', marginTop: '2px' } },
                  detaljiGrupe ? detaljiGrupe(g) : (labelGrupe ? labelGrupe(g) : '')));
            }))),
        h('div', { style: { width: '200px' } }, h('label', { style: labelStyle }, 'Studijski program'),
          h('select', { style: { ...inputStyle, width: '100%' }, value: program, onChange: (e) => setProgram(e.target.value) },
            h('option', { value: 'RN' }, 'RN - Računarske nauke'),
            h('option', { value: 'RI' }, 'RI - Računarsko inženjerstvo'),
            h('option', { value: 'SI' }, 'SI - Softversko inženjerstvo'))),
        h('div', { style: { flex: '1', minWidth: '200px' } }, h('label', { style: labelStyle }, 'ZIP fajl'),
          h('input', { type: 'file', accept: '.zip', onChange: (e) => setFajl(e.target.files[0] || null) }))
      ),
      h('div', { style: { marginTop: '10px' } },
        h('button', { disabled: busy, onClick: postavi }, busy ? 'Slanje…' : 'Postavi zadatak'),
        msg && h('span', { className: 'action-msg', style: { marginLeft: '10px' } }, msg))
    );
  }

  // =====================================================================
  //  MOJI RADOVI (samo student): sopstvene predaje, poeni i komentari.
  // =====================================================================
  function MojiRadovi() {
    const [predaje, setPredaje] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [active, setActive] = useState(null);
    const [comments, setComments] = useState([]);

    async function load() {
      setLoading(true); setError('');
      try {
        const data = await VK.api.request('/predaja/moje-predaje');
        setPredaje(Array.isArray(data) ? data : []);
      } catch (e) { setError(e.message || 'Učitavanje nije uspelo.'); }
      finally { setLoading(false); }
    }
    useEffect(() => { load(); }, []);

    async function showComments(p) {
      setActive(p); setComments([]);
      try {
        const data = await VK.api.request(`/komentar/moji-komentari?predajaId=${p.predajaId}`);
        setComments(Array.isArray(data) ? data : []);
      } catch (e) { setComments([{ tekst: 'Greška: ' + e.message }]); }
    }

    // --- "Otvori rad": studentska lokalna kopija zadatka + istaknuti komentari.
    // Server ne dozvoljava studentu da skida sopstvenu predaju kao ZIP, ali
    // fajlovi su ionako lokalno (u folderu koji je preuzet pri prijavi).
    async function nadjiFajl(dir, basename, depth) {
      if (depth > 6) return null;
      const entries = await window.electronAPI.readDirectory(dir);
      const tacan = entries.find((e) => e.type === 'file' && e.name.toLowerCase() === basename.toLowerCase());
      if (tacan) return tacan.path;
      for (const d of entries.filter((e) => e.type === 'directory')) {
        const r = await nadjiFajl(d.path, basename, depth + 1);
        if (r) return r;
      }
      return null;
    }
    async function prviJava(dir, depth) {
      if (depth > 6) return null;
      const entries = await window.electronAPI.readDirectory(dir);
      const j = entries.find((e) => e.type === 'file' && /\.java$/i.test(e.name));
      if (j) return j.path;
      for (const d of entries.filter((e) => e.type === 'directory')) {
        const r = await prviJava(d.path, depth + 1);
        if (r) return r;
      }
      return null;
    }
    async function openOwnWork(p) {
      const taskDir = localStorage.getItem('lms_task_dir');
      if (!taskDir) { VK.toast('Nema lokalne kopije zadatka na ovom računaru.', 'warning'); return; }
      try {
        const app = document.getElementById('app-container');
        if (app && app.style.display === 'none') document.getElementById('btn-otvori-editor').click();
        await VK.boot();
        VK.studentPredajaId = p.predajaId;
        if (VK.explorerView) await VK.explorerView.setRoot(taskDir, 'Moj rad');

        const komentari = await VK.api.request(`/komentar/moji-komentari?predajaId=${p.predajaId}`);
        const cilj = Array.isArray(komentari) && komentari[0] && komentari[0].nazivFajla;
        const basename = cilj ? String(cilj).split(/[\\/]/).pop() : null;
        let filePath = basename ? await nadjiFajl(taskDir, basename, 0) : null;
        if (!filePath) filePath = await prviJava(taskDir, 0);
        if (filePath && VK.documents) {
          const doc = await VK.documents.open(filePath);
          if (doc && VK.prikaziKomentareNaKodu && VK.editor) {
            await VK.prikaziKomentareNaKodu(VK.editor, doc.model, p.predajaId, doc.name,
              `/komentar/moji-komentari?predajaId=${p.predajaId}`);
          }
        }
        document.getElementById('react-workspace').hidden = true;
        document.getElementById('workbench').hidden = false;
      } catch (e) { VK.toast('Greška: ' + (e.message || e), 'error'); }
    }

    return h('section', { className: 'react-page' },
      h('div', { className: 'page-heading' },
        h('div', null, h('h2', null, 'Moji radovi'), h('p', null, 'Vaše prijave, predaje, dodeljeni poeni i komentari nastavnika.')),
        h('button', { onClick: load, disabled: loading }, loading ? 'Učitavanje…' : 'Osveži')),
      error && h('p', { className: 'error-message' }, error),
      loading ? h('p', null, 'Učitavanje…') : predaje.length === 0 ? h('p', { className: 'empty-state' }, 'Nemate prijavljenih provera / predaja.') :
        h('div', { className: 'table-wrap' },
          h('table', null,
            h('thead', null, h('tr', null, h('th', null, 'Zadatak'), h('th', null, 'Grupa'), h('th', null, 'Preuzeto'), h('th', null, 'Predato'), h('th', null, 'Status'), h('th', null, 'Poeni'), h('th', null, 'Akcije'))),
            h('tbody', null, ...predaje.map((p) => h('tr', { key: p.predajaId },
              h('td', null, taskName(p)), h('td', null, groupName(p)),
              h('td', null, p?.vremePreuzimanja ? new Date(p.vremePreuzimanja).toLocaleString('sr-RS') : '-'),
              h('td', null, p?.vremePredaje ? new Date(p.vremePredaje).toLocaleString('sr-RS') : '-'),
              h('td', null, h('span', { className: p?.vremePredaje ? 'status reviewed' : 'status pending' }, p?.vremePredaje ? 'Predato' : 'U izradi')),
              h('td', null, text(p?.poeni)),
              h('td', null, h('button', { className: 'link-button', onClick: () => showComments(p) }, 'Komentari'), ' ', h('button', { className: 'link-button', onClick: () => openOwnWork(p) }, 'Otvori rad'))
            ))))),
      active && h('div', { className: 'detail-panel' },
        h('div', { className: 'detail-title' }, h('h3', null, `Komentari — ${taskName(active)}`), h('button', { onClick: () => setActive(null) }, 'Zatvori')),
        comments.length ? h('ul', { className: 'comment-list' }, ...comments.map((c, i) => h('li', { key: c.komentarId || i },
          h('button', { className: 'comment-line-link', onClick: () => goToLine(Number(c.linijaOd) || 1) }, opsegLinija(c)),
          h('p', null, text(c.tekst || c.komentar)),
          h('small', null, c.nazivFajla ? `Fajl: ${c.nazivFajla} · ` : '', c.nastavnik?.ime ? `Nastavnik: ${c.nastavnik.ime} ${c.nastavnik.prezime || ''}` : 'Komentar nastavnika')
        ))) : h('p', null, 'Nema komentara za ovu predaju.')
      )
    );
  }

  // =====================================================================
  //  PREDATI RADOVI (nastavnik): tabela + filteri + ocenjivanje.
  // =====================================================================
  function Workspace() {
    const [, forceRender] = useState(0);
    const [page, setPage] = useState(JE_NASTAVNIK() ? 'submissions' : 'editor');
    const [submissions, setSubmissions] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [query, setQuery] = useState('');
    const [status, setStatus] = useState('sve');
    const [groupFilter, setGroupFilter] = useState('sve');
    const [taskFilter, setTaskFilter] = useState('sve');
    const [termFilter, setTermFilter] = useState('sve');
    const [predmetFilter, setPredmetFilter] = useState('sve');
    const [rokFilter, setRokFilter] = useState('sve');
    const [ucionicaFilter, setUcionicaFilter] = useState('sve');
    const [pageSize, setPageSize] = useState('25');
    const [selected, setSelected] = useState([]);
    const [activeSubmission, setActiveSubmission] = useState(null);
    const [comments, setComments] = useState([]);
    const [commentError, setCommentError] = useState('');
    const [todos, setTodos] = useState([]);
    const [myComments, setMyComments] = useState([]);
    const [pointsInput, setPointsInput] = useState('');
    // (commentForm uklonjen — komentari se dodaju isključivo iz editora,
    //  selekcijom linija + dugmetom "Dodaj komentar")
    const [actionMsg, setActionMsg] = useState('');

    async function loadSubmissions() {
      setLoading(true); setError('');
      try {
        const data = await VK.api.request('/predaja/pretraga');
        setSubmissions(Array.isArray(data) ? data : data?.content || []);
      } catch (e) { setError(e.message || 'Neuspešno učitavanje predaja.'); }
      finally { setLoading(false); }
    }

    // Da li je TODO "odgovoren": student je izmenio linije ispod markera
    // (ili unutar TODO-START/END bloka) u odnosu na početni sadržaj fajla.
    function todoAnswered(current, snapshot, odIdx, doIdx) {
      for (let k = odIdx; k <= doIdx; k++) {
        const sad = current[k], pre = snapshot[k];
        if (sad === undefined && pre === undefined) continue;
        if (String(sad || '').trim() !== String(pre || '').trim()) return true;
      }
      return false;
    }
    const codePart = (s) => { const c = String(s || '').indexOf('//'); return (c >= 0 ? String(s).slice(0, c) : String(s || '')).trim(); };

    // Placeholder komentari koje starter zadaci stavljaju u "prazno" telo.
    const PLACEHOLDER_RE = /upisi kod ovde|upi[šs]i kod ovde|ovde ide va[šs] kod|ovde ide vas|popuni ovde|unesi kod|ovde ide tvoj kod/i;
    // TODO se računa kao odgovoren i kad student zameni placeholder pravim
    // kodom — radi i posle restarta app-a (initialLines snapshot se tada
    // napravi od već izmenjenog fajla pa poređenje ne pomaže).
    function todoAutoAnswered(current, markerIdx, lastIdx) {
      let placeholder = false, hasCode = false;
      for (let k = markerIdx + 1; k <= Math.min(markerIdx + 10, lastIdx); k++) {
        const raw = current[k];
        if (/\bTODO\b/.test(raw)) break; // sledeći marker — kraj regiona
        if (PLACEHOLDER_RE.test(raw)) { placeholder = true; continue; }
        const code = codePart(raw);
        if (code && !/^[{}\]);,]*$/.test(code)) hasCode = true;
      }
      return !placeholder && hasCode;
    }

    async function loadTodos() {
      // Studentska TODO lista: samo `// TODO` / TODO-START..END markeri iz
      // otvorenih fajlova koji JOŠ NISU odgovoreni (kod ispod markera se
      // nije promenio od otvaranja fajla).
      const docs = VK.documents?.docs || [];
      const found = [];
      const START_RE = /\bTODO-START\b/i, END_RE = /\bTODO-END\b/i, TODO_RE = /\bTODO\b:?\s*(.*)/i;
      for (const d of docs) {
        if (!d.model || d.model.isDisposed()) continue;
        const current = d.model.getValue().split(/\r?\n/);
        const snapshot = d.initialLines || current;
        const lastIdx = current.length - 1;
        for (let i = 0; i < current.length; i++) {
          const t = current[i].trim();
          if (START_RE.test(t)) {
            let end = i + 1;
            for (let j = i + 1; j < Math.min(current.length, i + 500); j++) {
              if (END_RE.test(current[j])) { end = j; break; }
            }
            if (!todoAnswered(current, snapshot, i + 1, end - 1)) {
              const msg = t.replace(START_RE, '').replace(/^[\s:–—-]+/, '').replace(/\*\/\s*$/, '').trim();
              found.push({ doc: d, file: d.name, line: i + 1, endLine: end + 1, kind: 'TODO', message: msg || 'Blok zadataka' });
            }
            i = end;
            continue;
          }
          if (END_RE.test(t)) continue;
          const match = t.match(TODO_RE);
          if (!match) continue;
          // Inline TODO (npr. `return 0; // TODO: ...`) — "odgovor" je izmena
          // koda na toj istoj liniji; običan marker — izmene u sledećih 5 linija.
          const commentStart = current[i].indexOf('//');
          const inline = commentStart > 0 && current[i].slice(0, commentStart).trim().length > 0;
          const answered = inline
            ? codePart(current[i]) !== codePart(snapshot[i] || '')
              || todoAnswered(current, snapshot, i + 1, Math.min(i + 4, lastIdx))
            : todoAnswered(current, snapshot, i + 1, Math.min(i + 5, lastIdx))
              || todoAutoAnswered(current, i, lastIdx);
          if (answered) continue;
          const opis = (match[1] || t).replace(/\*\/\s*$/, '').trim();
          found.push({ doc: d, file: d.name, line: i + 1, kind: 'TODO', message: opis || t });
        }
      }
      setTodos(found);
    }

    // Nastavnik: SVI komentari koje je on ostavio studentima.
    async function loadMyComments() {
      try {
        const data = await VK.api.request('/komentar/ostavljeni');
        setMyComments(Array.isArray(data) ? data : data?.content || []);
      } catch (e) { setMyComments([]); }
    }

    useEffect(() => {
      // Window događaji se registruju UVEK — Workspace se montira pre nego što
      // se editor boot-uje, pa VK.documents tada još ne postoji.
      const openSubmissions = () => { setPage('submissions'); loadSubmissions(); };
      const openTodos = () => {
        // Nastavnik ima "Komentari" (svi njegovi), student "TODO lista"
        // (samo neodgovoreni TODO markeri iz zadatka).
        if (JE_NASTAVNIK()) { setPage('comments'); loadMyComments(); }
        else { setPage('todos'); loadTodos(); }
      };
      // Uloga se upisuje u localStorage tek posle logina — prikaži/nasakrij
      // dugmad u navigaciji čim se to desi.
      const onAuth = () => {
        forceRender((n) => n + 1);
        // Workspace se montira PRE logina (page='editor'). Kad se nastavnik
        // uloguje, prebaci ga na "Predati radovi" — editor mu ne treba.
        if (JE_NASTAVNIK() && page === 'editor') {
          setPage('submissions');
          loadSubmissions();
          const m = document.getElementById('react-workspace');
          const w = document.getElementById('workbench');
          if (m) m.hidden = false;
          if (w) w.hidden = true;
        }
      };
      window.addEventListener('lms-auth-changed', onAuth);
      window.addEventListener('react-open-submissions', openSubmissions);
      window.addEventListener('react-open-todos', openTodos);
      // Komentar dodat/izmenjen/obrisan u editoru -> osveži "Moji komentari".
      const onCommentsChanged = () => loadMyComments();
      window.addEventListener('lms-comments-changed', onCommentsChanged);
      loadTodos();
      // Nastavnik startuje na "Predati radovi" — editor mu ne treba.
      if (JE_NASTAVNIK()) {
        loadSubmissions();
        const m = document.getElementById('react-workspace');
        const w = document.getElementById('workbench');
        if (m) m.hidden = false;
        if (w) w.hidden = true;
      }

      // Dokumenti se pojavljuju tek kad se editor otvori — poll dok ne stignu.
      let offActivated = null, offChanged = null, tries = 0;
      const iv = setInterval(() => {
        const docs = VK.documents;
        if (docs) {
          offActivated = docs.on('activated', loadTodos);
          offChanged = docs.on('changed', loadTodos);
          clearInterval(iv);
        } else if (++tries > 150) clearInterval(iv); // ~30 s
      }, 200);

      return () => {
        window.removeEventListener('lms-auth-changed', onAuth);
        window.removeEventListener('react-open-submissions', openSubmissions);
        window.removeEventListener('react-open-todos', openTodos);
        window.removeEventListener('lms-comments-changed', onCommentsChanged);
        if (offActivated) offActivated();
        if (offChanged) offChanged();
        clearInterval(iv);
      };
    }, []);

    const filtered = useMemo(() => submissions.filter((p) => {
      const haystack = [studentName(p), groupName(p), taskName(p), p?.student?.brojIndeksa, p?.predajaId, term(p)?.ucionica, p?.student?.email].join(' ').toLocaleLowerCase('sr');
      const matchesText = haystack.includes(query.toLocaleLowerCase('sr'));
      const reviewed = isReviewed(p);
      const groupId = String(grp(p)?.grupaId ?? '');
      const taskId = String(p?.rad?.studentskiRadId ?? '');
      const termId = String(term(p)?.terminId ?? '');
      const predmetId = String(predmet(p)?.predmetId ?? '');
      const rokId = String(rok(p)?.rokId ?? '');
      const ucionica = String(term(p)?.ucionica ?? '');
      return matchesText
        && (groupFilter === 'sve' || groupId === groupFilter)
        && (taskFilter === 'sve' || taskId === taskFilter)
        && (termFilter === 'sve' || termId === termFilter)
        && (predmetFilter === 'sve' || predmetId === predmetFilter)
        && (rokFilter === 'sve' || rokId === rokFilter)
        && (ucionicaFilter === 'sve' || ucionica === ucionicaFilter)
        && (status === 'sve' || (status === 'pregledano' ? reviewed : !reviewed));
    }), [submissions, query, status, groupFilter, taskFilter, termFilter, predmetFilter, rokFilter, ucionicaFilter]);
    const visibleRows = filtered.slice(0, Number(pageSize));
    const groups = [...new Map(submissions.map(p => [String(grp(p)?.grupaId ?? ''), groupName(p)]).filter(([id]) => id)).entries()];
    const tasks = [...new Map(submissions.map(p => [String(p?.rad?.studentskiRadId ?? ''), taskName(p)]).filter(([id]) => id)).entries()];
    const terms = [...new Map(submissions.map(p => [String(term(p)?.terminId ?? ''), term(p)?.ucionica || `Termin ${term(p)?.terminId ?? ''}`]).filter(([id]) => id)).entries()];
    const predmeti = [...new Map(submissions.map(p => [String(predmet(p)?.predmetId ?? ''), predmet(p)?.nazivPredmeta || `Predmet ${predmet(p)?.predmetId ?? ''}`]).filter(([id]) => id)).entries()];
    const rokovi = [...new Map(submissions.map(p => [String(rok(p)?.rokId ?? ''), rok(p)?.nazivRoka ? `${rok(p).nazivRoka} ${rok(p).godina ?? ''}` : `Rok ${rok(p)?.rokId ?? ''}`]).filter(([id]) => id)).entries()];
    const ucionice = [...new Set(submissions.map(p => term(p)?.ucionica).filter(Boolean))];

    async function showComments(p) {
      setActiveSubmission(p); setComments([]); setCommentError(''); setActionMsg('');
      setPointsInput(p?.poeni != null ? String(p.poeni) : '');
      try {
        const data = await VK.api.request(`/komentar/predaja/${p.predajaId}`);
        setComments(Array.isArray(data) ? data : data?.content || []);
      } catch (e) { setCommentError(e.message || 'Komentari nisu dostupni.'); }
    }

    // --- Akcije nastavnika: download / otvaranje rešenja, poeni, komentari ---
    async function downloadBlob(endpoint, filename) {
      const blob = await VK.api.requestBlob(endpoint);
      const buf = await blob.arrayBuffer();
      return window.electronAPI.saveFileBytes(filename, new Uint8Array(buf));
    }
    async function downloadSolutionsZip() {
      setActionMsg('');
      try {
        const params = new URLSearchParams();
        if (groupFilter !== 'sve') params.set('grupaId', groupFilter);
        if (termFilter !== 'sve') params.set('terminId', termFilter);
        if (predmetFilter !== 'sve') params.set('predmetId', predmetFilter);
        if (rokFilter !== 'sve') params.set('rokId', rokFilter);
        if (ucionicaFilter !== 'sve') params.set('ucionica', ucionicaFilter);
        const qs = params.toString();
        const saved = await downloadBlob(`/predaja/resenja/zip${qs ? '?' + qs : ''}`, 'resenja.zip');
        setActionMsg(saved ? `Sačuvano: ${saved}` : 'Čuvanje otkazano.');
      } catch (e) { setActionMsg('Greška: ' + (e.message || e)); }
    }
    async function downloadOne(p) {
      setActionMsg('');
      try {
        const saved = await downloadBlob(`/predaja/${p.predajaId}/resenje`, `resenje-${studentName(p).replace(/\s+/g, '_')}-${p.predajaId}.zip`);
        setActionMsg(saved ? `Sačuvano: ${saved}` : 'Čuvanje otkazano.');
      } catch (e) { setActionMsg('Greška: ' + (e.message || e)); }
    }
    // Otvara studentsko rešenje direktno u editoru (raspakovano u RAF_Zadaci\Resenja).
    async function openInEditor(p) {
      setActionMsg('');
      // Pregled je moguć samo ako je student predao rad (vremePredaje postoji).
      if (!p?.vremePredaje) { setActionMsg('Rad je još uvek u izradi — pregled nije moguć.'); return; }
      try {
        const blob = await VK.api.requestBlob(`/predaja/${p.predajaId}/resenje`);
        const buf = await blob.arrayBuffer();
        const res = await window.electronAPI.extractSolutionZip(buf, `${studentName(p).replace(/\s+/g, '_')}_${p.predajaId}`);
        if (!res.success) throw new Error(res.error || 'Raspakivanje nije uspelo.');

        // Prikaži editor (radi i ako smo na dashboardu)
        const app = document.getElementById('app-container');
        if (app && app.style.display === 'none') document.getElementById('btn-otvori-editor').click();
        await VK.boot();
        // Read-only režim: editor se zaključava, čuvanje je blokirano dok se
        // ne klikne "Završi pregled".
        VK.pregledMod = true;
        VK.pregledPredajaId = p.predajaId;
        if (app) app.classList.add('pregled');
        if (VK.editor) VK.editor.updateOptions({ readOnly: true });
        const bar = document.getElementById('pregled-bar');
        if (bar) bar.hidden = false;
        if (VK.explorerView) await VK.explorerView.setRoot(res.path, `Rešenje ${p.predajaId}`);

        // Pokušaj da automatski otvori prvi .java fajl i prikaže komentare na linijama
        try {
          const entries = await window.electronAPI.readDirectory(res.path);
          const java = entries.find((e) => e.type === 'file' && /\.java$/i.test(e.name));
          if (java && VK.documents) {
            const doc = await VK.documents.open(java.path);
            if (doc && VK.prikaziKomentareNaKodu && VK.editor) {
              await VK.prikaziKomentareNaKodu(VK.editor, doc.model, p.predajaId, doc.name);
            }
          }
        } catch (e2) { console.warn('Auto-otvaranje rešenja:', e2); }

        setPage('editor');
        const mount = document.getElementById('react-workspace');
        const workbench = document.getElementById('workbench');
        if (mount) mount.hidden = true;
        if (workbench) workbench.hidden = false;
        setActionMsg(`Rešenje otvoreno u editoru: ${res.path}`);
      } catch (e) { setActionMsg('Greška: ' + (e.message || e)); }
    }
    async function savePoints(p) {
      setActionMsg('');
      const n = Number(pointsInput);
      if (!Number.isInteger(n) || n < 0) { setActionMsg('Poeni moraju biti nenegativan ceo broj.'); return; }
      try {
        await VK.api.request(`/predaja/${p.predajaId}/poeni?poeni=${n}`, { method: 'PUT' });
        setActionMsg('Poeni sačuvani.');
        loadSubmissions();
      } catch (e) { setActionMsg('Greška: ' + (e.message || e)); }
    }
    // Izmena/brisanje komentara — sme samo autor (server proverava).
    async function refreshCommentsAndCode() {
      if (activeSubmission) {
        try {
          const data = await VK.api.request(`/komentar/predaja/${activeSubmission.predajaId}`);
          setComments(Array.isArray(data) ? data : data?.content || []);
        } catch (e) { /* osveži liste nije kritično */ }
      }
      if (VK.pregledPredajaId && VK.prikaziKomentareNaKodu && VK.editor && VK.documents?.active) {
        VK.prikaziKomentareNaKodu(VK.editor, VK.documents.active.model, VK.pregledPredajaId, VK.documents.active.name).catch(() => {});
      }
      loadMyComments();
    }
    async function izmeniKomentar(c) {
      setActionMsg('');
      const r = await VK.uiDialog({ title: 'Izmena komentara', message: 'Tekst komentara:', input: true, defaultValue: c.tekst || c.komentar || '', okText: 'Sačuvaj' });
      const tekst = (r.value || '').trim();
      if (!r.ok || !tekst) return;
      try {
        await VK.api.request(`/komentar/${c.komentarId}`, {
          method: 'PUT',
          body: JSON.stringify({
            predajaId: c.predaja?.predajaId || activeSubmission?.predajaId,
            nazivFajla: c.nazivFajla,
            linijaOd: c.linijaOd, linijaDo: c.linijaDo, tekst,
          })
        });
        setActionMsg('Komentar izmenjen.');
        await refreshCommentsAndCode();
      } catch (e) { setActionMsg('Greška: ' + (e.message || e)); }
    }
    async function obrisiKomentar(c) {
      setActionMsg('');
      const r = await VK.uiDialog({ title: 'Brisanje komentara', message: 'Obrisati ovaj komentar?', okText: 'Obriši', danger: true });
      if (!r.ok) return;
      try {
        await VK.api.request(`/komentar/${c.komentarId}`, { method: 'DELETE' });
        setActionMsg('Komentar obrisan.');
        await refreshCommentsAndCode();
      } catch (e) { setActionMsg('Greška: ' + (e.message || e)); }
    }

    function toggleSelected(id) {
      setSelected((old) => old.includes(id) ? old.filter((x) => x !== id) : [...old, id]);
    }
    function toggleAll() {
      const ids = filtered.map((p) => p.predajaId).filter((id) => id != null);
      setSelected((old) => ids.every((id) => old.includes(id)) ? old.filter((id) => !ids.includes(id)) : [...new Set([...old, ...ids])]);
    }
    async function goToLine(t) {
      document.getElementById('workbench').hidden = false;
      document.getElementById('react-workspace').hidden = true;
      setPage('editor');
      const editor = VK.editor;
      if (!editor || !VK.documents) return;
      const line = typeof t === 'number' ? t : t.line;
      let doc = typeof t === 'object' && t.doc ? t.doc : null;
      // Serverski TODO komentar: fajl možda nije otvoren — nađi ga u zadatku.
      if (!doc && t && t.server) {
        const docs = VK.documents.docs;
        doc = docs.find((d) => d.name && d.name.toLowerCase() === String(t.file).toLowerCase()) || null;
        if (!doc) {
          const taskDir = localStorage.getItem('lms_task_dir');
          let putanja = taskDir ? await nadjiFajlPoImenu(taskDir, t.file) : null;
          // Nastavnik nema task dir — fajl traži po svim rootovima stabla
          // (npr. otvoreno studentsko rešenje u pregledu).
          if (!putanja && VK.explorerView) {
            for (const root of (VK.explorerView.roots || [])) {
              putanja = await nadjiFajlPoImenu(root.path, t.file);
              if (putanja) break;
            }
          }
          if (putanja) { try { doc = await VK.documents.open(putanja); } catch (e) { /* ignoriši */ } }
        }
      }
      // Ako TODO nije u aktivnom fajlu — prvo otvori njegov dokument.
      if (doc && doc.path && VK.documents.active !== doc) {
        try { await VK.documents.open(doc.path); } catch (e) { /* ostani na aktivnom */ }
      }
      // Fokus: za TODO marker u fajlu kursor ide ISPOD markera (student odmah
      // piše odgovor); za blok — na prvu liniju unutar bloka; serverski
      // komentari ostaju na označenoj liniji.
      if (editor) {
        const model = editor.getModel();
        const maxLine = model ? model.getLineCount() : line;
        const isFileTodo = t && typeof t === 'object' && !t.server;
        if (isFileTodo && t.endLine && t.endLine > line && VK.monaco) {
          editor.revealRangeInCenter(new VK.monaco.Range(line, 1, t.endLine, 1));
          editor.setPosition({ lineNumber: Math.min(line + 1, maxLine), column: 1 });
        } else {
          editor.revealLineInCenter(line);
          editor.setPosition({ lineNumber: isFileTodo ? Math.min(line + 1, maxLine) : line, column: 1 });
        }
        editor.focus();
      }
    }

    const selectStyle = { background: '#282828', color: '#ebdbb2', border: '1px solid #504945', borderRadius: '5px', padding: '8px' };
    const showSubmissions = JE_NASTAVNIK();
    const showMine = JE_STUDENT();
    const showOrg = JE_NASTAVNIK();

    const pageContent = page === 'submissions' && showSubmissions ? h('section', { className: 'react-page' },
      h('div', { className: 'page-heading' }, h('div', null, h('h2', null, 'Pregled radova'), h('p', null, 'Pregled, filtriranje i izbor predaja za ocenjivanje.')), h('div', null, h('select', { value: pageSize, onChange: e => setPageSize(e.target.value), style: selectStyle, title: 'Broj redova po strani' }, ...['5', '10', '25', '50', '100'].map(n => h('option', { key: n, value: n }, `${n} po strani`))), ' ', h('button', { onClick: downloadSolutionsZip }, 'Preuzmi ZIP rešenja'), ' ', h('button', { onClick: loadSubmissions, disabled: loading }, loading ? 'Učitavanje…' : 'Osveži'))),
      h('div', { className: 'filter-row' },
        h('input', { value: query, onChange: e => setQuery(e.target.value), placeholder: 'Pretraga: student, indeks, grupa, zadatak…' })
      ),
      h('div', { className: 'filter-row' },
        h('select', { value: status, onChange: e => setStatus(e.target.value), style: selectStyle }, h('option', { value: 'sve' }, 'Svi radovi'), h('option', { value: 'nepregledano' }, 'Nepregledani'), h('option', { value: 'pregledano' }, 'Pregledani')),
        h('select', { value: groupFilter, onChange: e => setGroupFilter(e.target.value), style: selectStyle }, h('option', { value: 'sve' }, 'Sve grupe'), ...groups.map(([id, name]) => h('option', { key: id, value: id }, name))),
        h('select', { value: taskFilter, onChange: e => setTaskFilter(e.target.value), style: selectStyle }, h('option', { value: 'sve' }, 'Svi zadaci'), ...tasks.map(([id, name]) => h('option', { key: id, value: id }, name))),
        h('select', { value: termFilter, onChange: e => setTermFilter(e.target.value), style: selectStyle }, h('option', { value: 'sve' }, 'Svi termini'), ...terms.map(([id, name]) => h('option', { key: id, value: id }, name))),
        h('select', { value: predmetFilter, onChange: e => setPredmetFilter(e.target.value), style: selectStyle }, h('option', { value: 'sve' }, 'Svi predmeti'), ...predmeti.map(([id, name]) => h('option', { key: id, value: id }, name))),
        h('select', { value: rokFilter, onChange: e => setRokFilter(e.target.value), style: selectStyle }, h('option', { value: 'sve' }, 'Svi rokovi'), ...rokovi.map(([id, name]) => h('option', { key: id, value: id }, name))),
        h('select', { value: ucionicaFilter, onChange: e => setUcionicaFilter(e.target.value), style: selectStyle }, h('option', { value: 'sve' }, 'Sve učionice'), ...ucionice.map((u) => h('option', { key: u, value: u }, u)))
      ),
      h('div', { className: 'selection-summary' }, `${filtered.length} radova · prikazano ${visibleRows.length} · ${selected.length} izabranih`, h('button', { onClick: toggleAll, disabled: !filtered.length }, 'Izaberi / poništi izbor')),
      error && h('div', { className: 'error-message' }, error),
      loading ? h('p', null, 'Učitavanje predaja…') : h('div', { className: 'table-wrap' },
        h('table', null, h('thead', null, h('tr', null, h('th', null, 'Izbor'), h('th', null, 'Student'), h('th', null, 'Indeks'), h('th', null, 'Zadatak'), h('th', null, 'Grupa'), h('th', null, 'Učionica'), h('th', null, 'Predato'), h('th', null, 'Status'), h('th', null, 'Poeni'), h('th', null, 'Akcije'))),
          h('tbody', null, ...visibleRows.map(p => h('tr', { key: p.predajaId },
            h('td', null, h('input', { type: 'checkbox', checked: selected.includes(p.predajaId), onChange: () => toggleSelected(p.predajaId), 'aria-label': `Izaberi predaju ${p.predajaId}` })),
            h('td', null, studentName(p)), h('td', null, text(p?.student?.brojIndeksa)), h('td', null, taskName(p)), h('td', null, groupName(p)),
            h('td', null, text(term(p)?.ucionica)),
            h('td', null, p?.vremePredaje ? new Date(p.vremePredaje).toLocaleString('sr-RS') : '-'),
            h('td', null, h('span', { className: isReviewed(p) ? 'status reviewed' : 'status pending' }, isReviewed(p) ? 'Pregledano' : 'Čeka pregled')),
            h('td', null, text(p?.poeni)),
            h('td', null, h('button', { className: 'link-button', onClick: () => showComments(p) }, 'Komentari'), ' ', h('button', { className: 'link-button', disabled: !p?.vremePredaje, title: p?.vremePredaje ? 'Otvori kod u editoru' : 'Student još uvek radi — nije predao', onClick: () => openInEditor(p) }, 'Otvori'), ' ', h('button', { className: 'link-button', onClick: () => downloadOne(p) }, 'ZIP'))
          )))
        )
      ),
      activeSubmission && h('div', { className: 'detail-panel' },
        h('div', { className: 'detail-title' }, h('h3', null, `Komentari — ${studentName(activeSubmission)}`), h('button', { onClick: () => setActiveSubmission(null) }, 'Zatvori')),
        commentError && h('p', { className: 'error-message' }, commentError),
        comments.length ? h('ul', { className: 'comment-list' }, ...comments.map((c, i) => h('li', { key: c.komentarId || i }, h('button', { className: 'comment-line-link', onClick: () => goToLine(Number(c.linijaOd) || 1) }, opsegLinija(c)), h('p', null, text(c.tekst || c.komentar)), h('small', null, [c.nazivFajla ? `Fajl: ${c.nazivFajla} · ` : '', c.nastavnik?.ime ? `Nastavnik: ${c.nastavnik.ime} ${c.nastavnik.prezime || ''}` : 'Komentar nastavnika'].join('')), JE_NASTAVNIK() && h('span', null, ' ', h('button', { className: 'link-button', onClick: () => izmeniKomentar(c) }, 'Izmeni'), ' ', h('button', { className: 'link-button', onClick: () => obrisiKomentar(c) }, 'Obriši'))))) : !commentError && h('p', null, 'Nema komentara za ovu predaju.'),
        h('div', { className: 'grading-panel' },
          h('h4', null, 'Ocenjivanje'),
          h('div', { className: 'grading-row' },
            h('label', null, 'Poeni: '),
            h('input', { type: 'number', min: '0', value: pointsInput, onChange: e => setPointsInput(e.target.value), style: { width: '90px', padding: '8px', background: '#1d2021', color: '#ebdbb2', border: '1px solid #504945', borderRadius: '5px' } }),
            h('button', { onClick: () => savePoints(activeSubmission) }, 'Sačuvaj poene'),
            h('button', { onClick: () => openInEditor(activeSubmission), disabled: !activeSubmission?.vremePredaje }, 'Otvori u editoru'),
            h('button', { onClick: () => downloadOne(activeSubmission) }, 'Preuzmi ZIP')
          ),
          h('p', { className: 'action-msg' }, 'Komentare dodajete u editoru: otvori rad → selektuj linije → "Dodaj komentar".')
        ),
        actionMsg && h('p', { className: 'action-msg' }, actionMsg)
      )
    ) : page === 'mine' && showMine ? h(MojiRadovi) : page === 'org' && showOrg ? h(Organizacija) : page === 'comments' && JE_NASTAVNIK() ? h('section', { className: 'react-page' },
      h('div', { className: 'page-heading' }, h('div', null, h('h2', null, 'Moji komentari'), h('p', null, 'Svi komentari koje ste ostavili studentima. Klik na stavku otvara fajl i linije u editoru.')), h('button', { onClick: loadMyComments }, 'Osveži')),
      myComments.length ? h('ul', { className: 'comment-list' }, ...myComments.map((c, i) => h('li', { key: c.komentarId || i },
        h('button', { className: 'comment-line-link', onClick: () => goToLine({ server: true, file: String(c.nazivFajla || '').split(/[\\/]/).pop(), line: Number(c.linijaOd) || 1, endLine: Number(c.linijaDo) || undefined }) }, opsegLinija(c)),
        h('p', null, text(c.tekst || c.komentar)),
        h('small', null, [c.nazivFajla ? `Fajl: ${c.nazivFajla} · ` : '', c.predaja?.student ? `Student: ${[c.predaja.student.ime, c.predaja.student.prezime].filter(Boolean).join(' ') || c.predaja.student.email || ''}` : '', c.predaja?.predajaId ? ` · Predaja #${c.predaja.predajaId}` : ''].join('')),
        h('span', null, ' ', h('button', { className: 'link-button', onClick: () => izmeniKomentar(c) }, 'Izmeni'), ' ', h('button', { className: 'link-button', onClick: () => obrisiKomentar(c) }, 'Obriši'))
      ))) : h('p', { className: 'empty-state' }, 'Niste ostavili nijedan komentar.')
    ) : page === 'todos' ? h('section', { className: 'react-page' },
      h('div', { className: 'page-heading' }, h('div', null, h('h2', null, 'TODO lista'), h('p', null, 'Označeni delovi projekta (TODO) iz svih otvorenih fajlova. Klik na stavku otvara fajl i liniju.')), h('button', { onClick: loadTodos }, 'Osveži')),
      todos.length ? h('ul', { className: 'todo-list' }, ...todos.map((t, i) => h('li', { key: `${t.file}-${t.line}-${i}` }, h('button', { onClick: () => goToLine(t) }, h('span', { className: 'todo-kind' }, t.kind), h('span', null, t.message), h('small', null, `${t.file} · linija${t.endLine && t.endLine !== t.line ? 'e' : ''} ${t.line}${t.endLine && t.endLine !== t.line ? `–${t.endLine}` : ''}`))))) : h('p', { className: 'empty-state' }, 'Nisu pronađeni TODO komentari ni u jednom otvorenom fajlu.')
    ) : h('section', { className: 'react-page editor-hint' }, h('h2', null, 'Editor'), h('p', null, 'Vratite se u glavni editor preko dugmeta Editor u navigaciji.'));

    return h('div', { className: 'react-lms' },
      h('header', { className: 'react-lms-header' },
        h('div', null, h('strong', null, 'RAF LMS'), h('span', null, 'Radni prostor')),
        h('nav', { className: 'react-nav' },
          !JE_NASTAVNIK() && h('button', { className: page === 'editor' ? 'active' : '', onClick: () => { setPage('editor'); document.getElementById('react-workspace').hidden = true; document.getElementById('workbench').hidden = false; } }, 'Editor'),
          showSubmissions && h('button', { className: page === 'submissions' ? 'active' : '', onClick: () => { setPage('submissions'); document.getElementById('workbench').hidden = true; document.getElementById('react-workspace').hidden = false; loadSubmissions(); } }, 'Pregled radova'),
          showMine && h('button', { className: page === 'mine' ? 'active' : '', onClick: () => { setPage('mine'); document.getElementById('workbench').hidden = true; document.getElementById('react-workspace').hidden = false; } }, 'Moji radovi'),
          showOrg && h('button', { className: page === 'org' ? 'active' : '', onClick: () => { setPage('org'); document.getElementById('workbench').hidden = true; document.getElementById('react-workspace').hidden = false; } }, 'Organizacija'),
          JE_NASTAVNIK()
            ? h('button', { className: page === 'comments' ? 'active' : '', onClick: () => { setPage('comments'); document.getElementById('workbench').hidden = true; document.getElementById('react-workspace').hidden = false; loadMyComments(); } }, 'Komentari')
            : h('button', { className: page === 'todos' ? 'active' : '', onClick: () => { setPage('todos'); document.getElementById('workbench').hidden = true; document.getElementById('react-workspace').hidden = false; loadTodos(); } }, 'TODO lista')
        )
      ),
      pageContent
    );
  }

  VK.initReactWorkspace = function () {
    const mount = document.getElementById('react-workspace');
    if (!mount || !window.ReactDOM?.createRoot || mount.dataset.mounted) return;
    mount.dataset.mounted = 'true';
    window.ReactDOM.createRoot(mount).render(h(Workspace));
    const submissionsButton = document.getElementById('act-submissions');
    const todoButton = document.getElementById('act-todo');
    // Ako je klik došao sa dashboarda (editor još nije otvoren), prvo otvorimo
    // editor — dugme "Otvori editor" radi i dok mu je roditelj sakriven.
    const ensureEditorOpen = () => {
      const app = document.getElementById('app-container');
      if (app && app.style.display === 'none') document.getElementById('btn-otvori-editor').click();
    };
    if (submissionsButton) submissionsButton.addEventListener('click', () => {
      ensureEditorOpen();
      mount.hidden = false; document.getElementById('workbench').hidden = true;
      window.dispatchEvent(new CustomEvent('react-open-submissions'));
    });
    if (todoButton) todoButton.addEventListener('click', () => {
      ensureEditorOpen();
      mount.hidden = false; document.getElementById('workbench').hidden = true;
      window.dispatchEvent(new CustomEvent('react-open-todos'));
    });
  };
})();
