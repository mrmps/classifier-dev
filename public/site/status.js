setInterval(() => {
  if (!document.hidden && !document.querySelector('details[open], [aria-expanded="true"]')) location.reload();
}, 60_000);
