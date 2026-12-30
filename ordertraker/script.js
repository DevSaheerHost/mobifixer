// =========================================================
// Order Tracker — MobiFixer
// =========================================================

const firebaseConfig = {
    apiKey: "AIzaSyA1-TlKQKX1PeCC2vxYiz8o-KWWKMpyRCs",
    authDomain: "yout-54ac2.firebaseapp.com",
    databaseURL: "https://yout-54ac2-default-rtdb.firebaseio.com",
    projectId: "yout-54ac2",
    storageBucket: "yout-54ac2.firebasestorage.app",
    messagingSenderId: "343599912670",
    appId: "1:343599912670:web:0d51ba858c185447e8144f"
};

// ---------- Small helpers ----------

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
    }[ch]));
}

function getTodayDate() {
    const today = new Date();
    const day = String(today.getDate()).padStart(2, "0");
    const month = String(today.getMonth() + 1).padStart(2, "0");
    return `${day}-${month}-${today.getFullYear()}`;
}

function toDate(value) {
    if (!value) return null;
    if (typeof value.toDate === "function") return value.toDate();
    if (typeof value.seconds === "number") return new Date(value.seconds * 1000);
    if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
    const d = new Date(value);
    return isNaN(d.getTime()) ? null : d;
}

function parseOrderDate(str) {
    const m = String(str || "").match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
    if (!m) return null;
    const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
    return isNaN(d.getTime()) ? null : d;
}

