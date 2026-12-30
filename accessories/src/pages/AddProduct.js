import uploadImage from "../utils/cloudinaryUpload.js";
import showToast from "../ui/toast.js";
import { FBDB } from "../utils/fbdb.js";
import { Storage } from "../utils/storage.js";

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[ch]));
}

function getProducts() {
  let products = Storage.get("/", []);
  if (!Array.isArray(products)) {
    products = Object.entries(products || {})
      .filter(([, val]) => val && typeof val === "object")
      .map(([id, val]) => ({ id, ...val }));
  } else {
    products = products.filter((p) => p && typeof p === "object");
  }
  return products;
}

function buildOptions(products, valueKey, metaFn) {
  const map = new Map();
  products.forEach((p) => {
    const raw = p?.[valueKey];
    const value = String(raw ?? "").trim();
    if (!value) return;
    const key = value.toLowerCase();
    if (!map.has(key)) map.set(key, { value, meta: metaFn(p, products) || "", product: p });
  });
  return [...map.values()];
}

function highlight(text, query) {
  const value = String(text ?? "");
  if (!query) return esc(value);
  const idx = value.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) return esc(value);
  return `${esc(value.slice(0, idx))}<mark>${esc(value.slice(idx, idx + query.length))}</mark>${esc(value.slice(idx + query.length))}`;
}

function setupSuggestions(input, getOptions, iconClass, onSelect) {
  const wrap = input.closest(".suggest-wrap");
  const menu = wrap.querySelector(".suggest-menu");
  let items = [];
  let activeIndex = -1;

  function close() {
    menu.classList.remove("open");
    menu.innerHTML = "";
    items = [];
    activeIndex = -1;
    input.setAttribute("aria-expanded", "false");
  }

  function render(query) {
    menu.innerHTML = items
      .map((item, i) => `
        <button type="button" class="suggest-item${i === activeIndex ? " active" : ""}" data-index="${i}" role="option" aria-selected="${i === activeIndex}">
          <span class="suggest-icon"><i class="fa-solid ${iconClass}"></i></span>
          <span class="suggest-text">
            <span class="suggest-value">${highlight(item.value, query)}</span>
            ${item.meta ? `<span class="suggest-meta">${esc(item.meta)}</span>` : ""}
          </span>
        </button>
      `)
      .join("");

    menu.querySelectorAll(".suggest-item").forEach((el) => {
      el.addEventListener("mousedown", (e) => {
        e.preventDefault();
        select(items[Number(el.dataset.index)]);
      });
    });

    menu.classList.add("open");
    input.setAttribute("aria-expanded", "true");
    const activeEl = menu.querySelector(".suggest-item.active");
    activeEl?.scrollIntoView({ block: "nearest" });
  }

  function select(item) {
    if (!item) return;
    input.value = item.value;
    if (onSelect) onSelect(item);
    input.focus();
    close();
  }

  function open() {
    const query = input.value.trim();
    const q = query.toLowerCase();
    const options = getOptions();

    items = options.filter((o) => !q || o.value.toLowerCase().includes(q));
    items.sort((a, b) => {
      const aStarts = q && a.value.toLowerCase().startsWith(q);
      const bStarts = q && b.value.toLowerCase().startsWith(q);
      if (aStarts !== bStarts) return aStarts ? -1 : 1;
      return a.value.localeCompare(b.value);
    });
    items = items.slice(0, 8);
    activeIndex = -1;

    if (!items.length) {
      close();
      return;
    }

    // Ensure only one suggestion menu is open at a time
    document.querySelectorAll(".suggest-menu.open").forEach((m) => {
      if (m !== menu) {
        m.classList.remove("open");
        m.innerHTML = "";
      }
    });

    render(query);
  }

  input.setAttribute("autocomplete", "off");
  input.setAttribute("aria-expanded", "false");
  input.setAttribute("role", "combobox");

  input.addEventListener("input", open);
  input.addEventListener("focus", () => {
    if (input.value.trim()) open();
  });
  input.addEventListener("blur", close);

  input.addEventListener("keydown", (e) => {
    const isOpen = menu.classList.contains("open");

    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!isOpen) {
        open();
        if (items.length) {
          activeIndex = 0;
          render(input.value.trim());
        }
        return;
      }
      if (!items.length) return;
      activeIndex = (activeIndex + 1) % items.length;
      render(input.value.trim());
    } else if (e.key === "ArrowUp") {
      if (!isOpen || !items.length) return;
      e.preventDefault();
      activeIndex = (activeIndex - 1 + items.length) % items.length;
      render(input.value.trim());
    } else if (e.key === "Enter") {
      if (isOpen && activeIndex >= 0) {
        e.preventDefault();
        select(items[activeIndex]);
      }
    } else if (e.key === "Escape") {
      close();
    } else if (e.key === "Tab") {
      close();
    }
  });
}

