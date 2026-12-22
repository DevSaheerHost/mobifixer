(() => {
  const nav = document.querySelector('#bottomNav');
  if (!nav) return;
  // Track scroll position separately for each scrollable container
  const scrollPositions = new WeakMap();
  const ignoreSelector = '.ai-messages, .ai-chat-wrap, .entries';

  function onScrollDown() {
    nav.classList.add('scrolling');
  }

  function onScrollUp() {
    nav.classList.remove('scrolling');
  }

  document.addEventListener("scroll", (e) => {
    const target = e.target === document ? document.documentElement : e.target;

    // Ensure target is an Element before calling .matches() / .closest()
    if (!(target instanceof Element)) return;

    if (target.matches(ignoreSelector) || target.closest(ignoreSelector)) {
      return;
    }

    if (target.scrollHeight <= target.clientHeight) return;

    const currentScrollTop = target.scrollTop;
    const lastScrollTop = scrollPositions.get(target) || 0;

    if (currentScrollTop <= 0) {
      onScrollUp();
      scrollPositions.set(target, 0);
      return;
    }

    if (currentScrollTop > lastScrollTop) {
      onScrollDown();
    } else if (currentScrollTop < lastScrollTop) {
      onScrollUp();
    }

    scrollPositions.set(target, currentScrollTop);
  }, { capture: true, passive: true });
})();