function formatOrderDate(str) {
    const d = parseOrderDate(str);
    if (!d) return str || "—";
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function formatDateTime(value) {
    const d = toDate(value);
    if (!d) return "";
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) +
        ", " + d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

function orderMillis(order) {
    const d = toDate(order.created) || parseOrderDate(order.orderDate);
    return d ? d.getTime() : 0;
}

function sortOrders(list) {
    return [...list].sort((a, b) => orderMillis(b) - orderMillis(a));
}

function ageLabel(order) {
    const d = toDate(order.created) || parseOrderDate(order.orderDate);
    if (!d) return "";
    const today = new Date();
    const startToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    const startOrder = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const days = Math.round((startToday - startOrder) / 86400000);
    if (days <= 0) return "Today";
    if (days === 1) return "1 day ago";
    return `${days} days ago`;
}

function initials(name) {
    const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "?";
    return parts.slice(0, 2).map((w) => w[0]).join("").toUpperCase();
}

function phoneDigits(phone) {
    return String(phone || "").replace(/\D/g, "").slice(-10);
}

function telHref(phone) {
    const d = phoneDigits(phone);
    return d ? `tel:+91${d}` : "tel:";
}

function waHref(phone) {
    const d = phoneDigits(phone);
    return d.length === 10 ? `https://wa.me/91${d}` : "";
}

// ---------- App state ----------

const routes = ["home", "add", "history", "details"];

const state = {
    orders: [],
    loading: true,
    error: null,
    selectedId: sessionStorage.getItem("selectedOrderId") || null,
    editingId: null,
    searchPending: "",
    searchHistory: "",
};

let db = null;
let firebaseReady = false;
let pendingEditId = null;
let lastListRoute = "#home";

// ---------- DOM references ----------

const pendingCount = $("#pendingCount");
const deliveredCount = $("#deliveredCount");
const pendingBadge = $("#pendingBadge");
const historyBadge = $("#historyBadge");
const ordersList = $("#ordersList");
const historyList = $("#historyList");
const detailsContent = $("#detailsContent");
const pendingSearch = $("#pendingSearch");
const historySearch = $("#historySearch");
const pendingSearchBox = $("#pendingSearchBox");
const historySearchBox = $("#historySearchBox");
const orderForm = $("#orderForm");
const customerName = $("#customerName");
const phoneNumber = $("#phoneNumber");
const productModel = $("#productModel");
const productName = $("#productName");
const notes = $("#notes");
const submitBtn = $("#submitBtn");
const secondaryBtn = $("#secondaryBtn");
const addPageTitle = $("#addPageTitle");
const addPageSub = $("#addPageSub");
const todayLabel = $("#todayLabel");
const toastContainer = $("#toastContainer");
const confirmModal = $("#confirmModal");
const confirmTitle = $("#confirmTitle");
const confirmMessage = $("#confirmMessage");
const confirmIcon = $("#confirmIcon");
const confirmIconGlyph = $("#confirmIconGlyph");
const confirmOk = $("#confirmOk");
const confirmCancel = $("#confirmCancel");
const navBtns = $$(".nav-btn");

let currentPage = document.querySelector(".page.active");

// ---------- UI helpers ----------

function showToast(message, type = "success") {
    const icons = {
        success: "check_circle",
        error: "error",
        info: "info",
        warning: "warning",
    };
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.innerHTML = `
        <span class="material-icons">${icons[type] || icons.info}</span>
        <span class="toast-msg">${esc(message)}</span>
    `;
    toastContainer.appendChild(el);
    setTimeout(() => {
        el.classList.add("hide");
        el.addEventListener("animationend", () => el.remove(), { once: true });
        setTimeout(() => el.remove(), 600);
    }, 2800);
}

function stateBox({ icon = "inbox", title, text, tone = "", action = "" }) {
    return `
        <div class="state-box ${tone}">
            <span class="state-icon"><span class="material-icons">${icon}</span></span>
            <h4>${esc(title)}</h4>
            <p>${esc(text)}</p>
            ${action}
        </div>
    `;
}

function confirmDialog({ title, message, okLabel = "Confirm", icon = "done_all", tone = "ok" }) {
    return new Promise((resolve) => {
        confirmTitle.textContent = title;
        confirmMessage.textContent = message;
        confirmIconGlyph.textContent = icon;
        confirmIcon.classList.toggle("warn", tone === "warn");
        confirmOk.textContent = okLabel;
        confirmOk.classList.toggle("warn", tone === "warn");
        confirmModal.hidden = false;

        const cleanup = (result) => {
            confirmModal.hidden = true;
            confirmOk.removeEventListener("click", onOk);
            confirmCancel.removeEventListener("click", onCancel);
            confirmModal.removeEventListener("click", onBackdrop);
            document.removeEventListener("keydown", onKey);
            resolve(result);
        };
        const onOk = () => cleanup(true);
        const onCancel = () => cleanup(false);
        const onBackdrop = (e) => { if (e.target === confirmModal) cleanup(false); };
        const onKey = (e) => { if (e.key === "Escape") cleanup(false); };

        confirmOk.addEventListener("click", onOk);
        confirmCancel.addEventListener("click", onCancel);
        confirmModal.addEventListener("click", onBackdrop);
        document.addEventListener("keydown", onKey);
        confirmCancel.focus();
    });
}

// ---------- Data / rendering ----------

function getOrder(id) {
    return state.orders.find((o) => o.id === id);
}

function getLists() {
    const pending = sortOrders(state.orders.filter((o) => !o.isCompleted));
    const history = sortOrders(state.orders.filter((o) => !!o.isCompleted));
    return { pending, history };
}

function matchesQuery(order, query) {
    if (!query) return true;
    const haystack = [
        order.customerName,
        order.phoneNumber,
        order.productModel,
        order.productName,
        order.notes,
    ].join(" ").toLowerCase();
    return haystack.includes(query);
}

function orderCardHtml(order, kind) {
    const completed = kind === "history" || !!order.isCompleted;
    const id = esc(order.id);
    const name = esc(order.customerName || "Unnamed customer");
    const phone = esc(order.phoneNumber || "—");
    const model = esc(order.productModel || "—");
    const product = esc(order.productName || "—");
    const notesText = String(order.notes || "").trim();
    const dateLabel = esc(formatOrderDate(order.orderDate));
    const metaLabel = completed
        ? (order.completedAt ? `Delivered ${esc(formatDateTime(order.completedAt))}` : "Delivered")
        : esc(ageLabel(order));
    const wa = waHref(order.phoneNumber);

    return `
        <article class="order-card${completed ? " delivered" : ""}" data-open="${id}" tabindex="0" role="button" aria-label="View order for ${name}">
            <div class="order-main">
                <div class="avatar">${esc(initials(order.customerName))}</div>
                <div class="order-info">
                    <div class="order-top">
                        <h3>${name}</h3>
                        <span class="status-pill ${completed ? "delivered" : "pending"}">
                            <span class="dot"></span>${completed ? "Delivered" : "Pending"}
                        </span>
                    </div>
                    <p class="order-phone">
                        <span class="material-icons">call</span>${phone}
                    </p>
                    <div class="order-tags">
                        <span class="tag"><span class="material-icons">smartphone</span>${model}</span>
                        <span class="tag item"><span class="material-icons">shopping_bag</span>${product}</span>
                    </div>
                    <div class="order-meta">
                        <span class="meta-item"><span class="material-icons">event</span>${dateLabel}</span>
                        ${metaLabel ? `<span class="meta-item ${completed ? "" : "age"}">${metaLabel}</span>` : ""}
                    </div>
                    ${notesText ? `
                        <div class="notes-preview">
                            <span class="material-icons">sticky_note_2</span>
                            <span>${esc(notesText)}</span>
                        </div>
                    ` : ""}
                </div>
            </div>
            <div class="order-actions">
                <a href="${esc(telHref(order.phoneNumber))}" class="icon-btn call" data-stop aria-label="Call ${name}">
                    <span class="material-icons">call</span>
                </a>
                ${wa ? `
                    <a href="${esc(wa)}" target="_blank" rel="noopener" class="icon-btn whatsapp" data-stop aria-label="WhatsApp ${name}">
                        <span class="material-icons">chat</span>
                    </a>
                ` : ""}
                <span class="spacer"></span>
                ${completed ? `
                    <button type="button" class="btn-undo" data-undo="${id}">
                        <span class="material-icons">undo</span>Undo
                    </button>
                ` : `
                    <button type="button" class="btn-deliver" data-complete="${id}">
                        <span class="material-icons">check</span>Delivered
                    </button>
                `}
            </div>
        </article>
    `;
}

function loadingBox(text) {
    return `
        <div class="state-box">
            <span class="spinner"></span>
            <p>${esc(text)}</p>
        </div>
    `;
}

function errorBox() {
    return stateBox({
        icon: "cloud_off",
        title: "Couldn't load orders",
        text: state.error || "Please check your connection and try again.",
        tone: "error",
        action: `<button type="button" class="btn-secondary" data-reload><span class="material-icons">refresh</span>Try again</button>`,
    });
}

function renderPending() {
    pendingBadge.textContent = String(getLists().pending.length);
    if (state.loading) {
        ordersList.innerHTML = loadingBox("Loading orders…");
        return;
    }
    if (state.error) {
        ordersList.innerHTML = errorBox();
        return;
    }

    const all = getLists().pending;
    const list = all.filter((o) => matchesQuery(o, state.searchPending));

    if (!list.length) {
        if (all.length === 0) {
            ordersList.innerHTML = stateBox({
                icon: "task_alt",
                title: "All caught up",
                text: "No pending orders right now. New back orders will appear here.",
                tone: "success",
            });
        } else {
            ordersList.innerHTML = stateBox({
                icon: "search_off",
                title: "No matching orders",
                text: "Try a different name, phone number or item.",
                action: `<button type="button" class="btn-secondary" data-clear="pending"><span class="material-icons">close</span>Clear search</button>`,
            });
        }
        return;
    }

    ordersList.innerHTML = list.map((o) => orderCardHtml(o, "pending")).join("");
}

function renderHistory() {
    historyBadge.textContent = String(getLists().history.length);
    if (state.loading) {
        historyList.innerHTML = loadingBox("Loading history…");
        return;
    }
    if (state.error) {
        historyList.innerHTML = errorBox();
        return;
    }

    const all = getLists().history;
    const list = all.filter((o) => matchesQuery(o, state.searchHistory));

    if (!list.length) {
        if (all.length === 0) {
            historyList.innerHTML = stateBox({
                icon: "inventory_2",
                title: "No delivered orders yet",
                text: "Completed orders will be saved here for future reference.",
            });
        } else {
            historyList.innerHTML = stateBox({
                icon: "search_off",
                title: "No matching orders",
                text: "Try a different name, phone number or item.",
                action: `<button type="button" class="btn-secondary" data-clear="history"><span class="material-icons">close</span>Clear search</button>`,
            });
        }
        return;
    }

    historyList.innerHTML = list.map((o) => orderCardHtml(o, "history")).join("");
}

function renderDetails() {
    if (!detailsContent) return;

    if (state.loading) {
        detailsContent.innerHTML = loadingBox("Loading order…");
        return;
    }

    if (state.error && !getOrder(state.selectedId)) {
        detailsContent.innerHTML = errorBox();
        return;
    }

    const order = getOrder(state.selectedId);
    if (!order) {
        detailsContent.innerHTML = stateBox({
            icon: "receipt_long",
            title: "Order not found",
            text: "This order may have been removed or the link is invalid.",
            action: `<button type="button" class="btn-secondary" data-link="#home"><span class="material-icons">home</span>Go to Home</button>`,
        });
        return;
    }

    const completed = !!order.isCompleted;
    const name = esc(order.customerName || "Unnamed customer");
    const phone = esc(order.phoneNumber || "—");
    const model = esc(order.productModel || "—");
    const product = esc(order.productName || "—");
    const notesText = String(order.notes || "").trim();
    const wa = waHref(order.phoneNumber);
    const orderDate = esc(formatOrderDate(order.orderDate));
    const createdDate = toDate(order.created);
    const placedDetail = createdDate ? esc(formatDateTime(createdDate)) : orderDate;
    const deliveredDetail = completed
        ? (order.completedAt ? esc(formatDateTime(order.completedAt)) : "Completed")
        : "Mark as delivered once the customer collects the order.";

    detailsContent.innerHTML = `
        <div class="details-stack">
            <section class="detail-card customer-card">
                <div class="customer-head">
                    <div class="avatar">${esc(initials(order.customerName))}</div>
                    <div class="customer-info">
                        <h2>${name}</h2>
                        <p><span class="material-icons">call</span>${phone}</p>
                    </div>
                </div>
                <div class="contact-actions">
                    <a href="${esc(telHref(order.phoneNumber))}" class="contact-btn call">
                        <span class="material-icons">call</span>Call customer
                    </a>
                    ${wa ? `
                        <a href="${esc(wa)}" target="_blank" rel="noopener" class="contact-btn whatsapp">
                            <span class="material-icons">chat</span>WhatsApp
                        </a>
                    ` : ""}
                </div>
            </section>

            <section class="detail-card">
                <div class="detail-card-head">
                    <span class="detail-card-title"><span class="material-icons">receipt_long</span>Order Information</span>
                    <span class="status-pill ${completed ? "delivered" : "pending"}">
                        <span class="dot"></span>${completed ? "Delivered" : "Pending"}
                    </span>
                </div>
                <div class="detail-grid">
                    <div class="detail-row">
                        <span class="detail-label"><span class="material-icons">smartphone</span>Phone Model</span>
                        <span class="detail-value">${model}</span>
                    </div>
                    <div class="detail-row">
                        <span class="detail-label"><span class="material-icons">shopping_bag</span>Item Required</span>
                        <span class="detail-value">${product}</span>
                    </div>
                    <div class="detail-row">
                        <span class="detail-label"><span class="material-icons">event</span>Order Date</span>
                        <span class="detail-value">${orderDate}</span>
                    </div>
                    <div class="detail-row">
                        <span class="detail-label"><span class="material-icons">tag</span>Order ID</span>
                        <span class="detail-value mono">${esc(order.id)}</span>
                    </div>
                </div>
                ${notesText ? `
                    <div class="notes-block">
                        <div class="notes-title"><span class="material-icons">sticky_note_2</span>Notes</div>
                        <p>${esc(notesText)}</p>
                    </div>
                ` : ""}
            </section>

            <div class="details-actions">
                ${completed ? `
                    <button type="button" class="btn-soft" data-undo="${esc(order.id)}">
                        <span class="material-icons">undo</span>Move to Pending
                    </button>
                ` : `
                    <button type="button" class="btn-primary" data-complete="${esc(order.id)}">
                        <span class="material-icons">done_all</span>Mark as Delivered
                    </button>
                `}
                <button type="button" class="btn-outline" data-edit="${esc(order.id)}">
                    <span class="material-icons">edit</span>Edit Order
                </button>
            </div>

            <section class="detail-card">
                <div class="detail-card-head">
                    <span class="detail-card-title"><span class="material-icons">timeline</span>Timeline</span>
                </div>
                <div class="timeline">
                    <div class="timeline-step done">
                        <span class="timeline-dot"><span class="material-icons">shopping_bag</span></span>
                        <div class="timeline-text">
                            <strong>Order placed</strong>
                            <span>${placedDetail}</span>
                        </div>
                    </div>
                    <div class="timeline-step ${completed ? "done" : "current"}">
                        <span class="timeline-dot"><span class="material-icons">${completed ? "check" : "local_shipping"}</span></span>
                        <div class="timeline-text">
                            <strong>${completed ? "Delivered to customer" : "Waiting for delivery"}</strong>
                            <span>${deliveredDetail}</span>
                        </div>
                    </div>
                </div>
            </section>
        </div>
    `;
}

function updateCounts() {
    const { pending, history } = getLists();
    pendingCount.textContent = String(pending.length);
    deliveredCount.textContent = String(history.length);
    pendingBadge.textContent = String(pending.length);
    historyBadge.textContent = String(history.length);
}

function updateSearchUI() {
    pendingSearchBox.classList.toggle("has-value", !!pendingSearch.value);
    historySearchBox.classList.toggle("has-value", !!historySearch.value);
}

function renderAll() {
    updateCounts();
    updateSearchUI();
    renderPending();
    renderHistory();
    if (getRoute() === "details") renderDetails();
    updateNav(getRoute());
}

// ---------- Actions ----------

async function markDelivered(id) {
    const order = getOrder(id);
    if (!order) return;

    const ok = await confirmDialog({
        title: "Mark as delivered?",
        message: `Confirm that ${order.customerName || "the customer"} received ${order.productModel || "the phone"} — ${order.productName || "the item"}.`,
        okLabel: "Mark Delivered",
        icon: "done_all",
    });
    if (!ok) return;

    if (!firebaseReady || !db) {
        showToast("Firebase is not ready. Please refresh the app.", "error");
        return;
    }

    try {
        await db.collection("orders").doc(id).update({
            isCompleted: true,
            completedAt: firebase.firestore.FieldValue.serverTimestamp(),
        });
        showToast(`Order for ${order.customerName || "customer"} marked as delivered`, "success");
    } catch (error) {
        console.error("Error completing order:", error);
        showToast("Could not update the order. Please try again.", "error");
    }
}

async function markPending(id) {
    const order = getOrder(id);
    if (!order) return;

    const ok = await confirmDialog({
        title: "Move back to pending?",
        message: `${order.customerName || "This customer"}'s order will be moved back to Pending Orders.`,
        okLabel: "Move to Pending",
        icon: "undo",
        tone: "warn",
    });
    if (!ok) return;

    if (!firebaseReady || !db) {
        showToast("Firebase is not ready. Please refresh the app.", "error");
        return;
    }

    try {
        await db.collection("orders").doc(id).update({
            isCompleted: false,
            completedAt: null,
        });
        showToast("Order moved back to pending", "info");
    } catch (error) {
        console.error("Error restoring order:", error);
        showToast("Could not update the order. Please try again.", "error");
    }
}

function openDetails(id) {
    if (!getOrder(id)) return;
    state.selectedId = id;
    sessionStorage.setItem("selectedOrderId", id);
    if (getRoute() === "details") {
        renderDetails();
    } else {
        location.hash = "#details";
    }
}

function openEdit(id) {
    const order = getOrder(id);
    if (!order) return;
    pendingEditId = id;
    state.selectedId = id;
    sessionStorage.setItem("selectedOrderId", id);
    if (getRoute() === "add") {
        setupAddPage();
    } else {
        location.hash = "#add";
    }
}

// ---------- Add / Edit form ----------

function setFieldError(fieldId, message) {
    const input = document.getElementById(fieldId);
    if (!input) return;
    const group = input.closest(".form-group");
    const errorEl = $(`[data-error-for="${fieldId}"]`);
    if (group) group.classList.toggle("has-error", !!message);
    if (errorEl) errorEl.textContent = message || "";
}

function clearErrors() {
    ["customerName", "phoneNumber", "productModel", "productName"].forEach((id) => setFieldError(id, ""));
}

function applyFormMode() {
    const editing = !!state.editingId;
    const order = editing ? getOrder(state.editingId) : null;

    addPageTitle.textContent = editing ? "Edit Order" : "New Order";
    addPageSub.textContent = editing
        ? `Update order for ${order?.customerName || "customer"}`
        : "Add a customer back order";

    submitBtn.innerHTML = `
        <span class="material-icons">${editing ? "check" : "save"}</span>
        <span class="btn-label">${editing ? "Update Order" : "Save Order"}</span>
    `;
    secondaryBtn.textContent = editing ? "Cancel" : "Reset";
}

function setupAddPage() {
    clearErrors();
    let editOrder = null;

    if (pendingEditId) {
        editOrder = getOrder(pendingEditId);
        pendingEditId = null;
    }

    state.editingId = editOrder ? editOrder.id : null;

    if (editOrder) {
        customerName.value = editOrder.customerName || "";
        phoneNumber.value = phoneDigits(editOrder.phoneNumber);
        productModel.value = editOrder.productModel || "";
        productName.value = editOrder.productName || "";
        notes.value = editOrder.notes || "";
    } else {
        orderForm.reset();
    }
    applyFormMode();
}

function setSubmitting(loading) {
    submitBtn.disabled = loading;
    secondaryBtn.disabled = loading;
    if (loading) {
        submitBtn.innerHTML = `<span class="btn-spinner"></span><span class="btn-label">Saving…</span>`;
    } else {
        applyFormMode();
    }
}

orderForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearErrors();

    const values = {
        customerName: customerName.value.trim(),
        phoneNumber: phoneDigits(phoneNumber.value),
        productModel: productModel.value.trim(),
        productName: productName.value.trim(),
        notes: notes.value.trim(),
    };

    let valid = true;
    if (!values.customerName) {
        setFieldError("customerName", "Please enter the customer name");
        valid = false;
    }
    if (values.phoneNumber.length !== 10) {
        setFieldError("phoneNumber", "Enter a valid 10 digit phone number");
        valid = false;
    }
    if (!values.productModel) {
        setFieldError("productModel", "Please enter the phone model");
        valid = false;
    }
    if (!values.productName) {
        setFieldError("productName", "Please enter the item required");
        valid = false;
    }

    if (!valid) {
        const firstInvalid = $(".form-group.has-error input");
        firstInvalid?.focus();
        return;
    }

    if (!firebaseReady || !db) {
        showToast("Firebase is not ready. Please refresh the app.", "error");
        return;
    }

    setSubmitting(true);
    try {
        if (state.editingId) {
            const editId = state.editingId;
            await db.collection("orders").doc(editId).update(values);
            showToast("Order updated successfully", "success");
            state.editingId = null;
            state.selectedId = editId;
            sessionStorage.setItem("selectedOrderId", editId);
            location.hash = "#details";
        } else {
            await db.collection("orders").add({
                ...values,
                orderDate: getTodayDate(),
                created: firebase.firestore.FieldValue.serverTimestamp(),
                isCompleted: false,
            });
            showToast("Order saved successfully", "success");
            orderForm.reset();
            clearErrors();
            location.hash = "#home";
        }
    } catch (error) {
        console.error("Error saving order:", error);
        showToast("Error saving order. Please try again.", "error");
    } finally {
        setSubmitting(false);
    }
});

