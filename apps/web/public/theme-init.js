// Aplica o tema salvo antes do primeiro paint. Fica em arquivo próprio porque a CSP bloqueia script inline.
(function () {
  try {
    var mode = localStorage.getItem('andoriko-theme');
    if (mode !== 'light' && mode !== 'system') mode = 'dark';
    var light =
      mode === 'light' ||
      (mode === 'system' && matchMedia('(prefers-color-scheme: light)').matches);
    document.documentElement.setAttribute('data-theme', light ? 'light' : 'dark');
    document.documentElement.setAttribute('data-theme-mode', mode);
  } catch {
    // Sem acesso ao armazenamento, vale o tema escuro, que é o padrão da lib.
  }
})();
