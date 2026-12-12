//text, type, status
const $ = s => document.querySelector(s)
const $$ = s => document.querySelectorAll(s);



export const showPopUpBox = ({
  type='Transaction', 
  text='Success',
  status='positive'
}={})=>{
  $$("#popupBox .popup-icon i").forEach(el => {
  el.classList.add('hidden');
});

  $(`#popupBox .popup-icon i.${status}`).classList.remove('hidden')
  $('#popupBox').classList.remove('off')
  $('#popupBox').classList.add(status)
  $('#popupBox .popup-text').textContent=text;
  $('#popupBox .popup-type').textContent=type;
  
  setTimeout(()=>$('#popupBox').classList.add('off'), 2000)
}