phoneNumber.addEventListener("input", () => {
    let digits = phoneNumber.value.replace(/\D/g, "");
    if (digits.length > 10 && digits.startsWith("91")) digits = digits.slice(2);
    phoneNumber.value = digits.slice(0, 10);
    setFieldError("phoneNumber", "");
});

["customerName", "productModel", "productName"].forEach((id) => {
    const input = document.getElementById(id);
    input.addEventListener("input", () => setFieldError(id, ""));
});

secondaryBtn.addEventListener("click", () => {
    if (state.editingId) {
        location.hash = "#details";
        return;
    }
    orderForm.reset();
    clearErrors();
    customerName.focus();
});

$("#backAdd").addEventListener("click", () => {
    if (state.editingId) {
        location.hash = "#details";
    } else {
        location.hash = "#home";
    }
});

$("#backDetails").addEventListener("click", () => {
    location.hash = lastListRoute || "#home";
});

// ---------- Search ----------

pendingSearch.addEventListener("input", () => {
    state.searchPending = pendingSearch.value.trim().toLowerCase();
    updateSearchUI();
    renderPending();
});

historySearch.addEventListener("input", () => {
    state.searchHistory = historySearch.value.trim().toLowerCase();
    updateSearchUI();
    renderHistory();
});

// ---------- Navigation ----------

