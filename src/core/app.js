// アプリとして入れて使うための準備。
//   - sw.js を動かす：ファイルをしまっておき、通信がない所でも部屋を開けるようにする
//   - セーブデータ（localStorage）を、ブラウザの片づけで消されにくくしてもらう
export function setupApp() {
  if ('serviceWorker' in navigator && window.isSecureContext) {
    const register = () => navigator.serviceWorker.register('sw.js').catch((error) => console.warn('通信なしで開く準備ができませんでした。', error));
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
  }
  navigator.storage?.persist?.().catch(() => {});
}
