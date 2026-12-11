(() => {
  const frame = document.getElementById('offerwall-frame');
  const loading = document.getElementById('wall-loading');
  const errorBox = document.getElementById('wall-error');
  const errorText = document.getElementById('wall-error-text');
  const codesList = document.getElementById('codes-list');
  const retry = document.getElementById('retry-wall');
  const menuButton = document.querySelector('.menu-toggle');
  const nav = document.querySelector('.header-nav');
  document.getElementById('year').textContent = new Date().getFullYear();

  menuButton.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    menuButton.setAttribute('aria-expanded', String(open));
  });
  nav.querySelectorAll('a').forEach((link) => link.addEventListener('click', () => {
    nav.classList.remove('open'); menuButton.setAttribute('aria-expanded', 'false');
  }));

  async function loadWall() {
    frame.classList.add('hidden'); errorBox.classList.add('hidden'); loading.classList.remove('hidden');
    try {
      const response = await fetch('/api/offerwall-url', { credentials: 'same-origin', cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || !data.url) throw new Error(data.error || 'Offerwall configuration is incomplete.');
      frame.src = data.url;
      frame.onload = () => { loading.classList.add('hidden'); frame.classList.remove('hidden'); };
      // Keep the loader visible if the remote iframe does not finish loading.
      window.setTimeout(() => {
        if (frame.src && !frame.classList.contains('hidden')) return;
        loading.classList.add('hidden'); errorText.textContent = 'The offerwall took too long to respond. Please try again.'; errorBox.classList.remove('hidden');
      }, 18000);
    } catch (error) {
      loading.classList.add('hidden'); errorText.textContent = error.message; errorBox.classList.remove('hidden');
    }
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  }

  async function loadCodes() {
    try {
      const response = await fetch('/api/my-codes', { credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) return;
      const data = await response.json();
      if (!Array.isArray(data.codes) || data.codes.length === 0) {
        codesList.innerHTML = '<div class="empty-codes"><div class="empty-icon">⌁</div><b>No codes yet</b><span>Complete an eligible offer and wait for confirmation.</span></div>';
        return;
      }
      codesList.innerHTML = data.codes.map((item) => `
        <div class="code-item">
          <div><b>${escapeHtml(item.offer)}</b><small>$${Number(item.payout).toFixed(2)} publisher payout · Expires ${new Date(item.expiresAt).toLocaleString()}</small></div>
          <div><span class="code-value">${escapeHtml(item.code)}</span><button class="copy-code" type="button" data-code="${escapeHtml(item.code)}" aria-label="Copy verification code">COPY</button></div>
        </div>`).join('');
      codesList.querySelectorAll('.copy-code').forEach((button) => button.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(button.dataset.code); button.textContent = 'COPIED'; }
        catch { button.textContent = 'SELECT CODE'; }
      }));
    } catch { /* A temporary polling failure should not interrupt offer completion. */ }
  }

  retry.addEventListener('click', loadWall);
  loadWall();
  loadCodes();
  window.setInterval(loadCodes, 15000);
})();
