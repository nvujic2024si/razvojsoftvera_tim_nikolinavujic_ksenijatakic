(function () {
  'use strict';
  const VK = (window.LMS = window.LMS || {});

  VK.initAuth = function() {
    const loginView = document.getElementById('login-view');
    const dashView = document.getElementById('dashboard-view');
    const appContainer = document.getElementById('app-container');
    const btnLogin = document.getElementById('btn-login');
    const btnOdjaviSe = document.getElementById('btn-logout');

    // "Dimni test" (npm run smoke / --smoke): preskačemo login i odmah
    // podižemo editor da bi provere okruženja mogle da se izvrše.
    if (window.electronAPI && window.electronAPI.getAppInfo) {
      window.electronAPI.getAppInfo().then((info) => {
        if (info && info.isSmoke) {
          loginView.style.display = 'none';
          dashView.style.display = 'none';
          appContainer.style.display = 'flex';
          VK.boot();
        }
      }).catch(() => {});
    }

    // React radni prostor se montira odmah (skriven) da bi dugmad u activity
    // baru radila i sa dashboarda, pre nego što se editor otvori.
    if (VK.initReactWorkspace) VK.initReactWorkspace();

    btnLogin.addEventListener('click', async () => {
      const email = document.getElementById('login-email').value.trim();
      const lozinka = document.getElementById('login-password').value;
      const errorDiv = document.getElementById('login-error');

      try {
        await VK.api.login(email, lozinka);
        await ucitajMojePodatke();
        window.dispatchEvent(new Event('lms-auth-changed'));
        showDashboard();
      } catch (err) {
        errorDiv.textContent = err.message;
        errorDiv.style.display = 'block';
      }
    });

    btnOdjaviSe.addEventListener('click', () => VK.api.logout());

    const osFillButton = document.getElementById('btn-os-autofill');
    if (osFillButton && window.electronAPI?.getOsUser) {
      osFillButton.addEventListener('click', async () => {
        const target = document.getElementById('student-os-user');
        try {
          const osUser = await window.electronAPI.getOsUser();
          target.textContent = osUser?.username || 'Nepoznat nalog';
          target.title = osUser?.homedir || '';
        } catch (e) { target.textContent = 'Nije moguće učitati nalog'; }
      });
    }

    document.getElementById('act-dashboard').addEventListener('click', () => {
      appContainer.style.display = 'none';
      dashView.style.display = 'block';
    });

    function showDashboard() {
      // Obavesti radni prostor o ulogovanoj ulozi (radi i sa sačuvanim tokenom,
      // ne samo posle svežeg logina) — nastavnik se usmerava na "Predati radovi".
      window.dispatchEvent(new Event('lms-auth-changed'));
      loginView.style.display = 'none';
      dashView.style.display = 'block';
      appContainer.style.display = 'none';

      const uloga = localStorage.getItem('lms_uloga');
      const dashActionsNastavnik = document.getElementById('dash-actions-nastavnik');
      const dashActionsStudent = document.getElementById('dash-actions-student');

      ucitajMojePodatke(); // ime, prezime, email, broj indeksa sa servera

      if (uloga === 'NASTAVNIK') {
        document.getElementById('dash-user-name').textContent = 'Nastavnik';
        document.getElementById('dash-user-name').style.color = '#fabd2f';
        dashActionsNastavnik.style.display = 'block';
        dashActionsStudent.style.display = 'none';
        const submissionsButton = document.getElementById('act-submissions');
        if (submissionsButton) submissionsButton.style.display = 'flex';
      } else {
        document.getElementById('dash-user-name').textContent = 'Student';
        document.getElementById('dash-user-name').style.color = '#b8bb26';
        dashActionsNastavnik.style.display = 'none';
        dashActionsStudent.style.display = 'block';
        const submissionsButton = document.getElementById('act-submissions');
        if (submissionsButton) submissionsButton.style.display = 'none';
        ucitajTermineZaStudenta();
        ucitajOsNalog(); // bonus: automatsko popunjavanje OS naloga
        ucitajGitHubPodešavanja();
        // Ako student već ima preuzetu predaju (npr. drugi računar / restart),
        // nastavi automatsko slanje i osposobi dugme za predaju.
        if (localStorage.getItem('lms_predaja_id')) {
          const btnPredaj = document.getElementById('btn-predaj-rad');
          if (btnPredaj) btnPredaj.disabled = false;
          pokreniAutoSlanje();
        }
      }
    }

    // Podaci ulogovanog korisnika (GET /auth/me) — prikaz na dashboardu.
    async function ucitajMojePodatke() {
      try {
        const me = await VK.api.request('/auth/me');
        localStorage.setItem('lms_user', JSON.stringify(me));
        const punoIme = [me.ime, me.prezime].filter(Boolean).join(' ');
        const imeEl = document.getElementById('student-ime');
        const emailEl = document.getElementById('student-email');
        const indeksEl = document.getElementById('student-indeks');
        if (imeEl) imeEl.textContent = punoIme || '—';
        if (emailEl) emailEl.textContent = me.email || '—';
        if (indeksEl) indeksEl.textContent = me.brojIndeksa || '—';
        const dashUser = document.getElementById('dash-user-name');
        if (dashUser && punoIme) dashUser.textContent = punoIme;
      } catch (e) {
        // /auth/me možda ne postoji na starijem serveru — dashboard i dalje radi.
        console.warn('Nije moguće učitati podatke korisnika:', e.message);
      }
    }

    // Bonus: automatsko popunjavanje OS naloga (bez klika na dugme)
    async function ucitajOsNalog() {
      const target = document.getElementById('student-os-user');
      if (!target || !window.electronAPI?.getOsUser) return;
      try {
        const osUser = await window.electronAPI.getOsUser();
        target.textContent = osUser?.username || 'Nepoznat nalog';
        target.title = osUser?.homedir || '';
      } catch (e) { target.textContent = 'Nije moguće učitati nalog'; }
    }

    // --- LOGIKA ZA STUDENTA (Preuzimanje zadatka) ---
    const terminiMapa = {}; // terminId -> TerminResponse (za tajmer)

    async function ucitajTermineZaStudenta() {
      const selectTermin = document.getElementById('student-termin');
      const selectGrupa = document.getElementById('student-grupa');
      try {
        const termini = await VK.api.request('/termin/all');
        selectTermin.innerHTML = '<option value="">Izaberite termin</option>';
        termini.forEach(t => {
          terminiMapa[t.terminId] = t;
          const opt = document.createElement('option');
          opt.value = t.terminId;
          opt.textContent = `${t.ucionica} (${new Date(t.vremePocetka).toLocaleString()})`;
          selectTermin.appendChild(opt);
        });

        selectTermin.addEventListener('change', async (e) => {
          const tId = e.target.value;
          if (!tId) return;
          selectGrupa.innerHTML = '<option value="">Učitavanje...</option>';
          const grupe = await VK.api.request(`/grupa/termin/${tId}`);
          selectGrupa.innerHTML = '<option value="">Izaberite grupu</option>';
          grupe.forEach(g => {
            const opt = document.createElement('option');
            opt.value = g.grupaId;
            opt.textContent = g.nazivGrupe;
            selectGrupa.appendChild(opt);
          });
        });
      } catch (err) {
        console.error(err);
      }
    }

    const btnPreuzmi = document.getElementById('btn-preuzmi-zadatak');
    if (btnPreuzmi) {
      btnPreuzmi.addEventListener('click', async () => {
        const terminId = document.getElementById('student-termin').value;
        const grupaId = document.getElementById('student-grupa').value;
        const msg = document.getElementById('student-msg');

        if (!terminId || !grupaId) {
          msg.textContent = 'Izaberite termin i grupu!';
          msg.style.color = '#fb4934';
          msg.style.display = 'block';
          return;
        }

        btnPreuzmi.textContent = 'Preuzimanje...';
        btnPreuzmi.disabled = true;
        msg.style.display = 'none';

        try {
          const predaja = await VK.api.request('/predaja/preuzmi', {
            method: 'POST',
            body: JSON.stringify({ terminId: Number(terminId), grupaId: Number(grupaId) })
          });

          const token = VK.api.getToken();
          const res = await fetch(`${VK.api.baseUrl}/predaja/${predaja.predajaId}/zadatak`, {
            headers: { 'Authorization': `Bearer ${token}` }
          });

          if (!res.ok) throw new Error('Neuspešno preuzimanje fajla sa servera.');
          const arrayBuffer = await res.arrayBuffer();

          // Ime foldera prepoznatljivo u Exploreru: "Zadatak_<grupa>"
          const grupaSel = document.getElementById('student-grupa');
          const grupaText = (grupaSel && grupaSel.selectedOptions[0] && grupaSel.selectedOptions[0].textContent || '').trim();
          const folderLabel = 'Zadatak_' + (grupaText || ('Grupa_' + grupaId));
          const result = await window.electronAPI.extractTaskZip(arrayBuffer, folderLabel);

          if (result.success) {
            msg.textContent = 'Uspešno preuzeto! Otvaram editor...';
            msg.style.color = '#b8bb26';
            msg.style.display = 'block';

            // Pamnimo predaju i folder zadatka — trebaju za predaju rada.
            localStorage.setItem('lms_predaja_id', String(predaja.predajaId));
            localStorage.setItem('lms_task_dir', result.path);
            const btnPredaj = document.getElementById('btn-predaj-rad');
            if (btnPredaj) btnPredaj.disabled = false;

            // Automatsko periodično slanje (bonus) — svakih 5 minuta
            pokreniAutoSlanje();

            // VK.boot() je asinhron — explorer postavljamo kad se završi.
            document.getElementById('btn-otvori-editor').click();
            VK.boot().then(async () => {
              // Tajmer do kraja termina (bonus) — VK.examTimer nastaje tek u boot().
              const termin = terminiMapa[Number(terminId)];
              if (VK.examTimer && termin && termin.vremeZavrsetka) {
                VK.examTimer.start(termin.vremeZavrsetka);
              }
              if (VK.explorerView) {
                await VK.explorerView.setRoot(result.path, 'Zadatak');
                // Odmah otvori sve fajlove zadatka — bez dvostrukog klika.
                await VK.explorerView.openAllFiles();
              }
            });
          } else {
            throw new Error(result.error);
          }
        } catch (err) {
          msg.textContent = err.message;
          msg.style.color = '#fb4934';
          msg.style.display = 'block';
        } finally {
          btnPreuzmi.textContent = 'Preuzmi zadatak (ZIP)';
          btnPreuzmi.disabled = false;
        }
      });
    }

    // --- PREDAJA RADA (Student) ---
    // Pakujemo folder zadatka u ZIP (u main procesu, preko IPC-a) i šaljemo
    // ga na /predaja/{predajaId}/predaj. Server dozvoljava ponovnu predaju do
    // isteka termina — poslednja verzija prepisuje prethodnu.
    //
    // Automatsko slanje (bonus): tajmer je u MAIN procesu — on povremeno šalje
    // komandu 'app:auto-submit', a renderer je izvršava pozivom posaljiRad().
    // Tako slanje radi i ako se renderer ponovo učita.

    async function posaljiRad() {
      const predajaId = localStorage.getItem('lms_predaja_id');
      const taskDir = localStorage.getItem('lms_task_dir');
      if (!predajaId || !taskDir) return { ok: false, error: 'Nema aktivne predaje.' };

      // ZIP se pravi od fajlova na disku, pa prvo sačuvaj izmene iz otvorenih tabova.
      if (VK.documents) {
        for (const doc of VK.documents.docs) {
          if (doc.path && VK.documents.isDirty(doc)) await VK.documents.save(doc);
        }
      }

      // Skriveni čvorovi u stablu ("ukloni iz prikaza") ne ulaze u predaju.
      const iskljuceni = VK.explorerView && VK.explorerView.hiddenPaths ? VK.explorerView.hiddenPaths() : [];
      const zipBytes = await window.electronAPI.createZipFromDir(taskDir, iskljuceni);
      const blob = new Blob([zipBytes], { type: 'application/zip' });
      const token = VK.api.getToken();
      const formData = new FormData();
      formData.append('fajl', blob, 'resenje.zip');

      const res = await fetch(`${VK.api.baseUrl}/predaja/${predajaId}/predaj`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` },
        body: formData
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: 'Greška' }));
        throw new Error(err.detail || 'Server je odbio predaju.');
      }

      // Bonus: kopija rešenja na GitHub repozitorijum (ako je podešen).
      backupNaGitHub(zipBytes, predajaId).catch((e) =>
        console.warn('GitHub backup nije uspeo:', e.message));

      return { ok: true };
    }

    // --- Bonus: integracija sa GitHub-om (čuvanje rešenja u repou) ---
    function ucitajGitHubPodešavanja() {
      const tokenEl = document.getElementById('gh-token');
      const repoEl = document.getElementById('gh-repo');
      const statusEl = document.getElementById('gh-status');
      const btn = document.getElementById('gh-save');
      if (!tokenEl || !repoEl || !btn) return;
      tokenEl.value = localStorage.getItem('lms_gh_token') || '';
      repoEl.value = localStorage.getItem('lms_gh_repo') || '';
      if (statusEl) statusEl.textContent = repoEl.value ? 'podešeno' : '';
      btn.addEventListener('click', () => {
        const token = tokenEl.value.trim();
        const repo = repoEl.value.trim();
        if (token) localStorage.setItem('lms_gh_token', token);
        else localStorage.removeItem('lms_gh_token');
        if (repo) localStorage.setItem('lms_gh_repo', repo);
        else localStorage.removeItem('lms_gh_repo');
        if (statusEl) statusEl.textContent = repo ? 'sačuvano ✓' : 'obrisano';
      });
    }

    function bytesUBazu64(bytes) {
      let binary = '';
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
      }
      return btoa(binary);
    }

    async function backupNaGitHub(zipBytes, predajaId) {
      const token = localStorage.getItem('lms_gh_token');
      const repo = localStorage.getItem('lms_gh_repo');
      if (!token || !repo || !repo.includes('/')) return;
      const [owner, repoName] = repo.split('/');
      const path = `resenja/predaja-${predajaId}-${Date.now()}.zip`;
      const headers = {
        'Authorization': `Bearer ${token}`,
        'Accept': 'application/vnd.github+json',
        'Content-Type': 'application/json'
      };
      // Ako fajl već postoji na toj putanji treba mu sha — koristimo jedinstveno
      // ime po timestamp-u, pa ga neće biti; ipak proveravamo radi sigurnosti.
      const postojeci = await fetch(
        `https://api.github.com/repos/${owner}/${repoName}/contents/${path}`, { headers });
      const body = {
        message: `Rešenje predaje #${predajaId}`,
        content: bytesUBazu64(zipBytes)
      };
      if (postojeci.ok) body.sha = (await postojeci.json()).sha;
      const res = await fetch(
        `https://api.github.com/repos/${owner}/${repoName}/contents/${path}`, {
          method: 'PUT', headers, body: JSON.stringify(body)
        });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || `GitHub ${res.status}`);
      }
      VK.toast('Rešenje backupovano na GitHub.', 'success', 3000);
    }

    // Komanda iz main procesa: periodično slanje (bonus).
    if (window.electronAPI?.onAutoSubmit) {
      window.electronAPI.onAutoSubmit(async () => {
        try {
          const r = await posaljiRad();
          if (r.ok) VK.toast('Automatski poslato rešenje.', 'success', 2500);
        } catch (e) {
          console.warn('Automatska predaja nije uspela:', e.message);
        }
      });
    }

    function pokreniAutoSlanje() {
      if (!localStorage.getItem('lms_predaja_id')) return;
      if (window.electronAPI?.startAutoSubmit) window.electronAPI.startAutoSubmit();
    }

    const btnPredaj = document.getElementById('btn-predaj-rad');
    if (btnPredaj) {
      btnPredaj.addEventListener('click', async () => {
        const msg = document.getElementById('student-msg');
        if (!localStorage.getItem('lms_predaja_id') || !localStorage.getItem('lms_task_dir')) {
          msg.textContent = 'Najpre preuzmite zadatak.';
          msg.style.color = '#fb4934';
          msg.style.display = 'block';
          return;
        }

        btnPredaj.textContent = 'Slanje...';
        btnPredaj.disabled = true;
        msg.style.display = 'none';

        try {
          await posaljiRad();
          msg.textContent = 'Uspešno poslat rad!';
          msg.style.color = '#b8bb26';
          msg.style.display = 'block';
          pokreniAutoSlanje();
        } catch (err) {
          msg.textContent = err.message;
          msg.style.color = '#fb4934';
          msg.style.display = 'block';
        } finally {
          btnPredaj.textContent = 'Predaj rad';
          btnPredaj.disabled = false;
        }
      });
    }

    // Otvaranje praznog editora / radnog prostora (i za studenta, bez preuzimanja zadatka)
    function otvoriRadniProstor() {
      dashView.style.display = 'none';
      appContainer.style.display = 'flex';
      // Nastavnik ne radi u editoru — krije se activity bar i Explorer;
      // editor se otvara samo read-only kroz "Otvori kod" kod pregleda.
      appContainer.classList.toggle('nastavnik', localStorage.getItem('lms_uloga') === 'NASTAVNIK');
      if (!VK._booted) {
        VK.boot();
        VK._booted = true;
      }
    }
    document.getElementById('btn-otvori-editor').addEventListener('click', otvoriRadniProstor);
    const btnOtvoriProstor = document.getElementById('btn-otvori-radni-prostor');
    if (btnOtvoriProstor) btnOtvoriProstor.addEventListener('click', otvoriRadniProstor);
    const btnOtvoriProstorNast = document.getElementById('btn-otvori-prostor-nastavnik');
    if (btnOtvoriProstorNast) btnOtvoriProstorNast.addEventListener('click', otvoriRadniProstor);

    // Uvek kreće sa login ekrana — sesija se ne obnavlja automatski.
  };

  window.addEventListener('DOMContentLoaded', () => VK.initAuth());
})();
