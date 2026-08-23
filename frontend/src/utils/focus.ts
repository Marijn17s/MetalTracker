const TEXT_ENTRY_SELECTOR = 'input, textarea, select';

/** Clicking a wrapping label or empty webview surface was putting the field back. */
export function installOutsidePointerBlur(): void {
  document.addEventListener(
    'pointerdown',
    (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(TEXT_ENTRY_SELECTOR)) return;

      const activeElement = document.activeElement;
      if (!(activeElement instanceof HTMLElement)) return;
      if (!activeElement.matches(TEXT_ENTRY_SELECTOR)) return;

      const label = target.closest('label');
      if (label?.control && label.control !== activeElement) return;
      if (label?.control === activeElement) {
        label.addEventListener('click', (clickEvent) => clickEvent.preventDefault(), {
          once: true,
          capture: true,
        });
      }

      activeElement.blur();
    },
    true,
  );
}