function getRoute() {
    const raw = location.hash.replace(/^#\/?/, "").toLowerCase();
    return routes.includes(raw) ? raw : "home";
}

function updateNav(route) {
    let activeRoute = route;
    if (route === "details") {
        activeRoute = lastListRoute === "#history" ? "history" : "home";
    }
    navBtns.forEach((btn) => {
        const link = (btn.dataset.link || "").replace("#", "");
        btn.classList.toggle("active", link === activeRoute);
    });
}

function navigate(hash) {
    const raw = (hash || "").replace(/^#\/?/, "").toLowerCase();
    const route = routes.includes(raw) ? raw : "home";
    const nextPage = document.getElementById(route);
    if (!nextPage) return;

    if (route === "home" || route === "history") lastListRoute = `#${route}`;
    if (route === "add") setupAddPage();
    if (route === "details") renderDetails();

    if (nextPage !== currentPage) {
        if (currentPage) {
            currentPage.classList.remove("active");
            currentPage.classList.add("exit");
        }
        nextPage.classList.remove("exit");
        nextPage.classList.add("active");
        nextPage.scrollTop = 0;
        currentPage = nextPage;
    }

    updateNav(route);
}

// ---------- Global click / keyboard handling ----------

document.addEventListener("click", (e) => {
    const navLink = e.target.closest("[data-link]");
    if (navLink) {
        e.preventDefault();
        const target = navLink.dataset.link || "#home";
        if (target === "#add") {
            pendingEditId = null;
            if (getRoute() === "add") {
                setupAddPage();
                document.getElementById("add").scrollTop = 0;
                updateNav("add");
            } else {
                location.hash = "#add";
            }
        } else if (location.hash === target) {
            navigate(target);
        } else {
            location.hash = target;
        }
        return;
    }

    const reloadBtn = e.target.closest("[data-reload]");
    if (reloadBtn) {
        e.preventDefault();
        location.reload();
        return;
    }

    const clearBtn = e.target.closest("[data-clear]");
    if (clearBtn) {
        e.preventDefault();
        const which = clearBtn.dataset.clear;
        const input = which === "pending" ? pendingSearch : historySearch;
        input.value = "";
        if (which === "pending") state.searchPending = "";
        else state.searchHistory = "";
        updateSearchUI();
        renderAll();
        input.focus();
        return;
    }

    const completeBtn = e.target.closest("[data-complete]");
    if (completeBtn) {
        e.preventDefault();
        e.stopPropagation();
        markDelivered(completeBtn.dataset.complete);
        return;
    }

    const undoBtn = e.target.closest("[data-undo]");
    if (undoBtn) {
        e.preventDefault();
        e.stopPropagation();
        markPending(undoBtn.dataset.undo);
        return;
    }

    const editBtn = e.target.closest("[data-edit]");
    if (editBtn) {
        e.preventDefault();
        openEdit(editBtn.dataset.edit);
        return;
    }

    // Call / WhatsApp links inside order cards should not open details
    if (e.target.closest("[data-stop]")) return;

    const openEl = e.target.closest("[data-open]");
    if (openEl) {
        e.preventDefault();
        openDetails(openEl.dataset.open);
    }
});

document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const card = e.target.closest?.("[data-open]");
    if (card && e.target === card) {
        e.preventDefault();
        openDetails(card.dataset.open);
    }
});

