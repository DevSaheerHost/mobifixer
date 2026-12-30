// Customer & supplier credit ledger.
//
// Data lives under shops/<shop>/credits/<accountId>:
//   { kind: 'customer' | 'supplier', name, phone, createdAt, updatedAt,
//     updatedBy, ledger: { <entryId>: { amount, note, at, by, type } } }
//
// `amount` is signed relative to the shop: positive means "you'll get",
// negative means "you'll give". Account balances are always the sum of their
// ledger entries, so there is no second copy of the balance that can drift.
// Accounts are matched by phone (or name when no phone is entered) when a new
// credit is added, which keeps one ledger per person instead of a new account
// every time a balance changes.

const TONES = ['tone-a', 'tone-b', 'tone-c', 'tone-d', 'tone-e'];
const SAVE_TIMEOUT = 15000;

let deps = null;
let els = null;

const state = {
  loaded: false,
  error: '',
  accounts: [],
  tab: 'customer',
  query: '',
  sort: 'recent',
  showSettled: false,
  detailId: null,
  saving: false,
  busyAction: false,
  form: null,
};

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[ch]));

const money = (value) => {
  const n = Math.abs(Number(value) || 0);
  const hasPaise = Math.round(n * 100) % 100 !== 0;
  return '₹' + n.toLocaleString('en-IN', {
    minimumFractionDigits: hasPaise ? 2 : 0,
    maximumFractionDigits: 2,
  });
};

const normalizePhone = (value) => {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits.slice(0, 10);
};

const telHref = (phone) => {
  const digits = normalizePhone(phone);
  if (!digits) return '';
  return digits.length === 10 ? `tel:+91${digits}` : `tel:${digits}`;
};

const initialOf = (name) => {
  const s = String(name || '').trim();
  return (s[0] || '?').toUpperCase();
};

const toneOf = (id, name) => {
  const s = String(id || name || '');
  let hash = 0;
  for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
  return TONES[hash % TONES.length];
};

const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

const relativeTime = (ts) => {
  const n = Number(ts) || 0;
  if (!n) return 'No activity';
  const now = new Date();
  const then = new Date(n);
  const days = Math.round((dayStart(now) - dayStart(then)) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 30) return `${days} days ago`;
  const opts = then.getFullYear() === now.getFullYear()
    ? { day: 'numeric', month: 'short' }
    : { day: 'numeric', month: 'short', year: 'numeric' };
  try { return then.toLocaleDateString('en-IN', opts); } catch (_) { return String(then.toDateString()); }
};

const fullTime = (ts) => {
  try {
    return new Date(Number(ts) || Date.now()).toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  } catch (_) { return ''; }
};

const dirOf = (balance) => (balance > 0 ? 'get' : balance < 0 ? 'give' : 'settled');
const dirLabel = (balance) => (balance > 0 ? "You'll get" : balance < 0 ? "You'll give" : 'Settled');

const withTimeout = (promise, ms, label) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('TIMEOUT:' + label)), ms);
  Promise.resolve(promise).then(
    (value) => { clearTimeout(timer); resolve(value); },
    (err) => { clearTimeout(timer); reject(err); },
  );
});

const rootPath = () => `shops/${deps.shopName}/credits`;

const author = () => localStorage.getItem('author') || 'Unknown';

// renderActivity builds its rows with innerHTML, so scrub anything the shop
// typed in before handing it to the shared activity log.
const logCredit = (customer, detail) => {
  deps.logActivity('credit', { customer: esc(customer), detail: esc(detail) });
};

