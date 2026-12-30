import { Storage } from "../utils/storage.js";
import { FBDB } from "../utils/fbdb.js";
import showToast from "../ui/toast.js";

const LOW_STOCK_THRESHOLD = 5;

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[ch]));
}

function money(n) {
  return "₹" + Number(n || 0).toLocaleString("en-IN");
}

function stockStatus(qty) {
  if (qty <= 0) return { cls: "red", label: "Out of stock" };
  if (qty <= LOW_STOCK_THRESHOLD) return { cls: "amber", label: "Low stock" };
  return { cls: "green", label: "In stock" };
}

export default async function Product() {
  const $ = (s) => document.querySelector(s);

  const addLink = $("header .add-product");
  if (addLink) addLink.onclick = () => Storage.remove("editProduct");

  let products = Storage.get("/", []);

  // 🧩 Convert object → array if needed
  if (!Array.isArray(products)) {
    products = Object.entries(products || {})
      .filter(([_, val]) => val && typeof val === "object") // remove nulls
      .map(([id, val]) => ({ id, ...val }));
  } else {
    // remove nulls from array
    products = products.filter((p) => p && typeof p === "object");
  }

  const section = document.createElement("section");
  section.className = "page product-page";

  section.innerHTML = `
    <div class="page-head">
      <div>
        <span class="eyebrow"><i class="fa-solid fa-boxes-stacked"></i>Inventory</span>
        <h2 class="page-title">Products</h2>
        <p class="page-subtitle">Search, filter and update accessory stock and pricing.</p>
      </div>
    </div>

    <div class="filter-bar toolbar">
      <div class="search-field">
        <i class="fa-solid fa-magnifying-glass"></i>
        <input type="text" id="searchInput" placeholder="Search product or model..." autocomplete="off" />
      </div>
      <div class="select-wrap">
        <select id="categorySelect">
          <option value="">All Categories</option>
        </select>
        <i class="fa-solid fa-chevron-down"></i>
      </div>
    </div>

    <div class="result-count" id="resultCount"></div>
    <div class="grid" id="productsGrid"></div>
  `;

  const filterBar = section.querySelector(".filter-bar");
  const grid = section.querySelector("#productsGrid");
  const resultCount = section.querySelector("#resultCount");
  const searchInput = section.querySelector("#searchInput");
  const categorySelect = section.querySelector("#categorySelect");

  // 🧩 Sort by sn (newest first)
  products.sort((a, b) => (b.sn ?? 0) - (a.sn ?? 0));

  // 🧩 Initial render
  renderProducts(products);
  populateCategories(products);

  // 🌐 Firebase Sync
  FBDB.fetch("/")
    .then((fbData) => {
      if (!fbData) return showToast("Offline mode ⚠️", "warning");

      const fbArray = Array.isArray(fbData) ? fbData : Object.values(fbData);
      const cleaned = fbArray.filter((p) => p && typeof p === "object");

      // 🧩 Sort by sn descending (latest first)
      cleaned.sort((a, b) => (b.sn ?? 0) - (a.sn ?? 0));

      Storage.set("/", cleaned);
      products = cleaned;

      renderProducts(applyFilters(products));
      populateCategories(cleaned);
    })
    .catch(() => showToast("Offline mode ⚠️", "warning"));

  // 🔎 Filtering logic
  filterBar.addEventListener("input", () => {
    renderProducts(applyFilters(products));
  });

  function applyFilters(list) {
    const query = searchInput.value.toLowerCase().trim();
    const selectedCat = categorySelect.value;
    return list.filter((p) => {
      const nameMatch =
        (p.prodName?.toLowerCase().includes(query) ||
          p.prodModel?.toLowerCase().includes(query)) ?? false;
      const catMatch = selectedCat ? p.prodCategory === selectedCat : true;
      return nameMatch && catMatch;
    });
  }

  // 🧱 Render cards
  function renderProducts(list) {
    grid.innerHTML = "";

    resultCount.innerHTML = list.length
      ? `Showing <strong>${list.length}</strong> ${list.length === 1 ? "product" : "products"}`
      : `Showing <strong>0</strong> products`;

    if (!list.length) {
      const hasAny = products.length > 0;
      grid.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <span class="empty-icon"><i class="fa-solid fa-${hasAny ? "magnifying-glass" : "box-open"}"></i></span>
          <h4>${hasAny ? "No matching products" : "No products yet"}</h4>
          <p>${hasAny ? "Try a different search term or category filter." : "Add your first accessory to start tracking stock."}</p>
          ${hasAny ? "" : `<a class="btn primary" href="#add-product"><i class="fa-solid fa-plus"></i>Add Product</a>`}
        </div>
      `;
      return;
    }

    list.forEach((p) => {
      const qty = Number(p.prodQuantity) || 0;
      const status = stockStatus(qty);
      const isPouch = (p.prodCategory || "").toLowerCase() === "pouch";

      const media = p.imageUrl
        ? `<img src="${esc(p.imageUrl)}" alt="${esc(p.prodName || "Product")}" class="product-img" loading="lazy" />`
        : `<span class="media-placeholder"><i class="fa-solid fa-box"></i></span>`;

      grid.insertAdjacentHTML(
        "beforeend",
        `
        <article class="product-card${isPouch ? " pouch" : ""}">
          <div class="product-media">
            ${media}
            <span class="pill ${status.cls} stock-badge"><span class="dot"></span>${status.label}</span>
            <span class="product-id">#${esc(p.sn ?? "—")}</span>
          </div>
          <div class="product-body">
            <div class="product-head">
              <h3 title="${esc(p.prodName || "Unnamed")}">${esc(p.prodName || "Unnamed")}</h3>
              <div class="model">${esc(p.prodModel || "No model")}</div>
            </div>

            <div class="product-tags">
              <span class="meta-chip"><i class="fa-solid fa-tag"></i>${esc(p.prodCategory || "Uncategorized")}</span>
              <span class="meta-chip"><i class="fa-solid fa-location-dot"></i>${esc(p.prodPosition || "No position")}</span>
            </div>

            <div class="price-row">
              <div class="price-box">
                <span class="plabel">Buy</span>
                <span class="pvalue">${money(p.prodRate)}</span>
              </div>
              <div class="price-box sell">
                <span class="plabel">Sell</span>
                <span class="pvalue">${money(p.prodCustRate)}</span>
              </div>
            </div>

            <div class="product-footer">
              <div class="qty-control">
                <button type="button" class="dec-btn" data-id="${esc(p.sn)}" aria-label="Decrease quantity"><i class="fa-solid fa-minus"></i></button>
                <span class="qty-value">${qty}</span>
                <button type="button" class="inc-btn" data-id="${esc(p.sn)}" aria-label="Increase quantity"><i class="fa-solid fa-plus"></i></button>
              </div>
              <button type="button" class="edit-btn" data-id="${esc(p.sn)}"><i class="fa-solid fa-pen"></i>Edit</button>
            </div>
          </div>
        </article>
      `
      );
    });

    // Bind buttons
    grid.querySelectorAll(".inc-btn").forEach((btn) =>
      btn.addEventListener("click", (e) => updateQuantity(e, 1))
    );
    grid.querySelectorAll(".dec-btn").forEach((btn) =>
      btn.addEventListener("click", (e) => updateQuantity(e, -1))
    );
    grid.querySelectorAll(".edit-btn").forEach((btn) =>
      btn.addEventListener("click", (e) => editProduct(e))
    );
  }

  // ✏️ Edit Product
  function editProduct(e) {
    const id = e.currentTarget?.dataset.id ?? e.target.closest("[data-id]")?.dataset.id;
    const selected = products.find((p) => p.sn == id);
    if (!selected) return showToast("Product not found!", "error");
    Storage.set("editProduct", selected);
    window.location.hash = "#add-product";
  }

  // ➕➖ Update Quantity
  async function updateQuantity(e, delta) {
    const id = e.currentTarget?.dataset.id ?? e.target.closest("[data-id]")?.dataset.id;
    const p = products.find((p) => p.id == id || p.sn == id);

    if (!p) return showToast("Product not found", "error");

    p.prodQuantity = Math.max(0, (Number(p.prodQuantity) || 0) + delta);
    Storage.set("/", products);

    try {
      const path = `/${p.id || p.sn}`; // ✅ use id or sn as path key
      await FBDB.update(path, { prodQuantity: p.prodQuantity });

      showToast(`${p.prodName} → Qty: ${p.prodQuantity}`, "success");
    } catch (err) {
      console.error(err);
      showToast("Failed to sync with Firebase ⚠️", "warning");
    }

    renderProducts(applyFilters(products));
  }

  // 🗂️ Category dropdown
  function populateCategories(list) {
    const current = categorySelect.value;
    const categories = [...new Set(list.map((p) => p.prodCategory).filter(Boolean))];
    categorySelect.innerHTML = `
      <option value="">All Categories</option>
      ${categories.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("")}
    `;
    if (current && categories.includes(current)) categorySelect.value = current;
  }

  return section;
}
