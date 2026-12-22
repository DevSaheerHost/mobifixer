(() => {
  const nav = document.querySelector('#bottomNav');
  if (!nav) return;

  const scrollPositions = new WeakMap();
  const ignoreSelector = '.ai-messages, .ai-chat-wrap, .entries';
  const THRESHOLD = 5; // Minimum px scrolled before toggling class

  let ticking = false;
  let lastTarget = null;

  function onScrollDown() {
    nav.classList.add('scrolling');
  }

  function onScrollUp() {
    nav.classList.remove('scrolling');
  }

  function updateScroll() {
    const target = lastTarget;
    ticking = false;

    if (!target || target.scrollHeight <= target.clientHeight) return;

    const currentScrollTop = target.scrollTop;
    const lastScrollTop = scrollPositions.get(target) || 0;

    if (currentScrollTop <= 0) {
      onScrollUp();
      scrollPositions.set(target, 0);
      return;
    }

    // Ignore tiny scroll jitters
    if (Math.abs(currentScrollTop - lastScrollTop) < THRESHOLD) return;

    if (currentScrollTop > lastScrollTop) {
      onScrollDown();
    } else if (currentScrollTop < lastScrollTop) {
      onScrollUp();
    }

    scrollPositions.set(target, currentScrollTop);
  }

  document.addEventListener("scroll", (e) => {
    const target = e.target === document ? document.documentElement : e.target;

    if (!(target instanceof Element)) return;

    if (target.matches(ignoreSelector) || target.closest(ignoreSelector)) {
      return;
    }

    lastTarget = target;

    // Schedule update only if one isn't already pending for this frame
    if (!ticking) {
      requestAnimationFrame(updateScroll);
      ticking = true;
    }
  }, { capture: true, passive: true });
})();
