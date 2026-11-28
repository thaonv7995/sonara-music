export {};

const BUTTON_ID = 'pm2-universal-capture-pill';

function mountCapturePill(): void {
  if (document.getElementById(BUTTON_ID)) return;

  const btn = document.createElement('button');
  btn.id = BUTTON_ID;
  btn.textContent = '+ Personal Music v2';
  Object.assign(btn.style, {
    position: 'fixed',
    right: '20px',
    bottom: '20px',
    zIndex: '2147483647',
    padding: '10px 16px',
    borderRadius: '9999px',
    border: '1px solid rgba(255,255,255,0.16)',
    background: 'rgba(24, 24, 27, 0.9)',
    backdropFilter: 'blur(14px)',
    color: '#ffffff',
    fontSize: '12px',
    fontWeight: '600',
    cursor: 'pointer',
    boxShadow: '0 10px 25px rgba(0,0,0,0.45)',
  });

  btn.addEventListener('click', () => {
    btn.textContent = 'Đang gửi về Server...';
    chrome.runtime.sendMessage(
      {
        type: 'PM2_CAPTURE_URL',
        url: window.location.href,
        title: document.title,
      },
      (resp: { ok?: boolean }) => {
        btn.textContent = resp?.ok ? '✓ Đã xếp hàng CMAF' : '⚠ Chưa đăng nhập';
        setTimeout(() => {
          btn.textContent = '+ Personal Music v2';
        }, 2500);
      },
    );
  });

  document.body.appendChild(btn);
}

if (typeof document !== 'undefined') {
  mountCapturePill();
}
