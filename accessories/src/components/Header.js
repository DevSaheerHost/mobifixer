function currentRoute() {
  const raw = location.hash.replace(/^#\/?/, "").split("?")[0].toLowerCase();
  if (raw === "product" || raw === "products") return "product";
  if (raw === "add-product") return "add-product";
  if (raw === "about") return "about";
  return "home";
}

export default function Header() {
  const route = currentRoute();
  const active = (name) => (route === name ? "active" : "");

  const header = document.createElement("header");
  header.className = "app-header";
  header.innerHTML = `
    <div class="header-inner">
      <a class="brand" href="#home" aria-label="MobiFixer Accessories home">
        <span class="brand-mark"><i class="fa-solid fa-boxes-stacked"></i></span>
        <span class="brand-text">
          <strong>MobiFixer</strong>
          <span>Accessories</span>
        </span>
      </a>
      <nav class="main-nav" aria-label="Primary">
        <a href="#home" class="${active("home")}"><i class="fa-solid fa-house"></i><span>Home</span></a>
        <a href="#product" class="${active("product")}"><i class="fa-solid fa-box"></i><span>Products</span></a>
        <a href="#about" class="${active("about")}"><i class="fa-solid fa-circle-info"></i><span>About</span></a>
        <a class="add-product nav-cta ${active("add-product")}" href="#add-product"><i class="fa-solid fa-plus"></i><span>Add Product</span></a>
      </nav>
    </div>
  `;
  return header;
}
