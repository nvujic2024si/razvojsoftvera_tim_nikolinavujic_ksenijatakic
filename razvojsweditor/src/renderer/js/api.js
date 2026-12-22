(function () {
  'use strict';
  const VK = (window.LMS = window.LMS || {});

  VK.api = {
    baseUrl: 'http://localhost:8090/api',

    getToken() {
      return localStorage.getItem('lms_token');
    },

    setToken(token) {
      localStorage.setItem('lms_token', token);
    },

    logout() {
      localStorage.removeItem('lms_token');
      localStorage.removeItem('lms_uloga');
      window.location.reload();
    },

    async request(endpoint, options = {}) {
      // Login NE sme da šalje stari token — istekli/loš JWT pravi da
      // security filter odbije i sam login (401 + prazan odgovor).
      const token = endpoint === '/auth/login' ? null : this.getToken();
      const headers = {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
        ...options.headers
      };

      // Tajmaut od 10 sekundi
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      try {
        const response = await fetch(`${this.baseUrl}${endpoint}`, {
          ...options,
          headers,
          signal: controller.signal
        });
        clearTimeout(timeoutId);

        if (!response.ok) {
          // 401 van logina znači da je token istekao — obriši ga da bi
          // sledeći pokušaj bio čist (npr. login posle restarta app-a).
          if (response.status === 401 && endpoint !== '/auth/login') {
            localStorage.removeItem('lms_token');
          }
          const error = await response.json().catch(() => ({ detail: 'Greška na serveru' }));
          throw new Error(error.detail || 'Došlo je do greške.');
        }
        // Neki endpointi (npr. DELETE) vraćaju prazan odgovor — ne parsiraj ga.
        const text = await response.text();
        return text ? JSON.parse(text) : null;
      } catch (err) {
        clearTimeout(timeoutId);
        if (err.name === 'AbortError') {
          throw new Error('Server ne odgovara (Timeout). Da li je Spring Boot pokrenut?');
        }
        throw err;
      }
    },

    // Binarni odgovor (ZIP) — ne parsira JSON.
    async requestBlob(endpoint) {
      const token = this.getToken();
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30000);
      try {
        const response = await fetch(`${this.baseUrl}${endpoint}`, {
          headers: token ? { 'Authorization': `Bearer ${token}` } : {},
          signal: controller.signal
        });
        clearTimeout(timeoutId);
        if (!response.ok) {
          const error = await response.json().catch(() => ({ detail: 'Greška na serveru' }));
          throw new Error(error.detail || 'Došlo je do greške.');
        }
        return await response.blob();
      } catch (err) {
        clearTimeout(timeoutId);
        if (err.name === 'AbortError') throw new Error('Server ne odgovara (Timeout).');
        throw err;
      }
    },

    async login(email, lozinka) {
      const data = await this.request('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, lozinka })
      });
      this.setToken(data.token);
      localStorage.setItem('lms_uloga', data.uloga);
      return data;
    }
  };
})();
