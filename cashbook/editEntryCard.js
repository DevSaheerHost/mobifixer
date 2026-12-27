const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));

const formatINR = (value) => `₹${(Number(value) || 0).toLocaleString('en-IN')}`;

export const editEntryCard = (oldData, { type = '', dateISO = '' } = {}) => {
  const name = oldData?.name ?? '';
  const amount = Number(oldData?.amount || 0);
  const gpay = Number(oldData?.gpay || 0);
  const addedBy = oldData?.staffName?.trim() || 'UNKNOWN';
  const role = oldData?.role?.trim() || '';

  const originalAmount = `${formatINR(amount)} cash${gpay > 0 ? ` + ${formatINR(gpay)} GPay` : ''}`;
  const auditLine = `Original: ${originalAmount} • Added by ${escapeHtml(addedBy)}${role ? ` (${escapeHtml(role)})` : ''}`;
  const subtitle = [type.toUpperCase(), dateISO].filter(Boolean).join(' • ') ||
    'Update the transaction details';

  return `
    <div id="editEntryModalOverlay" class="input-modal-overlay">
      <div class="rc-modal-card edit-entry-card">
        <h3 class="rc-modal-title">Edit Transaction</h3>
        <p class="rc-modal-subtitle">${escapeHtml(subtitle)}</p>

        <div class="rc-fields">
          <label class="rc-field">
            <span class="rc-field-label">Item Name</span>
            <div class="rc-input-wrap">
              <input
                type="text"
                id="editEntryName"
                class="rc-modal-input"
                value="${escapeHtml(name)}"
                placeholder="Item name"
                maxlength="120"
                autocomplete="off"
              />
            </div>
          </label>

          <label class="rc-field">
            <span class="rc-field-label">Cash Amount (₹)</span>
            <div class="rc-input-wrap">
              <span class="rc-currency">₹</span>
              <input
                type="number"
                id="editEntryCash"
                class="rc-modal-input"
                min="0"
                step="any"
                inputmode="decimal"
                value="${amount}"
                placeholder="0"
              />
            </div>
          </label>

          <label class="rc-field">
            <span class="rc-field-label">GPay Amount (₹)</span>
            <div class="rc-input-wrap">
              <span class="rc-currency">₹</span>
              <input
                type="number"
                id="editEntryGpay"
                class="rc-modal-input"
                min="0"
                step="any"
                inputmode="decimal"
                value="${gpay}"
                placeholder="0"
                ${type === 'out' ? 'disabled' : ''}
              />
            </div>
          </label>

          <label class="rc-field">
            <span class="rc-field-label">Reason to Edit</span>
            <div class="rc-input-wrap">
              <input
                type="text"
                id="editEntryReason"
                class="rc-modal-input"
                placeholder="Why is this entry being edited?"
                maxlength="200"
                autocomplete="off"
              />
            </div>
          </label>
        </div>

        <p class="rc-edit-audit">${auditLine}</p>

        <div class="rc-modal-actions">
          <button type="button" id="editEntryCancel" class="rc-btn rc-btn-cancel">Cancel</button>
          <button type="button" id="editEntrySave" class="rc-btn rc-btn-confirm">Save Changes</button>
        </div>
      </div>
    </div>
  `;
};
