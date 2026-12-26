const note = document.querySelector(".refresh-note");
const paused = () =>
  document.querySelector('details[open], [aria-expanded="true"]');
document.addEventListener(
  "toggle",
  () => {
    if (note)
      note.textContent = paused()
        ? "Refresh paused while viewing details"
        : "Updates every minute";
  },
  true,
);
setInterval(() => {
  if (!document.hidden && !paused()) location.reload();
}, 60_000);