window.addEventListener("hashchange", () => navigate(location.hash));

// ---------- Firebase init ----------

function startOrdersListener() {
    db.collection("orders").onSnapshot(
        (snapshot) => {
            state.loading = false;
            state.error = null;
            state.orders = snapshot.docs
                .map((doc) => ({ id: doc.id, ...doc.data() }))
                .filter((o) => o && typeof o === "object");
            renderAll();
        },
        (error) => {
            console.error("Error fetching orders:", error);
            state.loading = false;
            state.error = "Unable to load orders. Please check your internet connection.";
            renderAll();
        }
    );
}

function initFirebase() {
    if (typeof firebase === "undefined") {
        state.loading = false;
        state.error = "Firebase SDK failed to load. Please refresh the app.";
        renderAll();
        return;
    }
    try {
        firebase.initializeApp(firebaseConfig);
        db = firebase.firestore();
        firebaseReady = true;
        startOrdersListener();
    } catch (error) {
        console.error("Firebase init failed:", error);
        state.loading = false;
        state.error = "Could not connect to the database.";
        renderAll();
    }
}

// ---------- Boot ----------

if (todayLabel) {
    todayLabel.textContent = new Date().toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
    });
}

setupAddPage();
renderAll();
navigate(location.hash);
initFirebase();

// ---------- Birthday easter egg (Feb 27) ----------

const today = new Date();
const isBirthday = today.getDate() === 27 && today.getMonth() === 1;

if (isBirthday) {
    const overlay = document.getElementById("birthday-overlay");
    if (overlay) {
        const items = ["🎉", "🎂", "🎊"];
        setInterval(() => {
            const el = document.createElement("div");
            el.className = "birthday-item";
            el.textContent = items[Math.floor(Math.random() * items.length)];
            el.style.left = Math.random() * 100 + "vw";
            el.style.animationDuration = 2 + Math.random() * 2 + "s";
            overlay.appendChild(el);
            setTimeout(() => el.remove(), 4000);
        }, 400);
    }
}

window.addEventListener("load", () => {
    document.documentElement.style.opacity = "1";
});

if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js");
}
