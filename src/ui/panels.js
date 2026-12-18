// 左上のボタンで開く小さな画面（きろく・おと・もちもの）。同時に開くのは1つだけ。
export function createPanels() {
  const entries = [];

  function setOpen(entry, open) {
    const was = !entry.panel.hidden;
    entry.panel.hidden = !open;
    entry.button?.setAttribute('aria-expanded', String(open));
    if (open) entry.onOpen?.();
    else if (was) entry.onClose?.();
  }

  return {
    /** button を押すと panel が開く。panel の中の .panel-close で閉じる。onClose は、開いていたのを閉じたとき */
    add({ button, panel, onOpen, onClose }) {
      const entry = { button, panel, onOpen, onClose };
      entries.push(entry);
      button?.addEventListener('click', () => {
        const open = panel.hidden;
        for (const other of entries) setOpen(other, other === entry && open);
      });
      panel.querySelector('.panel-close')?.addEventListener('click', () => setOpen(entry, false));
      return {
        open() { for (const other of entries) setOpen(other, other === entry); },
        close() { setOpen(entry, false); },
      };
    },
    closeAll() {
      for (const entry of entries) setOpen(entry, false);
    },
  };
}
