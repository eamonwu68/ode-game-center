(function () {
  function mount() {
    if (!document.body || document.getElementById('epic-return-btn')) return;
    var btn = document.createElement('button');
    btn.id = 'epic-return-btn';
    btn.type = 'button';
    btn.textContent = '← 返回 ODE 游戏中心';
    btn.title = '返回 Epic 风格的新界面';
    btn.setAttribute('style', [
      'position:fixed', 'right:22px', 'bottom:20px', 'z-index:2147483647',
      'height:38px', 'padding:0 16px', 'border:1px solid rgba(255,255,255,.18)',
      'border-radius:10px', 'background:rgba(16,18,26,.94)', 'color:#f5f7fb',
      'font:600 13px "Segoe UI","Microsoft YaHei UI",sans-serif',
      'box-shadow:0 10px 28px rgba(0,0,0,.45)', 'cursor:pointer',
      '-webkit-app-region:no-drag', 'backdrop-filter:blur(14px)'
    ].join(';'));
    btn.addEventListener('click', function () { window.location.href = 'index.html'; });
    document.body.appendChild(btn);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
  setTimeout(mount, 800);
})();
