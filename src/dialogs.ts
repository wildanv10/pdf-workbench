/**
 * Closes a modal dialog on a click in the dimmed area around it. Clicks on the
 * dialog's own padding also report the dialog as their target, so the position
 * has to be checked. A drag that merely ends outside does not count.
 */
export function closeOnOutsideClick(box: HTMLDialogElement) {
  const outside = (e: MouseEvent) => {
    const r = box.getBoundingClientRect();
    return e.target === box && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
  };
  let startedOutside = false;
  box.addEventListener('pointerdown', (e) => (startedOutside = outside(e)));
  box.addEventListener('click', (e) => {
    if (startedOutside && outside(e)) box.close();
    startedOutside = false;
  });
}