const searchDigits = (query) => {
  let digits = String(query || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits;
};

const parseAccounts = (raw) => {
  if (!raw || typeof raw !== 'object') return [];
  return Object.entries(raw).map(([id, a]) => {
    const ledger = (a && a.ledger && typeof a.ledger === 'object') ? a.ledger : {};
    const entries = Object.entries(ledger).map(([entryId, e]) => ({
      id: entryId,
      amount: Number(e && e.amount) || 0,
      note: String((e && e.note) || ''),
      at: Number(e && e.at) || Number(a && a.updatedAt) || Number(a && a.createdAt) || 0,
      by: String((e && e.by) || ''),
      type: String((e && e.type) || 'entry'),
    })).filter((e) => e.amount !== 0 || e.note);
    const balance = entries.reduce((sum, e) => sum + e.amount, 0);
    const lastAt = entries.reduce((max, e) => Math.max(max, e.at), Number(a && a.updatedAt) || 0);
    return {
      id,
      kind: a && a.kind === 'supplier' ? 'supplier' : 'customer',
      name: String((a && a.name) || 'Unnamed').trim() || 'Unnamed',
      phone: normalizePhone(a && a.phone),
      note: String((a && a.note) || ''),
      createdAt: Number(a && a.createdAt) || 0,
      updatedAt: Number(a && a.updatedAt) || 0,
      entries,
      balance,
      lastAt,
    };
  });
};

const findAccount = (id) => state.accounts.find((a) => a.id === id) || null;

const findMatch = (kind, name, phone) => {
  const lower = String(name || '').trim().toLowerCase();
  if (!lower) return null;
  if (phone) {
    const byPhone = state.accounts.find((a) => a.kind === kind && a.phone && a.phone === phone);
    if (byPhone) return byPhone;
  }
  return state.accounts.find((a) => (
    a.kind === kind &&
    a.name.toLowerCase() === lower &&
    (!phone || !a.phone || a.phone === phone)
  )) || null;
};

const accountsOfKind = (kind) => state.accounts.filter((a) => a.kind === kind);

const openCount = (kind) => accountsOfKind(kind).filter((a) => a.balance !== 0).length;

/* ---------- rendering ---------- */

function render() {
  if (!els) return;
  renderTabs();
  renderSummary();
  renderList();
}

function renderTabs() {
  const ready = state.loaded && !state.error;
  els.tabs.forEach((tab) => {
    const kind = tab.dataset.kind;
    const active = kind === state.tab;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', active ? 'true' : 'false');
    const count = tab.querySelector('.credit-tab-count');
    if (count) count.textContent = ready ? String(openCount(kind)) : '–';
  });
  if (els.search) {
    els.search.setAttribute('aria-label', state.tab === 'supplier' ? 'Search suppliers' : 'Search customers');
  }
}

function renderSummary() {
  const list = accountsOfKind(state.tab);
  let get = 0;
  let give = 0;
  list.forEach((a) => {
    if (a.balance > 0) get += a.balance;
    else if (a.balance < 0) give += -a.balance;
  });
  const net = get - give;
  const ready = state.loaded && !state.error;

  els.net.textContent = ready ? money(Math.abs(net)) : '—';
  els.get.textContent = ready ? money(get) : '—';
  els.give.textContent = ready ? money(give) : '—';

  const label = !state.loaded ? 'Loading' : state.error ? 'Unavailable' : net > 0 ? 'To receive' : net < 0 ? 'To give' : 'Settled';
  const kind = !ready ? 'settled' : dirOf(net);
  els.netTag.classList.toggle('give', kind === 'give');
  els.netTag.classList.toggle('settled', kind === 'settled');
  els.netTag.replaceChildren();
  const dot = document.createElement('span');
  dot.className = 'credit-dot' + (kind === 'get' ? ' get' : kind === 'give' ? ' give' : '');
  els.netTag.append(dot, document.createTextNode(label));
}

function renderList() {
  if (!els) return;
  const allOfKind = accountsOfKind(state.tab);
  const base = state.showSettled ? allOfKind.slice() : allOfKind.filter((a) => a.balance !== 0);
  const query = state.query.trim().toLowerCase();
  const digits = searchDigits(query);
  let list = base;

  if (query) {
    list = base.filter((a) => (
      a.name.toLowerCase().includes(query) ||
      (digits && a.phone.includes(digits)) ||
      (!digits && a.phone.includes(query))
    ));
  }

  const sorters = {
    recent: (a, b) => (b.lastAt || b.createdAt) - (a.lastAt || a.createdAt),
    oldest: (a, b) => (a.lastAt || a.createdAt) - (b.lastAt || b.createdAt),
    highest: (a, b) => Math.abs(b.balance) - Math.abs(a.balance) || b.balance - a.balance,
    name: (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
  };
  list.sort(sorters[state.sort] || sorters.recent);

  els.listTitle.textContent = state.showSettled ? 'All balances' : 'Open balances';

  if (!state.loaded) {
    els.listCount.textContent = 'Loading…';
  } else if (state.error) {
    els.listCount.textContent = 'Unavailable';
  } else if (query && base.length) {
    els.listCount.textContent = `${list.length} of ${base.length} ${base.length === 1 ? 'account' : 'accounts'}`;
  } else {
    els.listCount.textContent = `${list.length} ${list.length === 1 ? 'account' : 'accounts'}`;
  }

  if (!state.loaded) {
    els.ledger.innerHTML = `<li class="credit-empty"><i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i><p>Loading credits…</p></li>`;
  } else if (state.error) {
    els.ledger.innerHTML = `
      <li class="credit-empty">
        <i class="fa-solid fa-cloud-arrow-down" aria-hidden="true"></i>
        <p>Couldn't load credits</p>
        <small>${esc(state.error)}</small>
        <button type="button" class="credit-empty-btn" data-credit-action="retry">Try again</button>
      </li>`;
  } else if (!list.length) {
    const isSearch = Boolean(query);
    if (isSearch) {
      els.ledger.innerHTML = `
        <li class="credit-empty">
          <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
          <p>No matches</p>
          <small>No accounts match “${esc(state.query.trim())}”.</small>
          <button type="button" class="credit-empty-btn" data-credit-action="clear-search">Clear search</button>
        </li>`;
    } else if (!state.showSettled && allOfKind.length) {
      els.ledger.innerHTML = `
        <li class="credit-empty">
          <i class="fa-solid fa-circle-check" aria-hidden="true"></i>
          <p>All settled up</p>
          <small>There are no open balances for this list. Show settled accounts to see the rest.</small>
          <button type="button" class="credit-empty-btn" data-credit-action="show-settled">Show settled</button>
        </li>`;
    } else {
      const isCustomer = state.tab === 'customer';
      els.ledger.innerHTML = `
        <li class="credit-empty">
          <i class="fa-solid fa-${isCustomer ? 'user-plus' : 'truck-field'}" aria-hidden="true"></i>
          <p>No ${isCustomer ? 'customer' : 'supplier'} credits yet</p>
          <small>${isCustomer
            ? 'Add a customer balance to start tracking what you’ll get and give.'
            : 'Add a supplier balance to track what you owe or any advance paid.'}</small>
          <button type="button" class="credit-empty-btn" data-credit-action="add">Add ${isCustomer ? 'customer' : 'supplier'}</button>
        </li>`;
    }
  } else {
    els.ledger.innerHTML = list.map((a) => {
      const kind = dirOf(a.balance);
      const phone = a.phone;
      const callBtn = phone
        ? `<button type="button" class="credit-call" data-credit-action="call" aria-label="Call ${esc(a.name)}"><i class="fa-solid fa-phone" aria-hidden="true"></i></button>`
        : '';
      return `
        <li class="credit-row" data-id="${esc(a.id)}" tabindex="0" aria-label="${esc(a.name)}, ${esc(money(a.balance))}, ${esc(dirLabel(a.balance))}">
          <span class="credit-avatar ${toneOf(a.id, a.name)}" aria-hidden="true">${esc(initialOf(a.name))}</span>
          <div class="credit-person">
            <p class="credit-name">${esc(a.name)}</p>
            <p class="credit-meta">${esc(relativeTime(a.lastAt))}</p>
          </div>
          <div class="credit-balance">
            <strong class="${kind}">${esc(money(a.balance))}</strong>
            <span class="credit-tag">${esc(dirLabel(a.balance))}</span>
          </div>
          ${callBtn}
        </li>`;
    }).join('');
  }

  els.listTitle.textContent = state.showSettled ? 'All balances' : 'Open balances';
  const filtered = state.sort !== 'recent' || state.showSettled;
  els.filterBtn.classList.toggle('active', filtered);
  els.filterBtn.setAttribute('aria-label', filtered ? 'Filter and sort credits (filters active)' : 'Filter and sort credits');
  els.searchClear.classList.toggle('hidden', !state.query);
}

/* ---------- sheets ---------- */

function openOverlay(overlay) {
  if (overlay) overlay.classList.add('active');
}

function closeFilter() {
  if (els?.filterOverlay) els.filterOverlay.classList.remove('active');
}

function closeForm() {
  if (els?.formOverlay) els.formOverlay.classList.remove('active');
  if (els?.formHint) {
    els.formHint.textContent = '';
    els.formHint.classList.add('hidden');
  }
  if (els?.formPreview) {
    els.formPreview.textContent = '';
    els.formPreview.classList.add('hidden');
  }
  if (els?.formError) {
    els.formError.textContent = '';
    els.formError.classList.add('hidden');
  }
  state.form = null;
  state.saving = false;
}

function closeDetail() {
  if (els?.detailOverlay) els.detailOverlay.classList.remove('active');
  state.detailId = null;
}

function closeAll() {
  closeForm();
  closeFilter();
  closeDetail();
}

function closeTopLayer() {
  if (!els) return false;
  if (els.formOverlay.classList.contains('active')) { closeForm(); return true; }
  if (els.filterOverlay.classList.contains('active')) { closeFilter(); return true; }
  if (els.detailOverlay.classList.contains('active')) { closeDetail(); return true; }
  return false;
}

function openFilter() {
  syncFilterSheet();
  openOverlay(els.filterOverlay);
}

function syncFilterSheet() {
  els.sortList.querySelectorAll('[data-sort]').forEach((btn) => {
    const on = btn.dataset.sort === state.sort;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  const toggle = document.getElementById('creditShowSettled');
  if (toggle) {
    toggle.classList.toggle('on', state.showSettled);
    toggle.setAttribute('aria-checked', state.showSettled ? 'true' : 'false');
  }
}

/* ---------- add / entry / edit form ---------- */

function resetFormFields() {
  els.name.value = '';
  els.phone.value = '';
  els.amount.value = '';
  els.note.value = '';
  setFormError('');
}

function setFormError(message, focusEl) {
  els.formError.textContent = message || '';
  els.formError.classList.toggle('hidden', !message);
  if (message && focusEl && typeof focusEl.focus === 'function') focusEl.focus();
}

function setSaving(saving) {
  state.saving = saving;
  els.formSave.disabled = saving;
  els.formSave.textContent = saving ? 'Saving…' : formSaveLabel();
}

function formSaveLabel() {
  if (!state.form) return 'Save';
  if (state.form.mode === 'entry') return 'Add entry';
  if (state.form.mode === 'edit') return 'Save changes';
  return 'Add credit';
}

function syncFormButtons() {
  if (!state.form) return;
  els.formKinds.querySelectorAll('[data-kind]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.kind === state.form.kind);
  });
  els.direction.querySelectorAll('[data-dir]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.dir === state.form.dir);
  });
}

function setFormUI() {
  const mode = state.form.mode;
  const isAdd = mode === 'add';
  const isEntry = mode === 'entry';
  const isEdit = mode === 'edit';

  els.formTitle.textContent = isAdd ? 'Add credit' : isEntry ? 'Add entry' : 'Edit account';
  els.formSave.textContent = formSaveLabel();
  els.formSave.disabled = false;

  els.formKinds.classList.toggle('hidden', !isAdd);
  els.nameField.classList.toggle('hidden', !isAdd && !isEdit);
  els.phoneField.classList.toggle('hidden', !isAdd && !isEdit);
  els.dirField.classList.toggle('hidden', !isAdd && !isEntry);
  els.amountField.classList.toggle('hidden', !isAdd && !isEntry);
  els.noteField.classList.toggle('hidden', !isAdd && !isEntry);
  els.formContext.classList.toggle('hidden', !isEntry);

  if (isEntry) {
    const account = findAccount(state.form.accountId);
    if (account) {
      const kind = dirOf(account.balance);
      els.formContext.innerHTML = `
        <span class="credit-avatar ${toneOf(account.id, account.name)}" aria-hidden="true">${esc(initialOf(account.name))}</span>
        <div class="credit-form-context-who">
          <strong>${esc(account.name)}</strong>
          <small>Current balance ${esc(money(account.balance))} · ${esc(dirLabel(account.balance))}</small>
        </div>
        <span class="credit-form-context-dir ${kind}"></span>`;
    }
  } else {
    els.formContext.innerHTML = '';
  }

  syncFormButtons();
  setFormError('');
  updateFormPreview();
}

function openAddForm(kind = state.tab) {
  state.form = { mode: 'add', accountId: null, kind, dir: kind === 'customer' ? 'get' : 'give' };
  resetFormFields();
  setFormUI();
  openOverlay(els.formOverlay);
  setTimeout(() => { try { els.name.focus(); } catch (_) {} }, 220);
}

function openEntryForm(account) {
  // Opening "Add entry" is most often a payment or settlement, so start in the
  // direction that moves the current balance toward zero. It can be flipped.
  const dir = account.balance > 0 ? 'give' : account.balance < 0 ? 'get' : (account.kind === 'customer' ? 'get' : 'give');
  state.form = { mode: 'entry', accountId: account.id, kind: account.kind, dir };
  resetFormFields();
  setFormUI();
  openOverlay(els.formOverlay);
  setTimeout(() => { try { els.amount.focus(); } catch (_) {} }, 220);
}

function openEditForm(account) {
  state.form = { mode: 'edit', accountId: account.id, kind: account.kind, dir: dirOf(account.balance) === 'give' ? 'give' : 'get' };
  resetFormFields();
  els.name.value = account.name;
  els.phone.value = account.phone;
  setFormUI();
  openOverlay(els.formOverlay);
  setTimeout(() => { try { els.name.focus(); } catch (_) {} }, 220);
}

function updateFormPreview() {
  if (!state.form || !els) return;
  const mode = state.form.mode;
  if (mode === 'edit') {
    els.formHint.classList.add('hidden');
    els.formPreview.classList.add('hidden');
    return;
  }

  let matched = null;
  if (mode === 'add') {
    matched = findMatch(state.form.kind, els.name.value.trim(), normalizePhone(els.phone.value));
  } else if (mode === 'entry') {
    matched = findAccount(state.form.accountId);
  }

  const amount = Number(els.amount.value) || 0;
  const delta = state.form.dir === 'get' ? amount : -amount;

  if (mode === 'add') {
    if (matched && els.name.value.trim()) {
      els.formHint.textContent = `Existing ${matched.kind} account found — this entry will be added to ${matched.name}.`;
      els.formHint.classList.remove('hidden');
    } else if (!matched && els.name.value.trim()) {
      els.formHint.textContent = `A new ${state.form.kind} account will be created.`;
      els.formHint.classList.remove('hidden');
    } else {
      els.formHint.classList.add('hidden');
    }
  } else {
    els.formHint.classList.add('hidden');
  }

  if (matched && amount > 0) {
    const next = matched.balance + delta;
    els.formPreview.textContent = `New balance: ${money(next)} · ${dirLabel(next)}`;
    els.formPreview.className = `credit-form-preview ${dirOf(next)}`;
    els.formPreview.classList.remove('hidden');
  } else {
    els.formPreview.classList.add('hidden');
  }
}

async function submitForm(e) {
  if (e) e.preventDefault();
  if (!state.form || state.saving) return;

  const mode = state.form.mode;
  const kind = state.form.kind;
  const dir = state.form.dir;
  const name = els.name.value.trim();
  const phone = normalizePhone(els.phone.value);
  const amountRaw = Number(els.amount.value);
  const amount = Math.round(amountRaw * 100) / 100;
  const note = els.note.value.trim();

  if ((mode === 'add' || mode === 'edit') && !name) {
    setFormError('Enter a name.', els.name);
    return;
  }
  if ((mode === 'add' || mode === 'edit') && phone && phone.length !== 10) {
    setFormError('Enter a valid 10-digit phone number.', els.phone);
    return;
  }
  if (mode !== 'edit' && (!Number.isFinite(amount) || amount <= 0)) {
    setFormError('Enter an amount greater than zero.', els.amount);
    return;
  }

  setFormError('');
  setSaving(true);
  const root = rootPath();
  const now = Date.now();
  const by = author();

  try {
    if (mode === 'add') {
      const match = findMatch(kind, name, phone);
      const entry = { amount: dir === 'get' ? amount : -amount, note, at: now, by, type: 'entry' };

      if (match) {
        const entryRef = deps.push(deps.ref(deps.db, `${root}/${match.id}/ledger`));
        const updates = {
          [`${match.id}/ledger/${entryRef.key}`]: entry,
          [`${match.id}/updatedAt`]: now,
          [`${match.id}/updatedBy`]: by,
        };
        if (!match.phone && phone) updates[`${match.id}/phone`] = phone;
        await withTimeout(deps.update(deps.ref(deps.db, root), updates), SAVE_TIMEOUT, 'add-credit-entry');
        logCredit(match.name, `${money(amount)} ${dir === 'get' ? 'to receive' : 'to give'}`);
        deps.showNotice({ title: 'Entry added', body: `${money(amount)} added to ${match.name}`, type: 'success' });
      } else {
        const accountRef = deps.push(deps.ref(deps.db, root));
        const entryRef = deps.push(deps.ref(deps.db, `${root}/${accountRef.key}/ledger`));
        await withTimeout(deps.set(accountRef, {
          kind,
          name,
          phone,
          createdAt: now,
          updatedAt: now,
          updatedBy: by,
          ledger: { [entryRef.key]: entry },
        }), SAVE_TIMEOUT, 'create-credit-account');
        logCredit(name, `${money(amount)} ${dir === 'get' ? 'to receive' : 'to give'}`);
        deps.showNotice({ title: 'Account added', body: `${name} · ${money(amount)} ${dir === 'get' ? "to receive" : "to give"}`, type: 'success' });
      }
      closeForm();
      return;
    }

    if (mode === 'entry') {
      const account = findAccount(state.form.accountId);
      if (!account) {
        setFormError('This account no longer exists.');
        return;
      }
      const entryRef = deps.push(deps.ref(deps.db, `${root}/${account.id}/ledger`));
      const entry = { amount: dir === 'get' ? amount : -amount, note, at: now, by, type: 'entry' };
      await withTimeout(deps.update(deps.ref(deps.db, root), {
        [`${account.id}/ledger/${entryRef.key}`]: entry,
        [`${account.id}/updatedAt`]: now,
        [`${account.id}/updatedBy`]: by,
      }), SAVE_TIMEOUT, 'add-ledger-entry');
      logCredit(account.name, `${money(amount)} ${dir === 'get' ? 'to receive' : 'to give'}`);
      deps.showNotice({ title: 'Entry added', body: `${money(amount)} added to ${account.name}`, type: 'success' });
      closeForm();
      return;
    }

    if (mode === 'edit') {
      const account = findAccount(state.form.accountId);
      if (!account) {
        setFormError('This account no longer exists.');
        return;
      }
      await withTimeout(deps.update(deps.ref(deps.db, `${root}/${account.id}`), {
        name,
        phone,
        updatedAt: now,
        updatedBy: by,
      }), SAVE_TIMEOUT, 'edit-credit-account');
      logCredit(name, 'Account details updated');
      deps.showNotice({ title: 'Saved', body: `${name} updated`, type: 'success' });
      closeForm();
    }
  } catch (err) {
    console.error('credit save failed:', err);
    const detail = String((err && err.message) || '');
    setFormError(detail.startsWith('TIMEOUT:')
      ? 'Could not save — check your connection and try again.'
      : 'Could not save: ' + (detail || 'unknown error'));
  } finally {
    setSaving(false);
  }
}

/* ---------- account detail ---------- */

function openDetail(id) {
  const account = findAccount(id);
  if (!account) return;
  state.detailId = id;
  renderDetail();
  openOverlay(els.detailOverlay);
}

function renderDetail() {
  if (!els || !state.detailId) return;
  const account = findAccount(state.detailId);
  if (!account) { closeDetail(); return; }

  const kind = dirOf(account.balance);
  const phone = account.phone;
  const entries = account.entries.slice().sort((a, b) => b.at - a.at);
  const owner = deps.isOwner();

  els.detailTitle.textContent = account.kind === 'supplier' ? 'Supplier details' : 'Customer details';
  els.detailBody.innerHTML = `
    <div class="credit-detail-profile">
      <span class="credit-avatar lg ${toneOf(account.id, account.name)}" aria-hidden="true">${esc(initialOf(account.name))}</span>
      <div class="credit-detail-who">
        <h4 id="creditDetailName">${esc(account.name)}</h4>
        <p>${account.kind === 'customer' ? 'Customer' : 'Supplier'}${phone ? ` · ${esc(phone)}` : ''}</p>
      </div>
    </div>

    <div class="credit-detail-balance ${kind}">
      <p class="credit-detail-balance-label">Current balance</p>
      <strong>${esc(money(account.balance))}</strong>
      <span class="credit-detail-dir">
        <span class="credit-dot${kind === 'get' ? ' get' : kind === 'give' ? ' give' : ''}"></span>
        ${esc(dirLabel(account.balance))}
      </span>
    </div>

    <div class="credit-detail-actions">
      <button type="button" class="credit-detail-action primary" data-credit-action="entry">
        <i class="fa-solid fa-plus" aria-hidden="true"></i> Add entry
      </button>
      ${phone ? `<button type="button" class="credit-detail-action" data-credit-action="call">
        <i class="fa-solid fa-phone" aria-hidden="true"></i> Call
      </button>` : ''}
      ${account.balance !== 0 ? `<button type="button" class="credit-detail-action" data-credit-action="settle">
        <i class="fa-solid fa-check" aria-hidden="true"></i> Settle
      </button>` : ''}
      <button type="button" class="credit-detail-action" data-credit-action="edit">
        <i class="fa-solid fa-pen" aria-hidden="true"></i> Edit
      </button>
      ${owner ? `<button type="button" class="credit-detail-action danger" data-credit-action="delete">
        <i class="fa-solid fa-trash" aria-hidden="true"></i> Delete
      </button>` : ''}
    </div>

    <div class="credit-detail-ledger-head">
      <h4>Ledger</h4>
      <span>${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}</span>
    </div>

    ${entries.length ? `
      <ul class="credit-entries">
        ${entries.map((entry) => {
          const pos = entry.amount >= 0;
          const title = entry.note || (entry.type === 'settle' ? 'Balance settled' : pos ? 'Credit added' : 'Credit reduced');
          const icon = entry.type === 'settle' ? 'fa-scale-balanced' : pos ? 'fa-arrow-trend-up' : 'fa-arrow-trend-down';
          return `
            <li class="credit-entry">
              <span class="credit-entry-icon ${pos ? 'get' : 'give'}" aria-hidden="true">
                <i class="fa-solid ${icon}"></i>
              </span>
              <div class="credit-entry-main">
                <p class="credit-entry-title">${esc(title)}</p>
                <p class="credit-entry-meta">${esc(fullTime(entry.at))}${entry.by ? ` · ${esc(entry.by)}` : ''}</p>
              </div>
              <span class="credit-entry-amount ${pos ? 'get' : 'give'}">${pos ? '+' : '−'}${esc(money(entry.amount))}</span>
              ${owner ? `<button type="button" class="credit-entry-del" data-credit-action="delete-entry" data-entry-id="${esc(entry.id)}" aria-label="Delete entry">
                <i class="fa-solid fa-xmark" aria-hidden="true"></i>
              </button>` : ''}
            </li>`;
        }).join('')}
      </ul>` : `
      <div class="credit-empty credit-empty-inline">
        <i class="fa-solid fa-book-open" aria-hidden="true"></i>
        <p>No entries</p>
        <small>Add an entry to start this ledger.</small>
      </div>`}
  `;
}

function dial(phone) {
  const url = telHref(phone);
  if (!url) {
    deps.showNotice({ title: 'No phone number', body: 'Add a phone number in Edit to call this account.', type: 'warn', delay: 4 });
    return;
  }
  let opened = false;
  try { opened = Boolean(window.open(url, '_system')); } catch (_) {}
  if (!opened) {
    try { window.location.href = url; } catch (_) {
      deps.showNotice({ title: 'Cannot call', body: 'Calling is not supported here.', type: 'error' });
    }
  }
}

async function settleAccount(account) {
  if (!account || account.balance === 0 || state.busyAction) return;
  const bal = account.balance;
  if (!confirm(`Settle ${account.name}'s balance of ${money(bal)}?`)) return;
  state.busyAction = true;
  const root = rootPath();
  const now = Date.now();
  const by = author();
  try {
    const entryRef = deps.push(deps.ref(deps.db, `${root}/${account.id}/ledger`));
    await withTimeout(deps.update(deps.ref(deps.db, root), {
      [`${account.id}/ledger/${entryRef.key}`]: { amount: -bal, note: 'Settled', at: now, by, type: 'settle' },
      [`${account.id}/updatedAt`]: now,
      [`${account.id}/updatedBy`]: by,
    }), SAVE_TIMEOUT, 'settle-credit');
    logCredit(account.name, `Settled ${money(bal)}`);
    deps.showNotice({ title: 'Settled', body: `${account.name}'s balance is cleared.`, type: 'success' });
  } catch (err) {
    console.error('credit settle failed:', err);
    deps.showNotice({ title: 'Could not settle', body: 'Check your connection and try again.', type: 'error', delay: 6 });
  } finally {
    state.busyAction = false;
  }
}

async function deleteAccount(account) {
  if (!account || state.busyAction) return;
  if (!deps.isOwner()) {
    deps.showNotice({ title: 'Not allowed', body: 'Only the Shop Owner can delete accounts.', type: 'warn', delay: 6 });
    return;
  }
  if (!confirm(`Delete ${account.name}? This removes the account and its ledger history.`)) return;
  state.busyAction = true;
  try {
    await withTimeout(deps.remove(deps.ref(deps.db, `${rootPath()}/${account.id}`)), SAVE_TIMEOUT, 'delete-credit-account');
    logCredit(account.name, 'Account deleted');
    deps.showNotice({ title: 'Deleted', body: `${account.name} was removed.`, type: 'info' });
    closeDetail();
  } catch (err) {
    console.error('credit delete failed:', err);
    deps.showNotice({ title: 'Could not delete', body: 'Check your connection and try again.', type: 'error', delay: 6 });
  } finally {
    state.busyAction = false;
  }
}

async function deleteEntry(account, entryId) {
  if (!account || !entryId || state.busyAction) return;
  if (!deps.isOwner()) {
    deps.showNotice({ title: 'Not allowed', body: 'Only the Shop Owner can delete ledger entries.', type: 'warn', delay: 6 });
    return;
  }
  const entry = account.entries.find((e) => e.id === entryId);
  if (!entry) return;
  if (!confirm(`Delete this ${money(entry.amount)} entry from ${account.name}'s ledger?`)) return;
  state.busyAction = true;
  const now = Date.now();
  try {
    await withTimeout(deps.update(deps.ref(deps.db, `${rootPath()}/${account.id}`), {
      [`ledger/${entryId}`]: null,
      updatedAt: now,
      updatedBy: author(),
    }), SAVE_TIMEOUT, 'delete-credit-entry');
    logCredit(account.name, `Deleted ${money(entry.amount)} entry`);
    deps.showNotice({ title: 'Entry deleted', body: 'The balance has been recalculated.', type: 'info' });
  } catch (err) {
    console.error('credit entry delete failed:', err);
    deps.showNotice({ title: 'Could not delete', body: 'Check your connection and try again.', type: 'error', delay: 6 });
  } finally {
    state.busyAction = false;
  }
}

/* ---------- events ---------- */

function onLedgerClick(e) {
  const emptyBtn = e.target.closest('[data-credit-action]');
  if (emptyBtn && emptyBtn.dataset.creditAction === 'retry') {
    state.loaded = false;
    state.error = '';
    render();
    subscribe();
    return;
  }
  if (emptyBtn && emptyBtn.dataset.creditAction === 'clear-search') {
    state.query = '';
    els.search.value = '';
    renderList();
    els.search.focus();
    return;
  }
  if (emptyBtn && emptyBtn.dataset.creditAction === 'show-settled') {
    state.showSettled = true;
    renderList();
    return;
  }
  if (emptyBtn && emptyBtn.dataset.creditAction === 'add') {
    openAddForm(state.tab);
    return;
  }

  const callBtn = e.target.closest('.credit-call');
  if (callBtn) {
    e.stopPropagation();
    const row = callBtn.closest('.credit-row');
    const account = row ? findAccount(row.dataset.id) : null;
    if (account) dial(account.phone);
    return;
  }

  const row = e.target.closest('.credit-row');
  if (row) openDetail(row.dataset.id);
}

function onLedgerKeydown(e) {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const row = e.target.closest('.credit-row');
  if (!row || e.target !== row) return;
  e.preventDefault();
  openDetail(row.dataset.id);
}

function onDetailClick(e) {
  const btn = e.target.closest('[data-credit-action]');
  if (!btn) return;
  const action = btn.dataset.creditAction;
  const account = findAccount(state.detailId);
  if (!account) return;

  if (action === 'entry') openEntryForm(account);
  else if (action === 'call') dial(account.phone);
  else if (action === 'settle') settleAccount(account);
  else if (action === 'edit') openEditForm(account);
  else if (action === 'delete') deleteAccount(account);
  else if (action === 'delete-entry') deleteEntry(account, btn.dataset.entryId);
}

function onFormKindClick(e) {
  const btn = e.target.closest('[data-kind]');
  if (!btn || !state.form) return;
  const previousDefault = state.form.kind === 'customer' ? 'get' : 'give';
  state.form.kind = btn.dataset.kind === 'supplier' ? 'supplier' : 'customer';
  if (state.form.dir === previousDefault) {
    state.form.dir = state.form.kind === 'customer' ? 'get' : 'give';
  }
  syncFormButtons();
  updateFormPreview();
}

function onDirectionClick(e) {
  const btn = e.target.closest('[data-dir]');
  if (!btn || !state.form) return;
  state.form.dir = btn.dataset.dir === 'give' ? 'give' : 'get';
  syncFormButtons();
  updateFormPreview();
}

function onSearchInput() {
  state.query = els.search.value;
  renderList();
}

function onSearchKeydown(e) {
  if (e.key === 'Escape' && els.search.value) {
    e.stopPropagation();
    els.search.value = '';
    state.query = '';
    renderList();
  }
}

function onPhoneInput() {
  const digits = els.phone.value.replace(/\D/g, '');
  if (els.phone.value !== digits) els.phone.value = digits;
  updateFormPreview();
}

function onOverlayBackdrop(e) {
  const overlay = e.currentTarget;
  if (e.target !== overlay) return;
  if (overlay === els.formOverlay) closeForm();
  else if (overlay === els.detailOverlay) closeDetail();
  else if (overlay === els.filterOverlay) closeFilter();
}

function bindEvents() {
  els.tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const kind = tab.dataset.kind === 'supplier' ? 'supplier' : 'customer';
      if (state.tab === kind) return;
      state.tab = kind;
      render();
    });
  });

  els.addBtn.addEventListener('click', () => openAddForm(state.tab));
  els.search.addEventListener('input', onSearchInput);
  els.search.addEventListener('keydown', onSearchKeydown);
  els.searchClear.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    els.search.value = '';
    state.query = '';
    renderList();
    els.search.focus();
  });
  els.filterBtn.addEventListener('click', openFilter);

  els.sortList.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-sort]');
    if (!btn) return;
    state.sort = btn.dataset.sort || 'recent';
    syncFilterSheet();
    renderList();
  });
  document.getElementById('creditShowSettled')?.addEventListener('click', () => {
    state.showSettled = !state.showSettled;
    syncFilterSheet();
    renderList();
  });
  document.getElementById('creditFilterDone')?.addEventListener('click', closeFilter);

  els.ledger.addEventListener('click', onLedgerClick);
  els.ledger.addEventListener('keydown', onLedgerKeydown);

  els.detailBody.addEventListener('click', onDetailClick);

  els.form.addEventListener('submit', submitForm);
  els.formKinds.addEventListener('click', onFormKindClick);
  els.direction.addEventListener('click', onDirectionClick);
  els.phone.addEventListener('input', onPhoneInput);
  els.phone.addEventListener('blur', () => {
    els.phone.value = normalizePhone(els.phone.value);
    updateFormPreview();
  });
  [els.name, els.phone, els.amount, els.note].forEach((input) => {
    input.addEventListener('input', () => { setFormError(''); updateFormPreview(); });
  });

  [els.formOverlay, els.detailOverlay, els.filterOverlay].forEach((overlay) => {
    overlay.addEventListener('click', onOverlayBackdrop);
  });

  els.page.querySelectorAll('[data-credit-close]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const overlay = btn.closest('.credit-sheet-overlay');
      if (!overlay) return;
      if (overlay === els.formOverlay) closeForm();
      else if (overlay === els.detailOverlay) closeDetail();
      else if (overlay === els.filterOverlay) closeFilter();
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (els.formOverlay.classList.contains('active') ||
        els.filterOverlay.classList.contains('active') ||
        els.detailOverlay.classList.contains('active')) {
      e.preventDefault();
      closeTopLayer();
    }
  });
}

