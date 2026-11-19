// Keep the legacy /#chgk bookmark working without changing Todolnik's React router.
// The player is a standalone file served from the same origin.
(() => {
  const redirectIfChgk = () => {
    if (window.location.hash.toLowerCase() === '#chgk') {
      window.location.replace('/chgk_new.html');
    }
  };

  redirectIfChgk();
  window.addEventListener('hashchange', redirectIfChgk);
})();
