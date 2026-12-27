export const inputAlertBox = ({mode, confirmText, currentAmount})=>{
  let title = "Enter Today's Opening Balance";
  let subTitle = "Enter Today's Opening Balance"
  let type = 'Confirm'
if(mode === 'update') {
  title = "Update Today's Opening Balance";
  type = 'Update'
}
if(currentAmount) subTitle = `Current Opening balance is ₹${currentAmount}`
  return`
  <div id="inputAlertBoxModalOverlay" class="input-modal-overlay">
  <div class="rc-modal-card">
    <h3 class="rc-modal-title">${title}</h3>
    <p class="rc-modal-subtitle">${subTitle}</p>
    
    <div class="rc-input-wrap">
      <span class="rc-currency">₹</span>
      <input
        type="number"
        id="ModalInput"
        class="rc-modal-input"
        min="0"
        step="any"
        inputmode="decimal"
        placeholder="0"
      />
    </div>

    <div class="rc-modal-actions">
      <button type="button" id="ModalCancel" class="rc-btn rc-btn-cancel">Cancel</button>
      <button type="button" id="ModalConfirm" class="rc-btn rc-btn-confirm">${type}</button>
    </div>
  </div>
</div>
  
  `
}