let unsubscribe = null;

function subscribe() {
  if (!deps || !deps.shopName) return;
  if (typeof unsubscribe === 'function') {
    try { unsubscribe(); } catch (_) {}
    unsubscribe = null;
  }
  const stop = deps.onValue(deps.ref(deps.db, rootPath()), (snap) => {
    state.loaded = true;
    state.error = '';
    state.accounts = parseAccounts(snap.val());
    render();
    if (state.detailId) {
      if (els.detailOverlay.classList.contains('active') && findAccount(state.detailId)) renderDetail();
      else if (!findAccount(state.detailId)) closeDetail();
    }
  }, (err) => {
    state.loaded = true;
    state.error = (err && err.message) ? err.message : 'Check your connection and try again.';
    render();
    console.error('credits load failed:', err);
  });
  unsubscribe = typeof stop === 'function' ? stop : null;
}

export function initCredits(dependencies) {
  deps = dependencies;
  if (!deps || !deps.db || !deps.shopName) {
    return { closeAll() {}, closeTopLayer() { return false; }, render() {} };
  }

  const page = document.querySelector('.creditPage');
  if (!page) return { closeAll() {}, closeTopLayer() { return false; }, render() {} };

  els = {
    page,
    tabs: Array.from(page.querySelectorAll('.credit-tab')),
    net: page.querySelector('.credit-net'),
    netTag: page.querySelector('.credit-net-tag'),
    get: page.querySelector('.credit-breakdown-value.get'),
    give: page.querySelector('.credit-breakdown-value.give'),
    listTitle: page.querySelector('.credit-list-head h4'),
    listCount: page.querySelector('.credit-list-head span'),
    ledger: page.querySelector('.credit-ledger'),
    addBtn: page.querySelector('.credit-add'),
    search: page.querySelector('#searchCustomer'),
    searchClear: page.querySelector('.credit-search-clear'),
    filterBtn: page.querySelector('.credit-filter'),
    filterOverlay: page.querySelector('#creditFilterOverlay'),
    formOverlay: page.querySelector('#creditFormOverlay'),
    detailOverlay: page.querySelector('#creditDetailOverlay'),
    sortList: page.querySelector('#creditSortList'),
    form: page.querySelector('#creditForm'),
    formTitle: page.querySelector('#creditFormTitle'),
    formSave: page.querySelector('#creditFormSave'),
    formError: page.querySelector('#creditFormError'),
    formHint: page.querySelector('#creditFormHint'),
    formPreview: page.querySelector('#creditFormPreview'),
    formContext: page.querySelector('#creditFormContext'),
    formKinds: page.querySelector('#creditFormKinds'),
    nameField: page.querySelector('#creditNameField'),
    phoneField: page.querySelector('#creditPhoneField'),
    dirField: page.querySelector('#creditDirField'),
    amountField: page.querySelector('#creditAmountField'),
    noteField: page.querySelector('#creditNoteField'),
    direction: page.querySelector('#creditDirection'),
    name: page.querySelector('#creditName'),
    phone: page.querySelector('#creditPhone'),
    amount: page.querySelector('#creditAmount'),
    note: page.querySelector('#creditNote'),
    detailTitle: page.querySelector('#creditDetailTitle'),
    detailBody: page.querySelector('#creditDetailBody'),
  };

  if (!els.ledger || !els.form || !els.detailBody || !els.filterOverlay || !els.formOverlay || !els.detailOverlay) {
    return { closeAll() {}, closeTopLayer() { return false; }, render() {} };
  }

  bindEvents();
  render();
  subscribe();

  return {
    closeAll,
    closeTopLayer,
    render,
    refresh: () => { render(); if (state.detailId) renderDetail(); },
  };
}
