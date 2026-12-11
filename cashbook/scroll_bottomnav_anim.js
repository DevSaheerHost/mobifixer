(() => {
  const nav = document.querySelector('#bottomNav');
  let lastScrollTop = 0;

  function onScrollDown() {
    nav.classList.add('scrolling');
  }

  function onScrollUp() {
    nav.classList.remove('scrolling');
  }

  document.addEventListener("scroll", (e) => {
    const target = e.target === document ? document.documentElement : e.target;


    if (target.matches('.ai-messages, .ai-chat-wrap, .entries') || target.closest('.ai-messages, .ai-chat-wrap, .entries')) {
      return;
    }

    const currentScrollTop = target.scrollTop;

    if (target.scrollHeight <= target.clientHeight) return;

    if (currentScrollTop <= 0) {
      onScrollUp();
      lastScrollTop = 0;
      return;
    }

    if (currentScrollTop > lastScrollTop) {
      onScrollDown();
    } else if (currentScrollTop < lastScrollTop) {
      onScrollUp();
    }

    lastScrollTop = currentScrollTop;
  }, { capture: true, passive: true });
})();