export default function AddProduct() {
  const container = document.createElement("div");
  container.className = "page form-page add-product-page";

  const editData = Storage.get("editProduct", null);
  const isEditMode = !!editData;

  container.innerHTML = `
    <a class="back-link" href="#product"><i class="fa-solid fa-arrow-left"></i>Back to products</a>

    <div class="page-head">
      <div>
        <span class="eyebrow"><i class="fa-solid fa-${isEditMode ? "pen" : "plus"}"></i>${isEditMode ? "Update item" : "New item"}</span>
        <h2 class="page-title">${isEditMode ? "Edit Product" : "Add New Product"}</h2>
        <p class="page-subtitle">${isEditMode ? "Update product details, pricing and stock quantity." : "Fill in the details below to add an accessory to your inventory."}</p>
      </div>
    </div>

    <form id="addProductForm" class="product-form form-card">
      <div class="form-section">
        <div class="section-title">
          <i class="fa-solid fa-box"></i>
          Product details
        </div>
        <div class="form-grid">
          <div class="field">
            <label for="prodName">Product Name <span class="req">*</span></label>
            <div class="suggest-wrap">
              <input type="text" id="prodName" name="prodName" value="${esc(editData?.prodName || "")}" placeholder="e.g. USB-C Fast Charging Cable" required>
              <div class="suggest-menu" role="listbox"></div>
            </div>
          </div>
          <div class="field">
            <label for="prodModel">Model Name <span class="req">*</span></label>
            <div class="suggest-wrap">
              <input type="text" id="prodModel" name="prodModel" value="${esc(editData?.prodModel || "")}" placeholder="e.g. 65W PD" required>
              <div class="suggest-menu" role="listbox"></div>
            </div>
          </div>
          <div class="field">
            <label for="prodCategory">Category <span class="req">*</span></label>
            <div class="suggest-wrap">
              <input type="text" id="prodCategory" name="prodCategory" value="${esc(editData?.prodCategory || "")}" placeholder="e.g. Cable, Charger, Cover" required>
              <div class="suggest-menu" role="listbox"></div>
            </div>
          </div>
          <div class="field">
            <label for="prodPosition">Position</label>
            <div class="suggest-wrap">
              <input type="text" id="prodPosition" name="prodPosition" value="${esc(editData?.prodPosition || "")}" placeholder="Shelf / Box number">
              <div class="suggest-menu" role="listbox"></div>
            </div>
          </div>
        </div>
      </div>

      <div class="form-section">
        <div class="section-title">
          <i class="fa-solid fa-indian-rupee-sign"></i>
          Pricing
        </div>
        <div class="form-grid">
          <div class="field">
            <label for="prodRate">Purchase Price (₹) <span class="req">*</span></label>
            <div class="input-prefix">
              <span>₹</span>
              <input type="text" id="prodRate" name="prodRate" inputmode="decimal" value="${esc(editData?.prodRate || "")}" placeholder="0.00" required>
            </div>
          </div>
          <div class="field">
            <label for="prodCustRate">Selling Price (₹) <span class="req">*</span></label>
            <div class="input-prefix">
              <span>₹</span>
              <input type="number" id="prodCustRate" name="prodCustRate" min="0" step="0.01" value="${esc(editData?.prodCustRate || "")}" placeholder="0.00" required>
            </div>
          </div>
        </div>
      </div>

      <div class="form-section">
        <div class="section-title">
          <i class="fa-solid fa-layer-group"></i>
          Stock &amp; image
        </div>
        <div class="form-grid">
          <div class="field">
            <label for="prodQuantity">Quantity <span class="req">*</span></label>
            <input type="number" id="prodQuantity" name="prodQuantity" min="1" value="${esc(editData?.prodQuantity || 1)}" required>
          </div>
          <div class="field full">
            <label for="productImage">Product Image <small style="font-weight:500;color:var(--muted-2);">(optional)</small></label>
            <div class="upload-field">
              <input type="file" id="productImage" name="image" accept="image/*">
              <div class="upload-icon"><i class="fa-solid fa-cloud-arrow-up"></i></div>
              <div class="upload-text">Click to upload or drag an image here <span>Browse</span></div>
              <div class="upload-hint">PNG, JPG or WEBP</div>
            </div>
            <div class="image-preview${editData?.imageUrl ? " show" : ""}" id="imagePreview">
              <img id="previewImg" src="${esc(editData?.imageUrl || "")}" alt="Product preview" ${editData?.imageUrl ? "" : 'style="display:none"'}>
              <div class="preview-info">
                <strong id="previewName">${editData?.imageUrl ? "Current product image" : "Selected image"}</strong>
                <span id="previewHint">${editData?.imageUrl ? "Choose a new file to replace it" : "Preview will appear here"}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="form-actions">
        <button type="button" class="cancel-btn">${isEditMode ? "Cancel Update" : "Cancel"}</button>
        <button type="submit" class="submit-btn">
          <i class="fa-solid fa-${isEditMode ? "check" : "plus"}"></i>
          ${isEditMode ? "Update Product" : "Save Product"}
        </button>
      </div>
    </form>
  `;

  const form = container.querySelector("#addProductForm");
  const cancelBtn = container.querySelector(".cancel-btn");
  const imageInput = container.querySelector("#productImage");
  const previewBox = container.querySelector("#imagePreview");
  const previewImg = container.querySelector("#previewImg");
  const previewName = container.querySelector("#previewName");
  const previewHint = container.querySelector("#previewHint");

  cancelBtn.addEventListener("click", () => {
    Storage.remove("editProduct");
    window.location.hash = "#/products";
  });

  // 💡 Live suggestions from existing products for each product field
  const optionConfigs = {
    prodName: {
      key: "prodName",
      icon: "fa-box",
      meta: (p) => [p.prodModel, p.prodCategory].filter(Boolean).join(" · "),
    },
    prodModel: {
      key: "prodModel",
      icon: "fa-cube",
      meta: (p) => p.prodName || "",
    },
    prodCategory: {
      key: "prodCategory",
      icon: "fa-tag",
      meta: (p, all) => `${all.filter((x) => x.prodCategory === p.prodCategory).length} product(s) in this category`,
    },
    prodPosition: {
      key: "prodPosition",
      icon: "fa-location-dot",
      meta: (p, all) => `${all.filter((x) => x.prodPosition === p.prodPosition).length} product(s) here`,
    },
  };

  Object.entries(optionConfigs).forEach(([inputId, cfg]) => {
    const input = container.querySelector(`#${inputId}`);
    if (!input) return;
    setupSuggestions(
      input,
      () => buildOptions(getProducts(), cfg.key, cfg.meta),
      cfg.icon,
      inputId === "prodName"
        ? (item) => {
            // Selecting an existing product name fills all its related fields
            const p = item.product || {};
            const related = {
              prodModel: p.prodModel,
              prodCategory: p.prodCategory,
              prodPosition: p.prodPosition,
              prodRate: p.prodRate,
              prodCustRate: p.prodCustRate,
            };
            Object.entries(related).forEach(([fieldId, value]) => {
              const field = container.querySelector(`#${fieldId}`);
              if (field) field.value = value ?? "";
            });
            container.querySelectorAll(".suggest-menu.open").forEach((m) => {
              m.classList.remove("open");
              m.innerHTML = "";
            });
          }
        : undefined
    );
  });

  imageInput.addEventListener("change", () => {
    const file = imageInput.files?.[0];
    if (!file) return;
    previewImg.src = URL.createObjectURL(file);
    previewImg.style.display = "block";
    previewBox.classList.add("show");
    previewName.textContent = file.name;
    previewHint.textContent = `${(file.size / 1024).toFixed(0)} KB · Ready to upload`;
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const formData = new FormData(form);
    const product = Object.fromEntries(formData.entries());

    try {
      if (formData.get("image") && formData.get("image").size > 0) {
        showToast("Uploading image...", "info");
        const imgUrl = await uploadImage(formData.get("image"));
        product.imageUrl = imgUrl;
      } else if (editData?.imageUrl) {
        product.imageUrl = editData.imageUrl;
      }

      // 🧮 Convert numeric values
      product.prodCustRate = Number(product.prodCustRate);
      product.prodQuantity = Number(product.prodQuantity);
      product.createdAt = editData?.createdAt || new Date().toISOString();

      // 🔢 Load existing products
      let products = Storage.get("/", []);

      if (!Array.isArray(products)) products = Object.values(products || {});

      if (isEditMode) {
        // Edit mode: retain same id
        const index = products.findIndex((p) => p.sn === editData.sn);
        if (index >= 0) {
          product.sn = editData.sn;
          products[index] = product;
        }
        showToast("Product updated successfully", "success");
      } else {
        // Add mode: generate unique incremental ID
        const maxId = products.length
          ? Math.max(...products.map((p) => Number(p.sn) || 0))
          : 0;
        const newId = maxId + 1;
        product.sn = newId;
        products.push(product);
        showToast("Product added successfully", "success");
      }

      // 💾 Save locally
      Storage.set("/", products);

      // ☁️ Save to Firebase (structured by id)
      const fbData = {};
      products.forEach((p, i) => {
        if (!p || typeof p !== "object") return; // 🧩 skip invalid/null
        fbData[String(p?.sn ?? i)] = p;
      });

      // 🧩 Clean invalid/null entries before push
      Object.keys(fbData).forEach((k) => {
        if (!fbData[k] || typeof fbData[k] !== "object") delete fbData[k];
      });

      // 🌐 Save to Firebase safely
      try {
        const cleanData = JSON.parse(JSON.stringify(fbData));
        await FBDB.save("/", cleanData);
        console.log("✅ Firebase sync successful:", cleanData);
      } catch (e) {
        console.error("❌ Firebase save failed:", e);
        showToast("❌ Firebase save failed!", "error");
      }

      Storage.remove("editProduct");
      form.reset();

      setTimeout(() => (window.location.hash = "#/products"), 800);
    } catch (err) {
      console.error(err);
      showToast("❌ Error saving product!", "error");
    }
  });

  return container;
}
