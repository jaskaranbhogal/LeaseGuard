export function revealMapResult(panelId: string, resultId: string) {
  if (typeof document === 'undefined') return;
  const panel = document.getElementById(panelId);
  const result = document.getElementById(resultId);
  if (!panel || !result || !panel.contains(result)) return;
  const viewport = panel.getBoundingClientRect();
  const row = result.getBoundingClientRect();
  if (row.top < viewport.top) panel.scrollTop += row.top - viewport.top;
  else if (row.bottom > viewport.bottom)
    panel.scrollTop += Math.min(
      row.bottom - viewport.bottom,
      row.top - viewport.top,
    );
}
