(() => {
  const frame=document.getElementById('offerwall-frame');
  const loading=document.getElementById('wall-loading');
  const errorBox=document.getElementById('wall-error');
  const errorText=document.getElementById('wall-error-text');
  const codesList=document.getElementById('codes-list');
  document.getElementById('year').textContent=new Date().getFullYear();
  let wallTimer;
  async function loadWall(){
    clearTimeout(wallTimer);frame.classList.add('hidden');errorBox.classList.add('hidden');loading.classList.remove('hidden');
    try{
      const response=await fetch('/api/offerwall-url',{credentials:'same-origin',cache:'no-store'});
      const data=await response.json();
      if(!response.ok||!data.url)throw new Error(data.error||`Offerwall setup error (${response.status})`);
      frame.onload=()=>{loading.classList.add('hidden');frame.classList.remove('hidden');};
      frame.src=data.url;
      wallTimer=setTimeout(()=>{if(loading.classList.contains('hidden'))return;loading.classList.add('hidden');errorText.textContent='Offerwall.me did not respond in time. Check your placement settings and try again.';errorBox.classList.remove('hidden');},20000);
    }catch(e){loading.classList.add('hidden');errorText.textContent=e.message;errorBox.classList.remove('hidden');}
  }
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  async function loadCodes(){
    try{const r=await fetch('/api/my-codes',{credentials:'same-origin',cache:'no-store'});if(!r.ok)return;const d=await r.json();
      if(!Array.isArray(d.codes)||!d.codes.length){codesList.innerHTML='<div class="empty"><b>No verified codes yet</b><small>Complete an eligible offer and wait for confirmation.</small></div>';return;}
      codesList.innerHTML=d.codes.map(x=>`<div class="code-item"><div><b>${esc(x.offer)}</b><small>$${Number(x.payout).toFixed(2)} payout · Expires ${new Date(x.expiresAt).toLocaleString()}</small></div><div><span class="code-value">${esc(x.code)}</span><button class="copy-code" data-code="${esc(x.code)}">COPY</button></div></div>`).join('');
      codesList.querySelectorAll('.copy-code').forEach(b=>b.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(b.dataset.code);b.textContent='COPIED';}catch{b.textContent='SELECT CODE';}}));
    }catch{}
  }
  document.getElementById('retry-wall').addEventListener('click',loadWall);loadWall();loadCodes();setInterval(loadCodes,15000);
})();
