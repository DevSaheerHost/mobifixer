import { Storage } from "../utils/storage.js";
import { FBDB } from "../utils/fbdb.js";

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

function normalize(raw) {
  let list = raw;
  if (!Array.isArray(list)) {
    list = Object.entries(list || {})
      .filter(([, val]) => val && typeof val === "object")
      .map(([id, val]) => ({ id, ...val }));
  }
  return list.filter((p) => p && typeof p === "object");
}

function money(n) {
  return "₹" + Number(n || 0).toLocaleString("en-IN");
}

function stockStatus(qty) {
  if (qty <= 0) return { cls: "red", label: "Out of stock" };
  if (qty <= LOW_STOCK_THRESHOLD) return { cls: "amber", label: "Low stock" };
  return { cls: "green", label: "In stock" };
}

export default function Home() {
  const page = document.createElement("section");
  page.className = "page home";

  let products = normalize(Storage.get("/", []));

  function render(list) {
    const items = [...list]
      .filter((p) => p && typeof p === "object")
      .sort((a, b) => (Number(b.sn ?? 0) || 0) - (Number(a.sn ?? 0) || 0));

    const totalProducts = items.length;
    const totalUnits = items.reduce((sum, p) => sum + (Number(p.prodQuantity) || 0), 0);
    const categories = new Set(items.map((p) => p.prodCategory).filter(Boolean));
    const stockValue = items.reduce(
      (sum, p) => sum + (Number(p.prodRate) || 0) * (Number(p.prodQuantity) || 0),
      0
    );
    const lowStock = items.filter((p) => (Number(p.prodQuantity) || 0) <= LOW_STOCK_THRESHOLD);

    const recentRows = items.slice(0, 6).map((p) => {
      const qty = Number(p.prodQuantity) || 0;
      const status = stockStatus(qty);
      const thumb = p.imageUrl
        ? `<span class="thumb"><img src="${esc(p.imageUrl)}" alt="${esc(p.prodName)}" loading="lazy" /></span>`
        : `<span class="thumb"><i class="fa-solid fa-box"></i></span>`;
      return `
        <tr>
          <td>
            <div class="cell-product">
              ${thumb}
              <div style="min-width:0">
                <div class="name">${esc(p.prodName || "Unnamed")}</div>
                <div class="sub">${esc(p.prodModel || "No model")}</div>
              </div>
            </div>
          </td>
          <td><span class="pill neutral">${esc(p.prodCategory || "—")}</span></td>
          <td><span class="pill ${status.cls}"><span class="dot"></span>${qty} · ${status.label}</span></td>
          <td class="num cell-strong">${money(p.prodRate)}</td>
          <td class="num cell-strong">${money(p.prodCustRate)}</td>
        </tr>
      `;
    }).join("");

    const lowStockRows = lowStock.slice(0, 4).map((p) => {
      const qty = Number(p.prodQuantity) || 0;
      const status = stockStatus(qty);
      return `
        <a class="stock-row" href="#product">
          <div class="info">
            <div class="name">${esc(p.prodName || "Unnamed")}</div>
            <div class="meta">${esc(p.prodModel || "No model")} · ${esc(p.prodCategory || "Uncategorized")}</div>
          </div>
          <span class="pill ${status.cls}">${qty} left</span>
        </a>
      `;
    }).join("");

    page.innerHTML = `
      <div class="home-hero">
        <div class="hero-copy">
          <span class="hero-badge"><span class="dot"></span>Accessories workspace</span>
          <h2>Your accessory inventory, always in sync.</h2>
          <p>Track stock, prices and product details in one clean workspace. Changes sync to every connected device in real time.</p>
        </div>
        <div class="hero-actions">
          <a class="btn light" href="#add-product"><i class="fa-solid fa-plus"></i>Add Product</a>
          <a class="btn translucent" href="#product"><i class="fa-solid fa-box"></i>Browse Products</a>
        </div>
      </div>

      <div class="stats-grid">
        <div class="stat-card">
          <div class="stat-top">
            <span class="stat-label">Total Products</span>
            <span class="stat-icon blue"><i class="fa-solid fa-boxes-stacked"></i></span>
          </div>
          <div class="stat-value">${totalProducts}</div>
          <div class="stat-foot"><strong>${categories.size}</strong> categories in catalog</div>
        </div>
        <div class="stat-card">
          <div class="stat-top">
            <span class="stat-label">Units in Stock</span>
            <span class="stat-icon sky"><i class="fa-solid fa-layer-group"></i></span>
          </div>
          <div class="stat-value">${totalUnits}</div>
          <div class="stat-foot">Across all accessory items</div>
        </div>
        <div class="stat-card">
          <div class="stat-top">
            <span class="stat-label">Stock Value</span>
            <span class="stat-icon green"><i class="fa-solid fa-indian-rupee-sign"></i></span>
          </div>
          <div class="stat-value">${money(stockValue)}</div>
          <div class="stat-foot">Based on purchase price</div>
        </div>
        <div class="stat-card">
          <div class="stat-top">
            <span class="stat-label">Low Stock Alerts</span>
            <span class="stat-icon ${lowStock.length ? "amber" : "green"}"><i class="fa-solid fa-triangle-exclamation"></i></span>
          </div>
          <div class="stat-value">${lowStock.length}</div>
          <div class="stat-foot">${lowStock.length ? `Items at ${LOW_STOCK_THRESHOLD} units or less` : "All items are well stocked"}</div>
        </div>
      </div>

      <div class="home-columns">
        <section class="panel">
          <div class="panel-head">
            <h3><i class="fa-solid fa-clock-rotate-left"></i>Latest Accessories</h3>
            <a class="panel-link" href="#product">View all <i class="fa-solid fa-arrow-right"></i></a>
          </div>
          ${items.length
            ? `<div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Category</th>
                      <th>Stock</th>
                      <th class="num">Buy</th>
                      <th class="num">Sell</th>
                    </tr>
                  </thead>
                  <tbody>${recentRows}</tbody>
                </table>
              </div>`
            : `<div class="empty-state">
                <span class="empty-icon"><i class="fa-solid fa-box-open"></i></span>
                <h4>No products yet</h4>
                <p>Add your first accessory to start tracking stock and pricing.</p>
                <a class="btn primary" href="#add-product"><i class="fa-solid fa-plus"></i>Add Product</a>
              </div>`}
        </section>

        <div class="stack">
          <section class="panel">
            <div class="panel-head">
              <h3><i class="fa-solid fa-triangle-exclamation"></i>Low Stock</h3>
              <a class="panel-link" href="#product">Inventory <i class="fa-solid fa-arrow-right"></i></a>
            </div>
            <div class="panel-body">
              ${lowStock.length
                ? `<div class="stock-list">${lowStockRows}</div>`
                : `<div class="empty-state" style="padding: 20px 12px;">
                    <span class="empty-icon" style="background: var(--success-soft); color: var(--success);"><i class="fa-solid fa-circle-check"></i></span>
                    <h4>Stock looks healthy</h4>
                    <p>No accessories are running low right now.</p>
                  </div>`}
            </div>
          </section>

          <section class="panel">
            <div class="panel-head">
              <h3><i class="fa-solid fa-bolt"></i>Quick Actions</h3>
            </div>
            <div class="panel-body">
              <div class="quick-actions">
                <a class="quick-action" href="#add-product">
                  <span class="qa-icon"><i class="fa-solid fa-plus"></i></span>
                  <span class="qa-text"><strong>Add new product</strong><span>Create a catalog entry</span></span>
                  <i class="fa-solid fa-chevron-right"></i>
                </a>
                <a class="quick-action" href="#product">
                  <span class="qa-icon"><i class="fa-solid fa-box"></i></span>
                  <span class="qa-text"><strong>Manage products</strong><span>Search, filter & update stock</span></span>
                  <i class="fa-solid fa-chevron-right"></i>
                </a>
                <a class="quick-action" href="#about">
                  <span class="qa-icon"><i class="fa-solid fa-circle-info"></i></span>
                  <span class="qa-text"><strong>About MobiFixer</strong><span>App info & support</span></span>
                  <i class="fa-solid fa-chevron-right"></i>
                </a>
              </div>
            </div>
          </section>
        </div>
      </div>
    `;
  }

  render(products);

  // Background sync so dashboard stats reflect the latest cloud data.
  FBDB.fetch("/")
    .then((fbData) => {
      if (!fbData) return;
      const cleaned = normalize(fbData);
      if (!cleaned.length) return;
      Storage.set("/", cleaned);
      products = cleaned;
      render(products);
    })
    .catch(() => {});

  return page;
}
