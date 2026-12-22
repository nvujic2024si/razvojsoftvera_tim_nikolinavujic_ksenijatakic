(function () {
  'use strict';
  const VK = (window.LMS = window.LMS || {});

  VK.loadMonaco = function loadMonaco() {
    return new Promise((resolve, reject) => {
      const amdRequire = window.require;
      if (typeof amdRequire !== 'function' || typeof amdRequire.config !== 'function') {
        reject(new Error('Monaco loader (node_modules/monaco-editor/min/vs/loader.js) nije pronađen.'));
        return;
      }

      const nodeModules = new URL('../../node_modules/', document.baseURI);
      amdRequire.config({
        paths: {
          vs: new URL('monaco-editor/min/vs', nodeModules).href,
        },
      });

      amdRequire(
        ['vs/editor/editor.main'],
        () => resolve({ monaco: window.monaco }),
        (err) => reject(new Error('Monaco editor nije učitan: ' + ((err && err.message) || err))),
      );
    });
  };
})();
