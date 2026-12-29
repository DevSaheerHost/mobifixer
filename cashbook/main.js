import {inputAlertBox as showInputAlertBox} from './inputAlertBox.js';
import {editEntryCard as showEditEntryCard} from './editEntryCard.js';
import {showPopUpBox} from './ShowPopUp.js';// text:'', type:'transaction', status: negative/positive
// showPopUpBox({
//     text: 'Failed to add Opening Balance',
//     status: 'positive'
//   })
const $ = s => document.querySelector(s)
const username = localStorage.getItem('CASHBOOK_USER_NAME');
const fullname = localStorage.getItem('CASHBOOK_FULLNAME');
let savedThm
// Safari / older iOS WebViews lack requestIdleCallback -> fall back to a short timer.
// typeof-test so this can't itself throw a ReferenceError.
const runWhenIdle = (cb, opts = {}) => {
  if (typeof requestIdleCallback === 'function') return requestIdleCallback(cb, opts);
  return setTimeout(() => cb({ didTimeout: true, timeRemaining: () => 0 }), 300);
};

// ── NETWORK SPEED: Data cache ──────────────────────────────────
// In-memory cache: instant re-render when switching back to same date
const _memCache = {};
// localStorage cache key
const _cacheKey = (date) => `cb_${username}_${date}`;
// Max localStorage cache entries to keep (prevents bloat)
const _MAX_CACHE = 7;

function _saveToCache(dateISO, data) {
  // Memory
  _memCache[dateISO] = data;
  // LocalStorage (best-effort, non-blocking)
  try {
    const key = _cacheKey(dateISO);
    localStorage.setItem(key, JSON.stringify(data));
    // Prune old cache entries beyond _MAX_CACHE
    const allKeys = Object.keys(localStorage).filter(k => k.startsWith(`cb_${username}_`));
    if (allKeys.length > _MAX_CACHE) {
      allKeys.sort().slice(0, allKeys.length - _MAX_CACHE)
        .forEach(k => localStorage.removeItem(k));
    }
  } catch(_) {}
}

function _loadFromCache(dateISO) {
  // Memory first (fastest)
  if (_memCache[dateISO]) return _memCache[dateISO];
  // Then localStorage
  try {
    const raw = localStorage.getItem(_cacheKey(dateISO));
    if (raw) { const d = JSON.parse(raw); _memCache[dateISO] = d; return d; }
  } catch(_) {}
  return null;
}

// Invalidate cache for a date (call after any write)
function _invalidateCache(dateISO) {
  delete _memCache[dateISO];
  try { localStorage.removeItem(_cacheKey(dateISO)); } catch(_) {}
}

    // UI refs
    const authView = document.getElementById('authView');
    const mainView = document.getElementById('mainView');
    const userArea = document.getElementById('userArea');
    const chartView = document.getElementById('chartView');
    const emailInput = document.getElementById('email');
    const passInput = document.getElementById('password');
    const signInBtn = document.getElementById('signInBtn');
    const entryForm = document.getElementById('entryFormIn');
    const entryFormOut = document.getElementById('entryFormOut');
    const ioType = 'h'
    const desc = document.getElementById('desc');
    const amount = document.getElementById('amount');
    const staffName = document.querySelector('#staff');
    const isGpay = document.getElementById('isGpay');
    const entriesList = document.getElementById('entriesList');
    const currentDateLabel = document.getElementById('currentDateLabel');
    const selectDate = document.getElementById('selectDate');
    const totalInEl = document.getElementById('totalIn');
    const totalOutEl = document.getElementById('totalOut');
    const totalGpayEl = document.getElementById('totalGpay');
    const netBalEl = document.getElementById('netBal');
    const reloadBtn = document.getElementById('reloadBtn');
    const exportCSV = document.getElementById('exportCSV');
    const clearDay = document.getElementById('clearDay');
    
    const overlay = document.getElementById('alertOverlay');
    const obForm = $('#obForm')
    const obCard = $('#obCard');
    const liquidCard = $('#liquidCard')
    const liquidMoneyForm = $('#liquidMoneyForm')
    let globalDate // for load for date = change thisndate value too
    const VERSION_CODE = 'v2.9.0'
    var important // for show overlay type
    const confirmBtn = document.getElementById('confirmBtn');
    const cancelBtn = document.getElementById('cancelBtn');
    var globalIn =0 // for get total amount for ever
    const progressBar = document.querySelector('.loader .progress .bar')
    const oldTotalStaffCount = Number(localStorage.getItem('CASHBOOK_TOTAL_STAFF')) || 0;
    const staff_container = $('#staff_container')
    const loading_text = $('#loading_text')
    const version = localStorage.getItem('version_code');
    const reminderCache = {};
    const isOwner = localStorage.getItem('CASHBOOK_ROLL') === 'owner';
    const positive = $('#positive');
    const negative = $('#negative');
    const feedbackContainer = $('#feedbackContainer')
    
    const FEEDBACK_KEY = 'feedback.profilePage.voted';
    const SETTINGS_KEY = 'app_settings';

    const defaultSettings = {
      suggestion: true,
      vibration: true,
      specialDayEffects: true,
      autoSetDailyGoal:false,
      enableAI:true,
      editAlerts: false,
    };
    
    const addOpeningBalanceBtn = `<span class="add-ob-button" id='addObBtn'>Add OB</span>`
    // ------------------------ CONFIG ------------------------
    const firebaseConfig = {
    apiKey: "AIzaSyCOqgE6IiCyvsZ0BCuCeuTdfRYZEXf7yJs",
    authDomain: "recat-auth-test.firebaseapp.com",
    projectId: "recat-auth-test",
    storageBucket: "recat-auth-test.firebasestorage.app",
    messagingSenderId: "974600242853",
    appId: "1:974600242853:web:1bce6de6e6bb4512342f4c"
  };
    // ------------------------ END CONFIG --------------------

// Public Web Push certificate for the Cashbook Firebase project (recat-auth-test).
// Firebase console -> Project settings -> Cloud Messaging -> Web Push certificates.
// This key is public by design and safe to commit. While it is empty the edit
// alert toggle explains that push is not configured yet; nothing else changes.
const CASHBOOK_PUSH_VAPID_KEY = 'BMJBxXZdIuQE-FyXpMOwdOhrYQttBcAbX8x8qk_obsArwWsBMhZsoYLLguZvII66OpQbAEasuv2AhidzbnSQWnE';
const CASHBOOK_MESSAGING_SDK_URL =
  'https://www.gstatic.com/firebasejs/9.22.2/firebase-messaging-compat.js';



$('#app_version_ele').textContent=VERSION_CODE
$('#splash_version_text').textContent=`• ${VERSION_CODE}`

// ── Theme toggle ──────────────────────────────────────────────


const applyTheme = (theme)=> {
const lightBtn = document.getElementById('theme_light');
const darkBtn = document.getElementById('theme_dark');
    if (theme === 'dark') {
      document.body.classList.add('dark');
      darkBtn.checked  = true;
      lightBtn.checked = false;
    } else {
      document.body.classList.remove('dark');
      lightBtn.checked = true;
      darkBtn.checked  = false;
    }
    localStorage.setItem('theme', theme);
  }
(function () {
  const lightBtn       = document.getElementById('theme_light');
  const lightBtnParent = document.getElementById('for_theme_light');
  const darkBtn        = document.getElementById('theme_dark');
  const darkBtnParent  = document.getElementById('for_theme_dark');

  // Apply saved theme on load
  const saved = localStorage.getItem('theme') || 'light';
  applyTheme(saved);

  // Listeners for radio buttons
  lightBtn.addEventListener('change', () => applyTheme('light'));
  darkBtn.addEventListener('change',  () => applyTheme('dark'));

  // Listeners for parent elements (Triggers theme change on parent click)
  if (lightBtnParent) lightBtnParent.addEventListener('click', () => applyTheme('light'));
  if (darkBtnParent)  darkBtnParent.addEventListener('click',  () => applyTheme('dark'));

  
})();




$('#fullname_profile').textContent=fullname || '';
// helper function 

function getTime() {
  const now = new Date();
  return now.toLocaleTimeString();
}
function isoDate(d){
      const y=d.getFullYear();const m=String(d.getMonth()+1).padStart(2,'0');const day=String(d.getDate()).padStart(2,'0');return `${y}-${m}-${day}`;
    }
function formatDT(ts){ const d=new Date(ts); return `${d.toLocaleString()}`; }


// functions

const handleInvalidAuthState = ()=>{
  localStorage.removeItem('CASHBOOK_USER_NAME')
  localStorage.removeItem('CASHBOOK_FULLNAME')
  // showToast('Session Timeout : 401');
  authView.style.display = 'block';
  mainView.style.display = 'none';
  if($('.dboard'))$('.dboard').style.display='none';
  userArea.innerHTML = '';
  document.querySelector('.loader').classList.add('off')
  
  return;
}

/**
  * @param {object} user check user status on db and take access.
**/
const handleStaffAccessControl = (user) =>{
  if(!user.signupInfo.fullname) throw new Error('fullname not found in signup info, please contact the developer')
  const isOwner = fullname.trim().toLowerCase() === user.signupInfo.fullname.trim().toLowerCase();
  if (!isOwner) {
  
  const staffUser = user.staff?.[fullname] ?? null;
    if (!staffUser) {
      auth.signOut()
      localStorage.clear()
      showTopToast('User not found', 'error');
      return;
    }
    if (!staffUser.status) {
      showOverlay({
        title: `Welcome, ${fullname}`,
        desc: `
      Your access is pending approval from the shop owner.
      You’ll be able to use the app once it’s approved.
      `
      });
      
      document.body.classList.add('ui-locked')
    }
    if (staffUser.status == 'removed') {
      auth.signOut()
      localStorage.clear()
      showTopToast('Account no longer has access.', 'error');
      return;
    }
    
    if (staffUser.status == 'logout') {
      auth.signOut()
      // localStorage.clear()
      // document.body.classList.add('ui-locked');
      
      showTopToast('You were signed out. Please log in again.','warning');
      authView.style.display = 'block';
     mainView.style.display = 'none';
      const userRef = db.ref(`/users/${username}`);
      (async () => await userRef.child(`staff/${staffUser.fullname}`).update({
        status: 'active'
      }))()
      return;
    }
  }
}

const detectNewStaffAndNotifyOwner=(totalStaff)=>
{
  if(oldTotalStaffCount < totalStaff && localStorage.getItem('CASHBOOK_ROLL')!=='staff'){
  
      if($('summary'))$('summary').classList.add('new');
      (async () => {
        
      const userConfirmed = await askUserPermission({
          title: `New staff detected.`,
          desc: `A new staff member is waiting for your approval. Open settings and 
    Approve to allow access, or manage later from Settings.
      `,
          icon: ` 
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="#FFD54F" class="size-6">
      <path stroke-linecap="round" stroke-linejoin="round" d="M18 7.5v3m0 0v3m0-3h3m-3 0h-3m-2.25-4.125a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0ZM3 19.235v-.11a6.375 6.375 0 0 1 12.75 0v.109A12.318 12.318 0 0 1 9.374 21c-2.331 0-4.512-.645-6.374-1.766Z" />
            </svg>
    
          `,
          btnColor: '#FFD54F', // blue red#FFD54F
        });
        
        if (!userConfirmed) return;
        localStorage.setItem('CASHBOOK_TOTAL_STAFF', totalStaff)
      })()
  }
}
const renderStaffList = (staffList) =>{
  staff_container.innerHTML=''
  staffList.forEach(staff =>addStaffToUI(staff));
}
const addStaffToUI = (staff)=>{
  if(!isOwner) {
    staff_container.classList.add('hidden');
    $('#staff_container_title').classList.add('hidden')
//     staff_container.innerHTML=`<p class="muted" style="display: flex; align-items: center; justify-content: center; padding: 0.5rem;">This section is available only to the shop owner.
// If you need changes, please contact the owner.</p>`;
return
  };
  const userRef = db.ref(`/users/${username}`);
  const li = document.createElement('li')
  li.setAttribute('data-key', staff.fullname)
  li.classList.add('staff-item')
li.innerHTML = `
  
  
        <div class="left">
          <p class='name'>${staff.fullname}</p>
          <div>
          <p class="muted status status-${staff.status || 'new'} text">${staff.status||'new'}</p>
          <p class='muted'>${staff.date}</p>
          </div>
        </div>
        
        <div class="icons">
          
          
          <span class="logout">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" class="size-6">
  <path stroke-linecap="round" stroke-linejoin="round" d="M8.25 9V5.25A2.25 2.25 0 0 1 10.5 3h6a2.25 2.25 0 0 1 2.25 2.25v13.5A2.25 2.25 0 0 1 16.5 21h-6a2.25 2.25 0 0 1-2.25-2.25V15m-3 0-3-3m0 0 3-3m-3 3H15" />
</svg>

          </span>
          <span class="remove">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" class="size-6">
  <path stroke-linecap="round" stroke-linejoin="round" d="M15 12H9m12 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
</svg>
          </span>
          
          <span class='approve'>
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" class="size-6">
  <path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12c0 1.268-.63 2.39-1.593 3.068a3.745 3.745 0 0 1-1.043 3.296 3.745 3.745 0 0 1-3.296 1.043A3.745 3.745 0 0 1 12 21c-1.268 0-2.39-.63-3.068-1.593a3.746 3.746 0 0 1-3.296-1.043 3.745 3.745 0 0 1-1.043-3.296A3.745 3.745 0 0 1 3 12c0-1.268.63-2.39 1.593-3.068a3.745 3.745 0 0 1 1.043-3.296 3.746 3.746 0 0 1 3.296-1.043A3.746 3.746 0 0 1 12 3c1.268 0 2.39.63 3.068 1.593a3.746 3.746 0 0 1 3.296 1.043 3.746 3.746 0 0 1 1.043 3.296A3.745 3.745 0 0 1 21 12Z" />
</svg>
</span>
        </div>
      
      `
staff_container.appendChild(li)

const removeBtn = li.querySelector('.remove')
const logoutBtn = li.querySelector('.logout')
const approveBtn = li.querySelector('.approve')

logoutBtn.addEventListener('click', async () => {
  
  const userConfirmed = await askUserPermission({
    title: `Sign Out ${staff.fullname}?`,
    desc: `This will sign the staff out from the app. They can log in again anytime using their account.`,
    icon: ` 
        <svg style='width: 60px' xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="#FFD54F" class="size-6">
  <path stroke-linecap="round" stroke-linejoin="round" d="M8.25 9V5.25A2.25 2.25 0 0 1 10.5 3h6a2.25 2.25 0 0 1 2.25 2.25v13.5A2.25 2.25 0 0 1 16.5 21h-6a2.25 2.25 0 0 1-2.25-2.25V15m-3 0-3-3m0 0 3-3m-3 3H15" />
</svg>
      `,
    btnColor: '#FFD54F', //'#F44336', // red#FFD54F
  });
  
  if (!userConfirmed) return;
  
  await userRef.child(`staff/${staff.fullname}`).update({
    status: 'logout'
  });
  
  const statusEl = li.querySelector('.text');
  statusEl.textContent = 'logout';
  statusEl.className = 'muted status-logout text';
})
removeBtn.addEventListener('click', async () => {
  
  const userConfirmed = await askUserPermission({
    title: `Remove ${staff.fullname} permanently?`,
    desc: `This will permanently remove the staff from your shop.
They will no longer be able to log in or access the app.`,
    icon: ` 
        <svg xmlns="http://www.w3.org/2000/svg" class="icon-svg" viewBox="0 0 20 20" fill="red">
             <path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clip-rule="evenodd" />
        </svg>
      `,
    btnColor: '#F44336',
  });
  
  if (!userConfirmed) return;
  
  
  await userRef.child(`staff/${staff.fullname}`).update({
    status: 'removed'
  });
  
  const statusEl = li.querySelector('.text');
  statusEl.textContent = 'removed';
  statusEl.className = 'muted status-removed text';
})

approveBtn.addEventListener('click', async () => {
  
  const userConfirmed = await askUserPermission({
    title: `Approve new staf ( ${staff.fullname})?`,
    desc: `${staff.fullname} wants to join your shop.
Once approved, they can log in and access the app.`,
    icon: ` 
                  <svg style='width: 60px' xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="#0ECF36" class="size-6">
  <path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12c0 1.268-.63 2.39-1.593 3.068a3.745 3.745 0 0 1-1.043 3.296 3.745 3.745 0 0 1-3.296 1.043A3.745 3.745 0 0 1 12 21c-1.268 0-2.39-.63-3.068-1.593a3.746 3.746 0 0 1-3.296-1.043 3.745 3.745 0 0 1-1.043-3.296A3.745 3.745 0 0 1 3 12c0-1.268.63-2.39 1.593-3.068a3.745 3.745 0 0 1 1.043-3.296 3.746 3.746 0 0 1 3.296-1.043A3.746 3.746 0 0 1 12 3c1.268 0 2.39.63 3.068 1.593a3.746 3.746 0 0 1 3.296 1.043 3.746 3.746 0 0 1 1.043 3.296A3.745 3.745 0 0 1 21 12Z" />
</svg>
      `,
    btnColor: '#0BA2FF', //'#F44336', // red#FFD54F
  });
  
  if (!userConfirmed) return;
  
  await userRef.child(`staff/${staff.fullname}`).update({
    status: 'active'
  });
  
  const statusEl = li.querySelector('.text');
  statusEl.textContent = 'active';
  statusEl.className = 'muted status-active text';
})
}


function showOverlay(info={}){
        
        let{
          title = '',
          desc = '',
          icon = null,
          btnColor='#0BA2FF',
          important=false
        } = info
        const iconEl = document.getElementById('overlayAlertIcon');
        important=info.important||false
        
        iconEl.innerHTML=info.icon || `
        <svg xmlns="http://www.w3.org/2000/svg" width="50" height="50" 
     viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 2a10 10 0 1 0 .001 20.001A10 10 0 0 0 12 2Zm0 4a1 1 0 0 1 1 1v6a1 1 0 1 1-2 0V7a1 1 0 0 1 1-1Zm0 10.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Z"/>
      </svg>
`

        $('#alertTitle').textContent=info.title
        $('#alertMessage').innerHTML=info.desc
        
        confirmBtn.style.background=`${info.btnColor
                      ?info.btnColor
                      : '#0BA2FF'
        };`
        
            overlay.classList.add('visible');
            
            // Add event listener to close when clicking outside the card
            // We use setTimeout to ensure the click listener isn't immediately triggered 
            // by the same click that opened the alert.
            setTimeout(() => {
              overlay.onclick=(e)=>handleOverlayClick(e);
            }, 50); 
        }
function hideOverlay() {
            // Remove visibility class
            overlay.classList.remove('visible');
            
            // Remove event listener
            overlay.removeEventListener('click', handleOverlayClick);
            important = false;
        }
function handleOverlayClick(event) {
            // Check if the click happened directly on the overlay element
            if (event.target === overlay) {
                console.log("Overlay background clicked. Closing alert.");
              !important? hideOverlay():'';
            }
        }
confirmBtn.addEventListener('click', function() {
  // Placeholder action: Log and hide
  console.log("User confirmed the action. Proceeding with transaction.");
  !important ? hideOverlay() : '';
});
cancelBtn.addEventListener('click', function() {
  // Placeholder action: Log and hide
  console.log("User cancelled the action.");
  !important ? hideOverlay() : '';
});


function renderType(type, data) {
  entriesList.innerHTML = '';

  const group = data[type] || {};
  const rows = Object.keys(group).map(key => ({
    ...group[key],
    _key: key,
    _type: type
  }));

  if (rows.length === 0) {
    entriesList.innerHTML = `<div class="small muted">No ${type} entries.</div>`;
    return;
  }

  // Sort by time (latest first)
  rows.sort((a, b) => b.ts - a.ts);
  rows.forEach(r => {
    const el = document.createElement('div');
    el.className = `entry ${type} ${r.gpay ? 'gp' : ''} ${ r.name.trim().toLowerCase()==='opening balance'?' ob':''}`;

    el.innerHTML = `
      <div class="meta">
        <div><strong>${type.toUpperCase()} — ${r.name}</strong></div>
        <div class="small">${formatDT(r.ts)} • ${r.userEmail || ''} <br> ${r.staffName || ''} ${r.writer ? ` : ${r.writer} (${r.role ||'_'})` : ` (${r.role||'_'})`}<br> ${r.deletedBy ? `${r.deletedBy} Deleted This Transaction` : ''}</div>
      </div>
      <div style="text-align:right">
        <div><strong>₹${Number(r.amount).toLocaleString()}</strong></div>
        <div><strong class='gpay'>₹${Number(r.gpay || 0).toLocaleString()}</strong></div>
        <div class="actions gpay">
          ${r.gpay ? '<span><i class="fa-brands fa-google-pay"></i></span>' : ''} 
          <button data-key='${r._key}' class='deleteBtn'>Delete</button>
        </div>
      </div>
    `;

    entriesList.appendChild(el);
  })}
  
  const getAuthInput = () =>{
  // Read fields based on active auth mode
  const isLogin = authMode === 'login';
  const fullnameEl = isLogin ? document.getElementById('fullname_login') : document.getElementById('fullname');
  const usernameEl = isLogin ? document.getElementById('username_login') : document.getElementById('username');
  return {
    email: emailInput.value.trim(),
    password: passInput.value.trim(),
    username: (usernameEl?.value || '').trim().toLowerCase(),
    fullname: (fullnameEl?.value || '').trim(),
  }
}
  const validateAuthInput = ({ email, username, fullname, password }) => {
  if (!email) {
    showToast('Enter your email', '#FFC107');
    return false;
  }
  if (!password) {
    showToast('Enter your password', '#FFC107');
    return false;
  }
  if (password.length < 6) {
    showToast('Password must be at least 6 characters', '#FFC107');
    return false;
  }
  if (!username) {
    showToast('Enter shop username', '#FFC107');
    return false;
  }
  if (authMode === 'signup' && !fullname) {
    showToast('Enter your full name', '#FFC107');
    return false;
  }
  return true;
}
  const getUser = async(username)=>{
  const userRef = db.ref(`/users/${username}`);
  const snap = await userRef.get();
  return snap.exists() ? snap.val() : null;
}
  // ── Authorization: shop membership ──────────────────────────────
  // Firebase Auth answers "who is this person". It does NOT answer "which
  // shop may they open". Until this existed, any valid account in the
  // project could open any shop just by typing its username.
  //
  // Phase 1 (now): RECORD the uid -> shop mapping and LOG mismatches, but
  // still let everyone in, so no live shop can be locked out on day one.
  // Phase 2 (later): flip ENFORCE_MEMBERSHIP to true to start denying.
  const ENFORCE_MEMBERSHIP = false;

  const normStr = (v) => (v || '').trim().toLowerCase();

  // Records uid + outcome only. Deliberately no email, password or token.
  const logAuthAttempt = (shop, uid, outcome) => {
    // Fire and forget, and swallow both a sync throw and a rejected write:
    // auditing must never be able to fail a real login.
    try {
      const w = db.ref(`/authAudit/${shop}`).push({
        uid: uid || 'unknown',
        outcome,
        at: Date.now(),
        atISO: new Date().toISOString()
      });
      if (w && typeof w.catch === 'function') w.catch(() => {});
    } catch (_) { /* ignored on purpose */ }
  };

  /**
   * Is this signed-in Firebase account allowed to open this shop?
   * Returns { outcome, membership } where outcome is one of:
   *   'member'    - uid is already in the shop's members map
   *   'claimed'   - legacy shop with no members map; this account matched the
   *                 email recorded at signup, so the mapping was created now
   *   'no-record' - legacy shop we could not safely claim (needs the audit)
   *   'mismatch'  - shop HAS a members map and this uid is not in it
   * Never throws: in Phase 1 a read failure must not break a real login.
   */
  const resolveMembership = async (shop, dbUser, user) => {
    const uid = user && user.uid;
    if (!uid) return { outcome: 'no-record', membership: null };

    let members = null;
    try {
      const snap = await db.ref(`/users/${shop}/members`).get();
      members = snap.exists() ? snap.val() : null;
    } catch (_) {
      return { outcome: 'no-record', membership: null };
    }

    if (members && members[uid]) return { outcome: 'member', membership: members[uid] };
    if (members) return { outcome: 'mismatch', membership: null };

    // Legacy shop, no members map yet. Claim it for the account whose email
    // matches the one recorded at signup. An attacker cannot forge that:
    // the address is already registered in Firebase Auth (every shop was
    // created by signupUser), and Auth refuses a duplicate password account.
    const signupEmail = normStr(dbUser && dbUser.signupInfo && dbUser.signupInfo.email);
    if (signupEmail && signupEmail === normStr(user.email)) {
      // Deliberately NO role field. Owner and staff share this one account,
      // so there is no uid-level role and the record must not pretend there
      // is - a future rule or admin tool would read it and be wrong.
      // claimedVia records provenance: a client claim is only as trustworthy
      // as the rules, so the audit can weigh it against a server backfill.
      const record = {
        fullname: (dbUser.signupInfo && dbUser.signupInfo.fullname) || dbUser.fullname || '',
        claimedAt: Date.now(),
        claimedVia: 'client-claim'
      };
      try {
        await db.ref(`/users/${shop}/members/${uid}`).set(record);
        return { outcome: 'claimed', membership: record };
      } catch (_) {
        return { outcome: 'no-record', membership: null };
      }
    }
    return { outcome: 'no-record', membership: null };
  };

  // Owner-vs-staff is a DISPLAY role, not a security boundary, and it stays
  // name-based on purpose: staff sign in with the owner's shared account, so
  // the uid cannot tell them apart. What changed is the comparison - it was
  // .includes(), meaning typing "a" matched almost any owner name and handed
  // out owner. Now it is exact, matching handleStaffAccessControl(). Both the
  // signup name and the current profile name are accepted, so tightening this
  // cannot lock out anyone who can already sign in today.
  const detectRole=(dbUser, fullname) =>{
  const typed = normStr(fullname);
  if (!typed) return 'staff';
  const signupName = normStr(dbUser && dbUser.signupInfo && dbUser.signupInfo.fullname);
  const currentName = normStr(dbUser && dbUser.fullname);
  return (typed === signupName || typed === currentName) ? 'owner' : 'staff';
}
  const loginUser= async({ email, password, username, fullname })=> {
  const dbUser = await getUser(username);
  if (!dbUser) {
    showTopToast("Shop not found. Check username or sign up.", 'error');
    return;
  }

  // Authentication: Firebase Auth handles the password. This proves WHO the
  // person is. It proves nothing about which shop they may open.
  const cred = await auth.signInWithEmailAndPassword(email, password);
  const authUser = (cred && cred.user) || auth.currentUser;

  // Authorization: does this Firebase UID actually belong to THIS shop?
  const { outcome } = await resolveMembership(username, dbUser, authUser);
  logAuthAttempt(username, authUser && authUser.uid, outcome);

  if (outcome === 'mismatch' && ENFORCE_MEMBERSHIP) {
    await auth.signOut();
    localStorage.removeItem('CASHBOOK_USER_NAME');
    localStorage.removeItem('CASHBOOK_ROLL');
    localStorage.removeItem('CASHBOOK_FULLNAME');
    showTopToast("This account doesn't have access to that shop.", 'error');
    return;
  }

  const role = detectRole(dbUser, fullname);

  await db.ref(`/users/${username}/logins/${Date.now()}_${role}_${fullname}`)
    .set(getDeviceInfo());

  if (role === 'staff') {
    await db.ref(`/users/${username}/staff/${fullname}`).update({
      fullname,
      date: new Date().toLocaleString(),
      time: getTime(),
      device: getDeviceInfo()
    });
  }

  persistSession(username, fullname, role);
  showTopToast("Sign in successful ✓");
  location.reload();
}
  const signupUser = async ({ email, password, username, fullname }) => {
  const exists = await getUser(username);
  if (exists) {
    showTopToast("Username already taken. Try another.", 'warning');
    return;
  }
  
  const cred = await auth.createUserWithEmailAndPassword(email, password);
  const newUid = cred && cred.user && cred.user.uid;

  // ⚠️ Password is NEVER stored in the database — Firebase Auth handles it
  await db.ref(`/users/${username}`).set({
    username,
    fullname,
    role: 'owner',
    signupInfo: {
      device: getDeviceInfo(),
      fullname,
      email,
    },
    // Which Firebase accounts may open this shop. New shops are born with
    // this map, so they never need the legacy claim-on-first-login path.
    members: newUid
      ? { [newUid]: { fullname, claimedAt: Date.now(), claimedVia: 'signup' } }
      : {},
    logins: {}
  });
  
  persistSession(username, fullname, 'owner');
  showTopToast("Account created ✓");
  location.reload();
}
  const persistSession = (username, fullname, role) => {
  localStorage.setItem('CASHBOOK_USER_NAME', username);
  localStorage.setItem('CASHBOOK_ROLL', role);
  localStorage.setItem('CASHBOOK_FULLNAME', fullname);
}
  async function loadRemindersForDate(dateISO){
  if(reminderCache[dateISO]){
    renderReminders(reminderCache[dateISO]);
    return;
  }

  const snap = await db
    .ref(`${username}/reminders/${dateISO}`)
    .get();

  const data = snap.val();

  if(!data){
    renderReminders({});
    return;
  }

  reminderCache[dateISO] = data;
  renderReminders(data);
}
  const askUserPermission=(info)=> {
            return new Promise((resolve) => {
              
              showOverlay(info)
                const overlay = document.getElementById('alertOverlay')
                const confirmBtn = document.getElementById('confirmBtn');
                const cancelBtn = document.getElementById('cancelBtn');

                // Cleanup function to remove listeners and hide modal
                const cleanup = () => {
                    hideOverlay()
                    confirmBtn.removeEventListener('click', handleYes);
                    cancelBtn.removeEventListener('click', handleNo);
                    overlay.removeEventListener('click', handleOverlayClick);
                };

                // Handle "Continue" click
                const handleYes = () => {
                    cleanup();
                    resolve(true); // Promise resolves with TRUE
                };

                // Handle "Cancel" click
                const handleNo = () => {
                    cleanup();
                    resolve(false); // Promise resolves with FALSE
                    showToast('Aborted by user')
                    
                      vibrate([15, 80, 15]); // short, crisp, non-annoying
                    
                };
                
                const handleOverlayClick=e =>{
                  if(e.target.id ==='alertOverlay')handleNo()
                }

                // adding e listener 
                confirmBtn.addEventListener('click', handleYes);
                cancelBtn.addEventListener('click', handleNo);
                
                overlay.addEventListener('click', handleOverlayClick);
                if(info.btnColor){
                  confirmBtn.style.background=info.btnColor
                }else{confirmBtn.style.background='#2563eb' // primary blue
                }

            });
        }
        
  const updateStaffInUI = (updatedStaff) => {
//     if(updatedStaff&&updatedStaff.fullname===fullname && updatedStaff.status!='active'){
//       auth.signOut()
// localStorage.clear()
//     }
  if (!updatedStaff || !isOwner) return;
  
  const staffEl = document.querySelector(
    `.staff-item[data-key="${updatedStaff.fullname}"]`
  );
  
  if (!staffEl) {
    console.warn('Staff element not found in UI', updatedStaff);
    return;
  }
  
  // update name
  const nameEl = staffEl.querySelector('.name');
  if (nameEl && updatedStaff.fullname) {
    nameEl.textContent = updatedStaff.fullname;
  }
  
  // update status
  const statusEl = staffEl.querySelector('p.status');
  if (statusEl) {
    statusEl.textContent = updatedStaff.status || 'active';
    
    statusEl.classList.remove('status-active', 'status-logout', 'status-suspend');
    statusEl.classList.add(`status-${updatedStaff.status || 'active'}`);
  }
};
        
        // search functions 
    const SEARCH_FIELDS = ['name', 'amount', 'gpay', 'staffName'];

    const isMatch = (item = {}, v = '') =>
      SEARCH_FIELDS.some(key =>
        String(item[key] ?? '').toLowerCase().includes(v)
      );
        
        
  
  function filterGroup(group = {}, searchValue = '') {
  const v = searchValue.toLowerCase();
  const result = {};

  if (!v) return { ...group }; // intentional behavior

  for (const [key, item] of Object.entries(group)) {
    if (isMatch(item, v)) {
      result[key] = item;
    }
  }

  return result;
}


if(!username || !fullname)handleInvalidAuthState();

    firebase.initializeApp(firebaseConfig);
    const auth = firebase.auth();
    const db = firebase.database();
    
    loading_text.textContent=`Fetching DB`
    progressBar.style.width='2%'
    


    auth.onAuthStateChanged(user => {
   if (user) {
     loading_text.textContent = username;
     $('#userEmail').textContent=user.email || '';
     progressBar.style.width = '97%'
     
     authView.style.display = 'none';
     mainView.style.display = 'block';
     
     userArea.innerHTML = `
        <details class="user-menu">
  <summary class="user-summary">
    <span class="menu_icon">
    
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2.5" stroke="currentColor" class="size-6">
  <path stroke-linecap="round" stroke-linejoin="round" d="M12 6.75a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5ZM12 12.75a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5ZM12 18.75a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5Z" />
</svg>

    </span>

    
    
  </summary>

  <div class="menu-content" style='color: #fff'>
    <div style='border-bottom: 1px solid #EFEFEF; padding: 0.5rem; padding-top: 0; display: flex; align-items:center; gap: 0.3rem' data-link='profile'>
    <div class='prof-picture-sml'>
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="#777777" class="size-6">
  <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" />
</svg>

    </div>
      <p style='color: #000; font-weight: 500; font-size: 18px; margin:0;'>${fullname}</p>
    </div>
    <button class="link hidden">Profile</button>
    
    <button class="link" style='background: rgba(11, 162, 255, 0.15);' data-link='settings'>
      <div class='flex'>
        
              <svg style='width: 20px ;min-width: 20px; color: var(--accent); font-weight: bold;' xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="size-6">
  <path stroke-linecap="round" stroke-linejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28Z" />
  <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
</svg>






Settings
      </div>



<svg style='height: 20px; color: var(--accent)' xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" class="size-6">
  <path stroke-linecap="round" stroke-linejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
</svg>


    </button>
    <button class="link danger signout" id='signOut'>
                          <svg style='width: 20px' xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="size-6">
  <path stroke-linecap="round" stroke-linejoin="round" d="M8.25 9V5.25A2.25 2.25 0 0 1 10.5 3h6a2.25 2.25 0 0 1 2.25 2.25v13.5A2.25 2.25 0 0 1 16.5 21h-6a2.25 2.25 0 0 1-2.25-2.25V15m-3 0-3-3m0 0 3-3m-3 3H15" />
</svg>
Sign out</button>
  </div>
</details>
        `
     
     document.getElementById('signOut').addEventListener('click', async () => {
       
       const userConfirmed = await askUserPermission({
         title: 'Confirm Sign Out',
         desc: 'Are you sure you want to Sign Out?',
         icon: ` 
        <svg xmlns="http://www.w3.org/2000/svg" class="icon-svg" viewBox="0 0 20 20" fill="red">
             <path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clip-rule="evenodd" />
        </svg>
      `,
         btnColor: '#F44336', // red
       });
       
       if (!userConfirmed) return;
       const roll = localStorage.getItem('CASHBOOK_ROLL');
       
       
       // work, but add later. (we need yo to set if user login back=== set status )
            if(roll && roll =='staff'){
              const userRef = db.ref(`/users/${username}`);
        (async () => await userRef.child(`staff/${fullname}`).update({
         status: 'logout'
        }))()
            }
       try { await unregisterCashbookPush(); } catch (_) {}
       auth.signOut();
       localStorage.clear()
     });
     // ── SPEED: Prefetch today's data immediately on auth confirm ──
     // Kick off the network request BEFORE any UI work below finishes
     const today = new Date();
     const todayISO = isoDate(today);
     selectDate.value = todayISO;
     // Start fetching in background instantly (don't await — parallel with UI setup)
     const _prefetchPromise = db.ref(dayRoot(todayISO)).get();
     loadForDate(todayISO, _prefetchPromise);

     // Gated on auth state: previously this ran at module load from
     // localStorage alone, so a signed-out browser holding a stale
     // CASHBOOK_USER_NAME would still render a shop.
     loadUserFromDB();

   } else {
     authView.style.display = 'block';
     mainView.style.display = 'none';
     userArea.innerHTML = '';
     setTimeout(()=>document.querySelector('.loader').classList.add('off'), 1000)
     $('.bottom-nav').classList.add('hidden')
   }
 });
 
 
    
    async function loadUserFromDB() {
  if (!username) return handleInvalidAuthState();
  
  try {
    loading_text.textContent = 'Loading user...';
    progressBar.style.width = '68%';
    setTimeout(()=>document.querySelector('.loader').classList.add('off'), 1000)
    
    const snap = await firebase
      .database()
      .ref(`/users/${username}`)
      .get();
    
    if (!snap.exists()) {
      handleInvalidAuthState();
      return;
    }
    
    loading_text.textContent = `User found ${username}`;
    progressBar.style.width = '100%';
    setTimeout(()=>document.querySelector('.loader').classList.add('off'), 1000)
    
    authView.style.display = 'none';
    mainView.style.display = 'block';
    
    const today = new Date();
    selectDate.value = isoDate(today);
    loadForDate(selectDate.value);
    
    const user = snap.val();
    handleStaffAccessControl(user);

    // Keep this device's push registration in step with the signed-in role:
    // owners refresh their token, staff never keep an owner token behind.
    initCashbookPushForSession();

    $('#dashThisMonth').click()
    // Realtime listeners are now attached range-scoped, inside the
    // dashboard Today/This Month/Load handlers (see attachRangeListeners
    // below) — the click() above triggers that on load.
  } catch (err) {
    console.error(err);
    showTopToast("Couldn't load your account. Please try again", 'error');
  }
}

// loadUserFromDB() is called from onAuthStateChanged above, once Firebase
// Auth has confirmed a signed-in user — not unconditionally at module load.
    // get user data from DB

const AppFeedBack = (text, source) => {
  // prevent double vote
  if (source === 'profile_page' && localStorage.getItem(FEEDBACK_KEY)) return;
  

  firebase.database()
    .ref(`/feedback/users/${username}/cashbook/${source}`)
    .push({
      fullname,
      text, // positive | negative
      source,
      createdAt: Date.now(),
      createdAtISO: new Date().toISOString()
    });

  // mark as voted (one time)
  localStorage.setItem(FEEDBACK_KEY, 'true');
  checkUserClickFeedback()
  showToast('Thanks for your feedback');
  if (source === 'day_end_page') {
  $('#feedbackInput').value = ''
}
};

positive.onclick = () => {
  AppFeedBack('positive' , 'profile_page');
}
negative.onclick = () => {
  AppFeedBack('negative', 'profile_page');
}
$('#sendFdBackBtn').onclick=()=>{
  const feedbackInput = $('#feedbackInput')
  const feedbackText = feedbackInput.value.trim();
  if(!feedbackText) return showTopToast('Please enter your feedback!', 'error');
  AppFeedBack(feedbackText, 'day_end_page')
}


const checkUserClickFeedback = ()=>{
  if (localStorage.getItem(FEEDBACK_KEY)) feedbackContainer.classList.add('hidden');
}
checkUserClickFeedback()


    
   
  const logSettingsChange = (oldSet, newSet) => {
  const changes = {};

  Object.keys(newSet).forEach(key => {
    if (oldSet[key] !== newSet[key]) {
      changes[key] = {
        from: oldSet[key],
        to: newSet[key]
      };
    }
  });

  if (!Object.keys(changes).length) return;

  firebase.database()
    .ref(`/auditLogs/users/${username}/settings`)
    .push({
      fullname,
      changed: changes,
      fullSettings: newSet,
      changedAt: Date.now(),
      changedAtISO: new Date().toISOString()
    });
};

  const loadSettings = () => {
  const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY));
  const settings = { ...defaultSettings, ...saved };

  document.querySelector('#suggestion').checked = settings.suggestion;
  document.querySelector('#vibration').checked = settings.vibration;
  document.querySelector('#specialDay').checked = settings.specialDayEffects;
  document.querySelector('#autoGoal').checked = settings.autoSetDailyGoal;
  const aiToggle = document.querySelector('#enableAI');
  if (aiToggle) aiToggle.checked = !!settings.enableAI;
  const keyInput = document.querySelector('#geminiKey');
  if (keyInput) keyInput.value = localStorage.getItem('CASHBOOK_GEMINI_KEY') || '';
  const groqInput = document.querySelector('#groqKey');
  if (groqInput) groqInput.value = localStorage.getItem('CASHBOOK_GROQ_KEY') || '';

  return settings;
};

let appSettings = loadSettings();
let prevSettings = { ...appSettings }; 

syncEditAlertsUI();

const saveSettings = () => {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(appSettings));
  logSettingsChange(prevSettings, appSettings);
  prevSettings = { ...appSettings };
};



document.querySelector('#vibration').addEventListener('change', e => {
  appSettings.vibration = e.target.checked;
  saveSettings();
});

document.querySelector('#enableAI')?.addEventListener('change', e => {
  appSettings.enableAI = e.target.checked;
  saveSettings();
  if (typeof updateAiNavVisibility === 'function') updateAiNavVisibility();
});

document.querySelector('#geminiKey')?.addEventListener('change', e => {
  const v = e.target.value.trim();
  if (v) localStorage.setItem('CASHBOOK_GEMINI_KEY', v);
  else localStorage.removeItem('CASHBOOK_GEMINI_KEY');
  if (typeof updateAiNavVisibility === 'function') updateAiNavVisibility();
});

document.querySelector('#groqKey')?.addEventListener('change', e => {
  const v = e.target.value.trim();
  if (v) localStorage.setItem('CASHBOOK_GROQ_KEY', v);
  else localStorage.removeItem('CASHBOOK_GROQ_KEY');
});

document.querySelector('#suggestion').addEventListener('change', e => {
  appSettings.suggestion = e.target.checked;
  saveSettings();
  
  if (!appSettings.suggestion) {
    incomeInput.classList.remove('focus');
    suggestionBox.innerHTML = '';
  }
});

$('#specialDay').onclick=(e)=>{
  appSettings.specialDayEffects = e.target.checked;
  saveSettings()
}
document.querySelector('#autoGoal').onclick=(e)=>{
  appSettings.autoSetDailyGoal = e.target.checked;
  saveSettings()
}

document.querySelector('#editAlerts')?.addEventListener('change', async (e) => {
  const toggle = e.target;
  const wantOn = toggle.checked;

  if (!isOwner) {
    toggle.checked = false;
    showTopToast('Only the shop owner can enable edit alerts.', 'warning');
    return;
  }

  if (!wantOn) {
    appSettings.editAlerts = false;
    saveSettings();
    await unregisterCashbookPush();
    syncEditAlertsUI();
    showTopToast('Staff edit alerts turned off on this device.', 'info');
    return;
  }

  if (!CASHBOOK_PUSH_VAPID_KEY) {
    toggle.checked = false;
    showTopToast('Push notifications are not configured yet.', 'warning');
    return;
  }
  if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    toggle.checked = false;
    showTopToast('This browser does not support push notifications.', 'error');
    return;
  }
  if (Notification.permission === 'denied') {
    toggle.checked = false;
    showTopToast('Notifications are blocked. Allow them in browser settings and try again.', 'warning');
    return;
  }

  toggle.disabled = true;
  const result = await registerCashbookPush({ requestPermission: true });
  toggle.disabled = false;

  if (result !== 'ok') {
    toggle.checked = false;
    appSettings.editAlerts = false;
    saveSettings();
    const msg = result === 'not-granted'
      ? 'Notification permission was not allowed.'
      : result === 'unsupported'
        ? 'This browser cannot deliver background notifications.'
        : 'Could not enable push notifications. Please try again.';
    showTopToast(msg, 'warning');
    syncEditAlertsUI();
    return;
  }

  appSettings.editAlerts = true;
  saveSettings();
  syncEditAlertsUI();
  showTopToast('Edit alerts on — this device will notify you when staff edits entries.', 'info');
});

const vibrate = (pattern = 50) => {
  if (!appSettings.vibration) return;
  if (!('vibrate' in navigator)) return;

  navigator.vibrate(pattern);
};
  
  
  let staffInitialLoadDone = false;
  const staffRef = firebase.database().ref(`/users/${username}/staff`);
  staffRef.once('value', snap => {
  if (!snap.exists()) {
    renderStaffList([]);
    return;
  }
  
  const staffList = Object.values(snap.val());
  const staffCount = staffList.length
  detectNewStaffAndNotifyOwner(staffCount);
  renderStaffList(staffList);
  staffInitialLoadDone = true
});
  
  staffRef.on('child_added', snap => {
  if (!staffInitialLoadDone || !isOwner) return; // ❌ ignore initial data

  const staff = snap.val();

  addStaffToUI(staff);

  oldTotalStaffCount
  const newCount = oldTotalStaffCount + 1;

  localStorage.setItem('CASHBOOK_TOTAL_STAFF', newCount);

  showOverlay({title:`New staff Request: ${staff.fullname}`, desc:`Approve only If you know
  <p>Click <a href='#settings'>Here</a> to Open Settings.</p>
  `});

  if ($('summary')) $('summary').classList.add('new');
});


staffRef.on('child_changed', snap => {
  const updatedStaff = snap.val();

  updateStaffInUI(updatedStaff);
});
  
  
  
  
  
    // Authentication mode (login | signup)
let authMode = 'login';

const switchAuthMode = (mode) => {
  authMode = mode;
  const isLogin = mode === 'login';

  // Update tabs
  document.getElementById('tabLogin').classList.toggle('active', isLogin);
  document.getElementById('tabSignup').classList.toggle('active', !isLogin);

  // Show/hide field blocks
  document.getElementById('signupOnlyFields').classList.toggle('hidden', isLogin);
  document.getElementById('loginOnlyFields').classList.toggle('hidden', !isLogin);

  // Button label
  signInBtn.textContent = isLogin ? 'Sign In' : 'Create Account';

  // Forgot password only makes sense in login mode
  document.getElementById('forgotPasswordBtn').classList.toggle('hidden', !isLogin);
};

document.getElementById('tabLogin').addEventListener('click', () => switchAuthMode('login'));
document.getElementById('tabSignup').addEventListener('click', () => switchAuthMode('signup'));

// Forgot Password
document.getElementById('forgotPasswordBtn').addEventListener('click', async () => {
  const email = emailInput.value.trim();
  if (!email) {
    showToast('Enter your email first', '#FFC107');
    emailInput.focus();
    return;
  }
  try {
    await auth.sendPasswordResetEmail(email);
    showOverlay({
      title: '📧 Reset Email Sent',
      desc: `A password reset link was sent to <strong>${email}</strong>.<br><br>
      ⚠️ <strong>Don't see it? Check your Spam / Junk folder</strong> — Gmail sometimes sends reset emails there.<br><br>
      The link expires in 1 hour.`,
      icon: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="#0BA2FF" style="width:60px">
        <path stroke-linecap="round" stroke-linejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 0 1-2.25 2.25h-15a2.25 2.25 0 0 1-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25m19.5 0v.243a2.25 2.25 0 0 1-1.07 1.916l-7.5 4.615a2.25 2.25 0 0 1-2.36 0L3.32 8.91a2.25 2.25 0 0 1-1.07-1.916V6.75" />
      </svg>`,
    });
  } catch (e) {
    const msg = e.code === 'auth/user-not-found'
      ? 'No account found with this email.'
      : e.code === 'auth/invalid-email'
        ? 'Invalid email address.'
        : 'Failed to send reset email. Try again.';
    showTopToast(msg, 'error');
  }
});

// Firebase auth error messages
function getFirebaseAuthError(code) {
  const map = {
    'auth/wrong-password'        : 'Wrong password. Try again.',
    'auth/invalid-credential'    : 'Wrong email or password.',
    'auth/user-not-found'        : 'No account found with this email.',
    'auth/invalid-email'         : 'Invalid email address.',
    'auth/too-many-requests'     : 'Too many attempts. Try again later.',
    'auth/email-already-in-use'  : 'Email already registered. Try signing in.',
    'auth/weak-password'         : 'Password too weak. Use at least 6 characters.',
    'auth/network-request-failed': 'Network error. Check your connection.',
  };
  return map[code] || 'Something went wrong. Please try again.';
}

    // Sign In / Sign Up button
signInBtn.addEventListener('click', async () => {
  const input = getAuthInput();
  if (!validateAuthInput(input)) return;

  signInBtn.disabled = true;
  signInBtn.textContent = authMode === 'login' ? 'Signing in…' : 'Creating account…';
  $('.loader')?.classList.remove('off');

  try {
    if (authMode === 'login') {
      await loginUser(input);
    } else {
      await signupUser(input);
    }
  } catch (e) {
    showTopToast(getFirebaseAuthError(e.code), 'error');
    vibrate([15, 80, 15]);
  } finally {
    signInBtn.disabled = false;
    signInBtn.textContent = authMode === 'login' ? 'Sign In' : 'Create Account';
    $('.loader')?.classList.add('off');
  }
});

// for search
function filterData(data, searchValue) {
  return {
    in: filterGroup(data.in, searchValue),
    out: filterGroup(data.out, searchValue)
  };
}

// Restartable tap animation for the ALL / IN / OUT / Trash filter chips.
function animateFilterChip(el) {
  if (!el) return;
  el.classList.remove('chip-animate');
  void el.offsetWidth; // force reflow so repeated taps replay the animation
  el.classList.add('chip-animate');
  clearTimeout(el._chipAnimTimer);
  el._chipAnimTimer = setTimeout(() => {
    el.classList.remove('chip-animate');
    delete el._chipAnimTimer;
  }, 650);
}


    // Key path per day
    function dayRoot(dateISO){ return `${username}/${dateISO}`; }
    // Load all entries for date
    let currentDate = null;
    
    // ── loadForDate: accepts optional prefetchPromise to skip redundant fetch ──
    async function loadForDate(dateISO, prefetchPromise = null){
      if (!username || !fullname) handleInvalidAuthState();
      globalDate = dateISO
      currentDate = dateISO;
      currentDateLabel.textContent = dateISO;
      renderYesterdayTotal(dateISO);

      // ── SPEED: Show cached data instantly (zero network wait) ──
      const cached = _loadFromCache(dateISO);
      if (cached) {
        renderEntries(cached);
        renderLiquid(cached.liquid);
        // Still fetch fresh in background to catch any new entries
      } else {
        entriesList.innerHTML = '<div class="small muted">Loading…</div>';
      }

      const rootRef = db.ref(dayRoot(dateISO));
      const snapshot = await (prefetchPromise || rootRef.get());
      const data = snapshot.val() || {};

      // ── SPEED: Only re-render if data differs from cache ──
      const cachedStr = cached ? JSON.stringify(cached) : null;
      const freshStr  = JSON.stringify(data);
      if (freshStr !== cachedStr) {
        renderEntries(data);
        renderLiquid(data.liquid);
      }

      // Save to cache (memory + localStorage)
      _saveToCache(dateISO, data);

      // ── SPEED: Prefetch adjacent dates in background (zero-cost) ──
      // When user taps prev/next day, data is already cached
      runWhenIdle(() => {
        const d = new Date(dateISO);
        const prev = new Date(d); prev.setDate(d.getDate() - 1);
        const next = new Date(d); next.setDate(d.getDate() + 1);
        [isoDate(prev), isoDate(next)].forEach(adj => {
          if (!_memCache[adj]) {
            db.ref(dayRoot(adj)).get().then(s => {
              if (s.exists()) _saveToCache(adj, s.val());
            }).catch(() => {});
          }
        });
      }, { timeout: 2000 });

      renderEntries(data);
      renderLiquid(data.liquid)
      const buttons = document.querySelectorAll('#in, #out, #all, #bin');

buttons.forEach(btn => {
  btn.onclick = async (e) => {
    
  vibrate(10); // short, crisp, non-annoying

    const clicked = e.currentTarget || e.target.closest('#in, #out, #all, #bin');
    if (!clicked) return;

    buttons.forEach(b => b.classList.remove("active"));
    clicked.classList.add("active");
    animateFilterChip(clicked);
document.querySelector('#today_summery_card').style.display='block'
    if (clicked.id === 'in') renderType('in', data);
    if (clicked.id === 'out') renderType('out', data);
    if (clicked.id === 'all') renderEntries(data);
    if (clicked.id === 'bin') {
      
      function dayRoot(dateISO){ return `${username}/recycleBin/${dateISO}`; }
      
      currentDate = dateISO;
      
      currentDateLabel.textContent = dateISO;
      entriesList.innerHTML = '<div class="small muted">Loading...</div>';
      
      const rootRef = db.ref(dayRoot(dateISO));
      const snapshot = await rootRef.get();
      const data = snapshot.val() ||{};
      if(!data)throw new Error('Db is Empty')
      renderEntries(data);
      document.querySelector('#today_summery_card').style.display='none'
    }

  };
});





// SEARCH 🔍 🔎 
const search = $('#search');
const parrent = $('#parrent');
//const entriesList = $('#entriesList');
const dboard = $('.dboard');

// Create a clone for search results
const entriesListClone = entriesList.cloneNode(true);
entriesListClone.id = 'entriesListSearch';
search.parentElement.appendChild(entriesListClone);
entriesListClone.style.display = 'none';

let scrollTimer;
let isSearchActive = false;

// Update search input to track state
search.oninput = e => {
  window.scrollTo({
  top: 0,
  behavior: 'smooth' // Remove this line if you want an instant jump
});
  if(!fullname)return;
  const value = e.target.value.trim();
  isSearchActive = !!value;

  if (!value) {
    dboard.classList.remove('hidden');
    //entriesList.style.display = 'block';
    entriesListClone.style.display = 'none';
    renderEntries(data);
    return;
  }

  dboard.classList.add('hidden');
  //entriesList.style.display = 'none';
  entriesListClone.style.display = 'block';
  
  const filtered = filterData(data, value);
  renderEntries(filtered, entriesListClone);
  setSummaryHeading(`Matching \u201c${value}\u201d`);
};

window.onscroll = () => {
  // Only hide search results if they're active
  if (!isSearchActive) return;
  
  clearTimeout(scrollTimer);
  scrollTimer = setTimeout(() => {
    if (entriesListClone.style.display !== 'none') {
      entriesListClone.style.display = 'none';
     // entriesList.style.display = 'block';
      dboard.classList.remove('hidden');
      isSearchActive = false;
      search.value = ''; // Optional: clear search input
    }
  }, 100);
};  

  


//const buttons = document.querySelectorAll('#in, #out, #all, #bin');

      buttons.forEach(btn => {
        btn.classList.remove("active");
      });
      
      document.querySelector('#all').classList.add("active");

    }



// render liquid money 
// Always writes the label. It used to bail out when a day had no counted
// value, leaving the PREVIOUS day's figure on screen - so yesterday's cash
// showed as today's. "Not counted" and "zero" are different answers, so an
// absent value renders as a dash, never 0.
function renderLiquid(liquid) {
  const el = $('#liquidMoneyLabel');
  if (!el) return;
  if (!liquid || liquid.amount == null) {
    $('#liqMonyContainer').classList.add('hidden');
    el.textContent = '\u2014'; 
    return;
    }
    $('#liqMonyContainer').classList.remove('hidden')
  el.textContent = `\u20b9${(Number(liquid.amount) || 0).toLocaleString()}`;
}



// Yesterday's total IN (excluding Opening Balance) for the header badge
async function renderYesterdayTotal(dateISO) {
  const el = $('.amount-yd');
  if (!el || !dateISO || !username) return;

  const d = new Date(dateISO);
  d.setDate(d.getDate() - 1);
  const yesterdayISO = isoDate(d);

  const formatTotal = (data) => {
    let totalIn = 0;
    Object.values(data?.in || {}).forEach((r) => {
      if (String(r?.name || '').trim().toLowerCase() === 'opening balance') return;
      totalIn += Number(r?.amount || 0) + Number(r?.gpay || 0);
    });
    return totalIn > 0 ? `₹ ${totalIn.toLocaleString()}` : '₹0.00';
  };

  const cached = _loadFromCache(yesterdayISO);
  if (cached) el.textContent = formatTotal(cached);

  try {
    const snap = await db.ref(dayRoot(yesterdayISO)).get();
    const yData = snap.val() || {};
    _saveToCache(yesterdayISO, yData);
    el.textContent = formatTotal(yData);
  } catch (_) {
    if (!cached) el.textContent = '₹0.00';
  }
}

// Updated renderEntries function with target support
// The summary card's heading, so filtered totals can say what they describe.
function setSummaryHeading(text) {
  const h = document.querySelector('#today_summery_card h3');
  if (h) h.textContent = text;
}

function renderEntries(data, target = entriesList) {
  setTimeout(()=>document.querySelector('.loader').classList.add('off'), 1000)
  // renderEntries always writes the shared summary totals. When it is called
  // for the search results it is showing a SUBSET of the day, so the heading
  // has to say so; every other caller is the whole day.
  if (target === entriesList) setSummaryHeading('Today summary');
  // Reveal real summary totals, hide skeleton (direct call — no MutationObserver)
  hideSkeleton();
  target.innerHTML = '';
  
  const rows = [];
  ['in','out'].forEach(type => {
    const group = data[type] || {};
    Object.keys(group).forEach(key => {
      rows.push({...group[key], _type: type, _key: key});
    });
  });
  

  // 🔁 sort by timestamp (latest first)
  rows.sort((a, b) => b.ts - a.ts);

  let totalIn = 0, totalOut = 0, totalGpay = 0;
  
  if (rows.length === 0) {
    target.innerHTML = '<div class="small muted">No entries found.</div>'; 
    
    // Reset totals when no data
    totalInEl.textContent = '₹0';
    totalOutEl.textContent = '₹0';
    totalGpayEl.textContent = '₹0';
    netBalEl.textContent = '₹0';
    $('#todayOB').innerHTML = addOpeningBalanceBtn;   // was left showing the previous day's OB
    return;
  }
let ob = 0;
let count = 0;
let inCount = 0;
let outCount = 0;
let obMode = '';

rows.forEach((r) => {
  const isOpeningBalance = r.name.trim().toLowerCase() === 'opening balance';
  if (isOpeningBalance) {
    ob = Number(r.amount) || 0;
    obMode = r.mode || '';
  }

  // Edited entries stay compact: show an "Edited" badge and expand the full
  // audit trail inline when the user taps it.
  const editHistory = Array.isArray(r.editHistory) ? r.editHistory.filter(Boolean) : [];
  const hasEdits = editHistory.length > 0;
  let editBadgeHtml = '';
  let editHistoryPanelHtml = '';
  if (hasEdits) {
    const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));
    const describeEdit = (entry) => {
      if (entry.summary) return entry.summary;
      const from = entry.from || {};
      const to = entry.to || {};
      const parts = [];
      if ((from.name ?? '') !== (to.name ?? '')) {
        parts.push(`Name: "${from.name ?? ''}" → "${to.name ?? ''}"`);
      }
      if (Number(from.amount || 0) !== Number(to.amount || 0)) {
        parts.push(`Cash: ₹${Number(from.amount || 0)} → ₹${Number(to.amount || 0)}`);
      }
      if (Number(from.gpay || 0) !== Number(to.gpay || 0)) {
        parts.push(`GPay: ₹${Number(from.gpay || 0)} → ₹${Number(to.gpay || 0)}`);
      }
      return parts.join(', ');
    };
    const editCount = editHistory.length;
    const historyItems = editHistory
      .map((entry, index) => ({ entry, number: index + 1 }))
      .reverse()
      .map(({ entry, number }) => {
        const editor = String(entry.by ?? '').trim() || 'UNKNOWN';
        const role = String(entry.role ?? '').trim();
        const editedAt = entry.at ? formatDT(entry.at) : '';
        const summary = describeEdit(entry);
        const reason = String(entry.reason ?? '').trim();
        return `
          <div class="edit-history-item">
            <div class="edit-history-meta">
              <span class="edit-history-number">Edit ${number}</span>
              <span>${esc(editor)}${role ? ` (${esc(role)})` : ''}</span>
              ${editedAt ? `<span>• ${esc(editedAt)}</span>` : ''}
            </div>
            ${summary ? `<div class="edit-history-summary">${esc(summary)}</div>` : ''}
            ${reason ? `<div class="edit-history-reason"><strong>Reason:</strong> ${esc(reason)}</div>` : ''}
          </div>`;
      }).join('');
    editBadgeHtml = `
      <button type="button" class="edit-history-toggle" aria-expanded="false" title="Show full edit history">
        <span class="edit-history-dot" aria-hidden="true"></span>
        Edited${editCount > 1 ? ` <span class="edit-history-count">${editCount}</span>` : ''}
        <i class="fa-solid fa-chevron-down edit-history-caret" aria-hidden="true"></i>
      </button>`;
    editHistoryPanelHtml = `
      <div class="edit-history-panel" hidden>
        <div class="edit-history-panel-title">
          Edit history
          <span>${editCount} ${editCount === 1 ? 'edit' : 'edits'}</span>
        </div>
        <div class="edit-history-list">${historyItems}</div>
      </div>`;
  }

  const el = document.createElement('div');
  el.className = `entry ${r._type === 'in' ? 'in' : 'out'}${r.gpay ? ' gp' : ''}${isOpeningBalance ? ' ob' : ''}${hasEdits ? ' has-edits' : ''}`;

  el.innerHTML = `
    <div class="meta">
      <div><strong>${r._type.toUpperCase()} — ${r.name}</strong></div>
      <div class="small">
        ${formatDT(r.ts)} • ${r.userEmail || ''} <br>
        Added by ${r.staffName || 'UNKNOWN'} ${r.writer ? `: ${r.writer} (${r.role || '_'})` : `(${r.role || '_'})`}
        ${r.deletedBy ? `<br>${r.deletedBy} Deleted This Transaction` : ''}
        ${r.deleteReason ? `<br>Reason: ${r.deleteReason}` : ''}
      </div>
      ${editBadgeHtml}
    </div>
    ${editHistoryPanelHtml}
    <div style="text-align:right">
      <div>
        <strong class="cash ${r._type}">
          ${Number(r.amount) > 0 ? `<i class="fa-solid fa-money-check-dollar"></i> ₹${Number(r.amount).toLocaleString('en-IN')}` : ''}
        </strong>
      </div>
      <div>
        <strong class="gpay">
          ${Number(r.gpay) > 0 ? `<span><i class="fa-brands fa-google-pay"></i></span> ₹${Number(r.gpay).toLocaleString('en-IN')}` : ''}
        </strong>
      </div>
      <div class="actions">
        <button data-key="${r._key}" data-type="${r._type}" class="editBtn">Edit</button>
        <button data-key="${r._key}" class="deleteBtn">Delete</button>
      </div>
    </div>`;

  target.appendChild(el);

  if (!isOpeningBalance) count++;
  document.querySelector('#all').innerHTML = `ALL <span>${count}</span>`;

  if (r._type === 'in') {
    if (!isOpeningBalance) inCount++;
    totalIn += Number(r.amount || 0) + Number(r.gpay || 0);
    document.querySelector('#in').innerHTML = `IN <span>${inCount}</span>`;
  } else {
    outCount++;
    totalOut += Number(r.amount || 0);
    document.querySelector('#out').innerHTML = `OUT <span>${outCount}</span>`;
  }

  if (r.gpay) totalGpay += Number(r.gpay || 0);
});


  // Update totals (shared for both views)
  const withoutOb = totalIn - ob
  //totalInEl.textContent = `₹${totalIn.toLocaleString()}`;
  totalInEl.textContent = `₹${withoutOb.toLocaleString()}`
  totalOutEl.textContent = `₹${totalOut.toLocaleString()}`;
  totalGpayEl.textContent = `₹${totalGpay.toLocaleString()}`;
  const net = totalIn - totalOut - totalGpay;
  netBalEl.textContent = `₹${net.toLocaleString()}`;
  
    const obAmount = Number(ob);
    const isUpdated = obMode =='update'
    
    $('#todayOB').innerHTML = obAmount > 0
      ? `₹${obAmount.toLocaleString('en-IN')}`
      : addOpeningBalanceBtn;
      $('#todayOB').className=isUpdated?'updated':'add';
  // total - ob
  $('.amount-td').textContent=withoutOb >0 ?`₹ ${withoutOb.toLocaleString()}`:'₹0.00';
  
  globalIn = totalIn
  checkGoals(totalIn)
  dayData.openingBalance=ob //for dayEnd page
  dayData.cashIn = withoutOb
  dayData.cashOut = totalOut
}

entriesList.addEventListener('click', async (e) => {
  const editBtn = e.target.closest('.editBtn');
  if (!editBtn) return;

  const key = editBtn.dataset.key;
  const type = editBtn.dataset.type;
  const dateISO = currentDate;
  if (!dateISO || $('#editEntryModalOverlay')) return;

  // Fetch the latest stored transaction so the modal pre-fills current values
  let oldData;
  try {
    const snap = await db.ref(`${dayRoot(dateISO)}/${type}/${key}`).once('value');
    oldData = snap.val();
  } catch (err) {
    showTopToast(err.message, 'error');
    return;
  }
  if (!oldData) return;

  document.body.insertAdjacentHTML(
    'beforeend',
    showEditEntryCard(oldData, { type, dateISO })
  );

  const overlay = $('#editEntryModalOverlay');
  const nameInput = $('#editEntryName');
  const cashInput = $('#editEntryCash');
  const gpayInput = $('#editEntryGpay');
  const reasonInput = $('#editEntryReason');
  const cancelBtn = $('#editEntryCancel');
  const saveBtn = $('#editEntrySave');

  const onKeyDown = (ev) => {
    if (ev.key === 'Escape') closeEditModal();
  };
  const closeEditModal = () => {
    document.removeEventListener('keydown', onKeyDown);
    overlay?.remove();
  };
  document.addEventListener('keydown', onKeyDown);

  cancelBtn?.addEventListener('click', closeEditModal);
  overlay?.addEventListener('click', (ev) => {
    if (ev.target === overlay) closeEditModal();
  });

  saveBtn?.addEventListener('click', async () => {
    try {
      const name = nameInput.value.trim();
      const cash = Number(cashInput.value);
      const gpay = Number(gpayInput.value);

      if (!name) throw new Error('Enter item name');
      if (cashInput.value === '' && gpayInput.value === '') {
        throw new Error('Enter an amount');
      }
      if (!Number.isFinite(cash) || cash < 0 || !Number.isFinite(gpay) || gpay < 0) {
        throw new Error('Enter valid amounts');
      }

      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving…';

      await updateTransaction(dateISO, type, key, oldData, {
        name,
        amount: cash,
        gpay,
        reason: reasonInput.value.trim(),
      });
      closeEditModal();
    } catch (err) {
      showTopToast(err.message, 'error');
    } finally {
      if (saveBtn.isConnected) {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save Changes';
      }
    }
  });
});

// Expand/collapse an entry's full edit history (works in both the main list
// and the cloned search-results list).
document.addEventListener('click', (e) => {
  const toggle = e.target.closest?.('.edit-history-toggle');
  if (!toggle) return;
  const entry = toggle.closest('.entry');
  const panel = entry?.querySelector('.edit-history-panel');
  if (!panel) return;
  const willOpen = panel.hidden;
  panel.hidden = !willOpen;
  toggle.setAttribute('aria-expanded', String(willOpen));
  entry.classList.toggle('history-open', willOpen);
});


async function updateTransaction(dateISO, type, key, oldData, newData) {
  const changes = [];

  if (oldData.name !== newData.name) {
    changes.push(`Name: "${oldData.name}" → "${newData.name}"`);
  }
  if (Number(oldData.amount || 0) !== Number(newData.amount || 0)) {
    changes.push(`Cash: ₹${Number(oldData.amount || 0)} → ₹${Number(newData.amount || 0)}`);
  }
  if (Number(oldData.gpay || 0) !== Number(newData.gpay || 0)) {
    changes.push(`GPay: ₹${Number(oldData.gpay || 0)} → ₹${Number(newData.gpay || 0)}`);
  }

  if (changes.length === 0) {
    showTopToast('No changes made', 'info');
    return;
  }

  const editorName = localStorage.getItem('CASHBOOK_FULLNAME')?.trim() || 'UNKNOWN';
  const editorEmail = auth.currentUser ? auth.currentUser.email : 'local';
  const editorRole = localStorage.getItem('CASHBOOK_ROLL') || 'UNKNOWN';

  const editEntry = {
    by: editorName,
    email: editorEmail,
    role: editorRole,
    at: Date.now(),
    reason: (newData.reason || '').trim(),
    summary: changes.join(', '),
    from: {
      name: oldData.name,
      amount: Number(oldData.amount || 0),
      gpay: Number(oldData.gpay || 0),
    },
    to: {
      name: newData.name,
      amount: Number(newData.amount || 0),
      gpay: Number(newData.gpay || 0),
    },
  };

  const existingHistory = Array.isArray(oldData.editHistory) ? oldData.editHistory : [];
  const itemRef = db.ref(`${dayRoot(dateISO)}/${type}/${key}`);

  await itemRef.update({
    name: newData.name,
    amount: Number(newData.amount || 0),
    gpay: Number(newData.gpay || 0),
    editHistory: [...existingHistory, editEntry],
  });

  // Staff edits notify the owner's registered devices; owner edits stay quiet.
  if (editorRole === 'staff') {
    void queueCashbookEditNotification({
      dateISO,
      type,
      key,
      oldData,
      newData,
      changes,
      reason: editEntry.reason,
      editorName,
    });
  }

  vibrate(15);
  showTopToast('Transaction updated', 'info');
  _invalidateCache(dateISO);
  loadForDate(dateISO);
}

// ── Staff edit push alerts (owner devices) ───────────────────────────────
// The browser never talks to FCM's send API: it only registers its own token
// and, on a staff edit, appends a small job to users/<shop>/pushQueue.
// push-worker sweeps that queue and sends to the shop owner's tokens.
function cashbookPushSupported() {
  return 'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window;
}

function cashbookPushDeviceId() {
  let id = localStorage.getItem('CASHBOOK_PUSH_DEVICE_ID');
  if (!id) {
    id = 'cbd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
    localStorage.setItem('CASHBOOK_PUSH_DEVICE_ID', id);
  }
  return id;
}

function syncEditAlertsUI() {
  const field = document.querySelector('#editAlertsField');
  const toggle = document.querySelector('#editAlerts');
  const hint = document.querySelector('#editAlertsHint');
  if (!field || !toggle) return;

  if (!isOwner) {
    field.style.display = 'none';
    toggle.checked = false;
    toggle.disabled = true;
    return;
  }
  field.style.display = '';

  const supported = cashbookPushSupported();
  const configured = !!CASHBOOK_PUSH_VAPID_KEY;
  const granted = supported && Notification.permission === 'granted';
  const active = !!(appSettings.editAlerts && configured && granted);

  toggle.checked = active;
  toggle.disabled = !supported || !configured;

  if (hint) {
    if (!configured) hint.textContent = 'Push notifications are not configured yet';
    else if (!supported) hint.textContent = 'Not supported on this browser';
    else if (Notification.permission === 'denied') hint.textContent = 'Notifications are blocked in browser settings';
    else if (active) hint.textContent = 'On — this device gets a push when staff edits an entry';
    else hint.textContent = 'Push notification when staff edits an entry';
  }
}

let _cashbookMessagingSdk = null;
function loadCashbookMessagingSdk() {
  if (window.firebase && typeof window.firebase.messaging === 'function') return Promise.resolve();
  if (!_cashbookMessagingSdk) {
    _cashbookMessagingSdk = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = CASHBOOK_MESSAGING_SDK_URL;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        _cashbookMessagingSdk = null;
        reject(new Error('Could not load the messaging SDK'));
      };
      document.head.appendChild(script);
    });
  }
  return _cashbookMessagingSdk;
}

async function getCashbookServiceWorkerRegistration() {
  const reg = await navigator.serviceWorker.register('./sw.js');
  if (reg.active) return reg;

  const worker = reg.installing || reg.waiting;
  if (worker && worker.state !== 'activated') {
    await new Promise((resolve) => {
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(); } };
      worker.addEventListener('statechange', () => { if (worker.state === 'activated') finish(); });
      setTimeout(finish, 5000);
      if (worker.state === 'activated') finish();
    });
  }
  return reg;
}

async function registerCashbookPush({ requestPermission = false } = {}) {
  if (!CASHBOOK_PUSH_VAPID_KEY) return 'not-configured';
  if (!username) return 'no-shop';
  if (!cashbookPushSupported()) return 'unsupported';
  if (!isOwner) return 'not-owner';

  if (Notification.permission !== 'granted') {
    if (!requestPermission) return 'not-granted';
    const permission = await Notification.requestPermission().catch(() => 'default');
    if (permission !== 'granted') return 'not-granted';
  }

  try {
    const reg = await getCashbookServiceWorkerRegistration();
    await loadCashbookMessagingSdk();

    if (typeof firebase.messaging.isSupported === 'function') {
      // Compat returns a boolean synchronously; the modular SDK returns a
      // Promise. Awaiting handles both.
      const supported = await firebase.messaging.isSupported();
      if (!supported) return 'unsupported';
    }

    const messaging = firebase.messaging();
    const token = await messaging.getToken({
      vapidKey: CASHBOOK_PUSH_VAPID_KEY,
      serviceWorkerRegistration: reg,
    });
    if (!token) return 'no-token';

    await db.ref(`users/${username}/pushTokens/${cashbookPushDeviceId()}`).set({
      token,
      role: 'owner',
      author: fullname || 'Unknown',
      ua: (navigator.userAgent || '').slice(0, 120),
      updatedAt: Date.now(),
    });
    return 'ok';
  } catch (err) {
    console.warn('Cashbook push registration skipped:', err && err.message);
    return 'error:' + ((err && err.message) || 'unknown');
  }
}

async function unregisterCashbookPush() {
  if (!username) return;
  const deviceId = cashbookPushDeviceId(); // capture before localStorage may clear
  try {
    await db.ref(`users/${username}/pushTokens/${deviceId}`).remove();
  } catch (_) {}

  try {
    if (window.firebase && typeof window.firebase.messaging === 'function') {
      const supported = typeof firebase.messaging.isSupported === 'function'
        ? await firebase.messaging.isSupported()
        : false;
      if (supported) {
        const messaging = firebase.messaging();
        if (typeof messaging.deleteToken === 'function') await messaging.deleteToken();
      }
    }
  } catch (_) {}
}

function initCashbookPushForSession() {
  syncEditAlertsUI();

  if (!isOwner) {
    // A shared device that is now signed in as staff must not keep receiving
    // the owner's edit alerts.
    void unregisterCashbookPush();
    return;
  }

  if (!appSettings.editAlerts || !CASHBOOK_PUSH_VAPID_KEY) return;
  if (!cashbookPushSupported() || Notification.permission !== 'granted') return;

  registerCashbookPush().then((result) => {
    if (result !== 'ok') console.warn('Cashbook push refresh:', result);
    syncEditAlertsUI();
  });
}

async function queueCashbookEditNotification({
  dateISO,
  type,
  key,
  oldData,
  newData,
  changes,
  reason,
  editorName,
}) {
  if (!username) return;
  try {
    await db.ref(`users/${username}/pushQueue`).push({
      editor: editorName || 'Staff',
      role: 'staff',
      dateISO,
      entryType: type,
      entryKey: key,
      entryName: newData.name || oldData.name || '',
      changes: changes.join(', '),
      reason: (reason || '').trim(),
      at: Date.now(),
    });
  } catch (err) {
    // Alerts are a bonus; an edit must still succeed if the queue write fails.
    console.warn('Cashbook edit notification not queued:', err && err.message);
  }
}


// New : Add opening balance in v2.2.0

document.querySelector('#obRow')?.addEventListener('click', async () => {
  if ($('#inputAlertBoxModalOverlay')) return;

  const t = 'in';
  const dateISO = isoDate(new Date(Date.now()));
  const inRef = db.ref(dayRoot(dateISO) + `/${t}`);

  // Check if Opening Balance already exists before opening the modal
  let existingKey = null;
  let currentAmount = '';

  try {
    const snap = await inRef.once('value');
    snap.forEach((child) => {
      const val = child.val();
      if (val?.name === 'Opening Balance') {
        existingKey = child.key;
        currentAmount = val.amount ?? '';
      }
    });
  } catch (e) {
    showTopToast(e.message, 'warning');
    return;
  }

  // Pass args to showInputAlertBox (you can handle receiving these in inputAlertBox.js)
  const isUpdate = Boolean(existingKey);
  document.body.insertAdjacentHTML(
    'beforeend',
    showInputAlertBox({
      mode: isUpdate ? 'update' : 'add',
      confirmText: isUpdate ? 'Update' : 'Add',
      currentAmount,
    })
  );

  const modalOverlay = $('#inputAlertBoxModalOverlay');
  const confirmBtn = $('#ModalConfirm');
  const cancelBtn = $('#ModalCancel');
  const modalInput = $('#ModalInput');

  if (cancelBtn) {
    cancelBtn.onclick = () => modalOverlay?.remove();
  }

  if (confirmBtn) {
    confirmBtn.onclick = async () => {
      try {
        const modalInputValue = modalInput?.value.trim() || '';
        const amount = Number(modalInputValue);

        if (!amount || amount <= 0) {
          throw new Error('Enter Amount');
        }

        confirmBtn.textContent = 'Loading...';
        confirmBtn.disabled = true;

        const staffName = localStorage.getItem('CASHBOOK_FULLNAME')?.trim() || 'UNKNOWN';
        const userEmail = auth.currentUser ? auth.currentUser.email : 'local';
        const role = localStorage.getItem('CASHBOOK_ROLL') || 'UNKNOWN';
        const now = new Date();

        if (existingKey) {
          // Update existing Opening Balance
          await inRef.child(existingKey).update({
            amount: Number(amount) || 0,
            ts: Date.now(),
            staffName,
            userEmail,
            role,
            info: 'v2.2.0 input alert box (updated)',
            mode: 'update'
          });
          $('#todayOB').className='updated'
        } else {
          // Create new Opening Balance node
          const s = await nextSerial(dateISO, t);
          const nodeRef = inRef.push();
          await nodeRef.set({
            serial: s,
            name: 'Opening Balance',
            amount: Number(amount) || 0,
            gpay: false,
            ts: Date.now(),
            staffName,
            userEmail,
            role,
            info: 'v2.2.0 input alert box',
            mode:'add'
          });
        }

        confirmBtn.textContent = 'Done ✓';
        vibrate(15);
        localStorage.setItem('CASHBOOK_OB', now.getDate());
        
        setTimeout(() => {
          showTopToast(
            existingKey ? 'Opening balance updated' : 'Opening balance added',
            'info'
          );
          $('#todayOB').textContent= amount;
        }, 1000);

        // checkGoalAchived();
      } catch (e) {
        showTopToast(e.message, 'warning');
      } finally {
        $('#inputAlertBoxModalOverlay')?.remove();
      }
    };
  }
});




// check goal function 

const checkGoals = async (totalIn) =>{
  function dayRoot(dateISO) { return `${username}/goals/${dateISO}`; }

// currentDate = dateISO;

// currentDateLabel.textContent = dateISO;
//entriesList.innerHTML = '<div class="small muted">Loading...</div>';

const rootRef = db.ref(dayRoot(currentDate));
const snapshot = await rootRef.get();
const data = snapshot.val() || {};
const isUserViewGoalAlert = localStorage.getItem('isUserViewGoalAlert')
if (!data) throw new Error('Db is Empty')
if (Object.values(data).length === 0) {
 // $('#setGoal').click()
 //showToast("Set Today's Goal now! 👇")
 appSettings.autoSetDailyGoal?setGoalDataToDb('Auto Goal', 10000, currentDate):''
 
 
}

$('#target').innerHTML = `
${
  data.targetAmount && Number(data.targetAmount) != 0
    ? `${data.targetAmount}`
    : `<a style="color:#09a0ff;" onclick="document.querySelector('#setGoal').click()">Set now</a>`
}
`;


// 2. Data exists, now check the alert flag for UI/logic control
if (isUserViewGoalAlert ==='yes') {
  // User has already viewed the goal alert, so skip showing it.
  console.log("Goal alert already shown to the user. Skipping.", isUserViewGoalAlert);
  return; // Or continue processing other non-alert logic
}
//renderEntries(data);
if (data.targetAmount <= totalIn) {
  const setBy = data.lastUpdatedBy?.toLowerCase() === fullname.toLowerCase()
    ? 'You'
    : (data.lastUpdatedBy || 'Owner');
  const overAmount = totalIn - data.targetAmount;
  const overPct = Math.round((overAmount / data.targetAmount) * 100);

/* ---------- Helpers ---------- */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');

/* ---------- Overlay ---------- */
showOverlay({
  title: '🏆 Goal Crushed!',
  desc: `
    <div class="goal-overlay-card achieved">
      <div class="goal-overlay-row">
        <span class="goal-overlay-label">🎯 Target</span>
        <span class="goal-overlay-val">${inr(data.targetAmount)}</span>
      </div>
      <div class="goal-overlay-row highlight">
        <span class="goal-overlay-label">💰 Earned Today</span>
        <span class="goal-overlay-val green">${inr(totalIn)}</span>
      </div>
      ${overAmount > 0 ? `
      <div class="goal-overlay-row">
        <span class="goal-overlay-label">📈 Over Target</span>
        <span class="goal-overlay-val green">+${inr(overAmount)} (+${esc(overPct)}%)</span>
      </div>` : ''}
      <div class="goal-overlay-progress" role="progressbar" aria-valuenow="100" aria-valuemin="0" aria-valuemax="100">
        <div class="goal-overlay-bar"></div>
      </div>
      <p class="goal-overlay-setby">Set by <b>${esc(setBy)}</b></p>
    </div>
    <p class="goal-overlay-party-text">We have a special surprise for you! 🎉</p>
    <button type="button" class="meme_btn">🎬 Watch Surprise</button>
  `,
  icon: `<svg class="goal-overlay-icon" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="#10b981" style="width:56px">
    <path fill-rule="evenodd" d="M8.603 3.799A4.49 4.49 0 0 1 12 2.25c1.357 0 2.573.6 3.397 1.549a4.49 4.49 0 0 1 3.498 1.307 4.491 4.491 0 0 1 1.307 3.497A4.49 4.49 0 0 1 21.75 12a4.49 4.49 0 0 1-1.549 3.397 4.491 4.491 0 0 1-1.307 3.497 4.491 4.491 0 0 1-3.497 1.307A4.49 4.49 0 0 1 12 21.75a4.49 4.49 0 0 1-3.397-1.549 4.49 4.49 0 0 1-3.498-1.306 4.491 4.491 0 0 1-1.307-3.498A4.49 4.49 0 0 1 2.25 12c0-1.357.6-2.573 1.549-3.397a4.49 4.49 0 0 1 1.307-3.497 4.49 4.49 0 0 1 3.497-1.307Zm7.007 6.387a.75.75 0 1 0-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 0 0-1.06 1.06l2.25 2.25a.75.75 0 0 0 1.14-.094l3.75-5.25Z" clip-rule="evenodd" />
  </svg>`,
  btnColor: '#10b981'
});

  localStorage.setItem('isUserViewGoalAlert', 'yes');
  $('#target').innerHTML = `<span class="goal-done-badge">₹${Number(data.targetAmount).toLocaleString()} ✅</span>`;
}

// Local Storage Key to track the last totalIn when the overlay was shown
const LAST_SHOWN_INCOME_KEY = 'lastShownOverlayIncome';

// 1. Calculate the 70% threshold
const seventyPercentThreshold = data.targetAmount * 0.7;

// 2. Get the last recorded income from Local Storage (defaults to 0 if not set)
const lastShownIncomeString = localStorage.getItem(LAST_SHOWN_INCOME_KEY);
const lastShownIncome = lastShownIncomeString ? parseFloat(lastShownIncomeString) : 0;

// 3. Define the increment threshold (Here we use 5% increase for simplicity, 
//    but since you just said 'old amount++', we'll check if the current income is greater).
//    For better UX, we'll keep the 5% buffer from the previous suggestion:
const MIN_INCREASE_PERCENT = 0.05; // 5% minimum increase
const requiredIncrease = lastShownIncome * MIN_INCREASE_PERCENT;

// Determine if the overlay should be displayed again:
// a) If it's the first time (lastShownIncome === 0)
// b) OR if the current totalIn is significantly higher than the last time it was shown
const shouldShowAgain = lastShownIncome === 0 || (totalIn >= lastShownIncome + requiredIncrease);


// 4. Combined Check
if (
    data.targetAmount > totalIn &&
    totalIn >= seventyPercentThreshold &&
    shouldShowAgain
) {
    const remainingAmount = data.targetAmount - totalIn;
    const progressPct = Math.min(Math.round((totalIn / data.targetAmount) * 100), 99);
    const setBy70 = data.lastUpdatedBy?.toLowerCase() === fullname.toLowerCase()
      ? 'You'
      : (data.lastUpdatedBy || 'Owner');

    showOverlay({
        title: '\uD83D\uDD25 Almost There!',
        desc: `
          <div class="goal-overlay-card progress">
            <div class="goal-overlay-row highlight">
              <span class="goal-overlay-label">\uD83D\uDCB0 Earned</span>
              <span class="goal-overlay-val green">\u20B9${Number(totalIn).toLocaleString()}</span>
            </div>
            <div class="goal-overlay-row">
              <span class="goal-overlay-label">\uD83C\uDFAF Target</span>
              <span class="goal-overlay-val">\u20B9${Number(data.targetAmount).toLocaleString()}</span>
            </div>
            <div class="goal-overlay-row">
              <span class="goal-overlay-label">\u23F3 Remaining</span>
              <span class="goal-overlay-val amber">\u20B9${Number(remainingAmount).toLocaleString()}</span>
            </div>
            <div class="goal-overlay-progress">
              <div class="goal-overlay-bar" style="width:${progressPct}%;background:#f59e0b"></div>
            </div>
            <p class="goal-overlay-pct">${progressPct}% complete</p>
            <p class="goal-overlay-setby">Set by <b>${setBy70}</b></p>
          </div>
          <p class="goal-overlay-msg">One last push \u2014 you\u2019ve got this! \uD83D\uDCAA</p>
        `,
        btnColor: '#f59e0b'
    });

    localStorage.setItem(LAST_SHOWN_INCOME_KEY, totalIn.toString());
}



//document.querySelector('#today_summery_card').style.display = 'none'


}



// Optional: Add event delegation for delete buttons in both lists
function setupEventDelegation() {
  document.addEventListener('click', function(e) {
    if (e.target.classList.contains('deleteBtn')) {
      const key = e.target.dataset.key;
      // Your delete logic here
      //handleDelete(key); // this function not exist 
    }
    
  });
}

// Initialize event delegation
//setupEventDelegation();
    
  
  


    // Highest serial ever used for this day+type, including deleted (recycled)
    // entries, so a number that was handed out once is never handed out again.
    async function _maxUsedSerial(dateISO, type) {
      const paths = [dayRoot(dateISO) + `/${type}`, `${username}/recycleBin/${dateISO}/${type}`];
      let max = 0;
      for (const path of paths) {
        try {
          const snap = await db.ref(path).get();
          if (!snap.exists()) continue;
          Object.values(snap.val() || {}).forEach(r => {
            const v = Number(r && r.serial) || 0;
            if (v > max) max = v;
          });
        } catch (_) { /* unreadable path must not block an entry */ }
      }
      return max;
    }

    // Serial number = a permanent per-day id.
    // Previously this counted existing children + 1, which was wrong twice over:
    //   - deleting an entry lowered the count, so the next entry REUSED a number
    //   - two staff adding at once both read the same count and got the SAME number
    // A transaction-backed counter fixes both: it only ever moves up, and Firebase
    // serialises concurrent updates.
    async function nextSerial(dateISO, type){
      if (!type) return 1;                 // /liquid is a single node, not a list
      const counterRef = db.ref(`${username}/counters/${dateISO}/${type}`);

      // Seed only on the first add of a day (or for days written before counters
      // existed); afterwards the counter alone is authoritative.
      let floor = 0;
      try {
        const cur = await counterRef.get();
        if (!cur.exists()) floor = await _maxUsedSerial(dateISO, type);
      } catch (_) {
        floor = await _maxUsedSerial(dateISO, type);
      }

      const res = await counterRef.transaction(c => Math.max(Number(c) || 0, floor) + 1);
      const val = res && res.committed && res.snapshot ? Number(res.snapshot.val()) : NaN;
      if (Number.isFinite(val) && val > 0) return val;
      return (floor || await _maxUsedSerial(dateISO, type)) + 1;   // transaction aborted
    }

const saveItemName = (raw) => {
  if (!raw) return;

  const stored = JSON.parse(localStorage.getItem('itemNames') || '[]');

  const normalizedStored = stored.map(s => s.toLowerCase());

  raw
    .split(',')
    .map(s => s.trim())
    .filter(s => s.length > 1)
    .forEach(name => {
      const key = name.toLowerCase();

      if (!normalizedStored.includes(key)) {
        stored.unshift(name);
        normalizedStored.unshift(key);
      }
    });

  localStorage.setItem(
    'itemNames',
    JSON.stringify(stored.slice(0, 20))
  );
};
    
var progress = false;
    entryForm.addEventListener('submit', async (e)=>{
      e.preventDefault();
      if(progress) {
      console.warn('Hang on, this is still running. : 409, userAction: entry in')
   
      return showTopToast('Hang on, this is still running.', 'warning');
         }
      const t = 'in';
      const name = entryForm.querySelector('#desc').value.trim();
      const amount = entryForm.querySelector('#amount');
      const staffName = localStorage.getItem('CASHBOOK_FULLNAME').trim() || 'UNKNOWN';
      const amt = Number(amount.value);
      const gpAmount = Number(document.querySelector('#gpAmount').value);
      const g = gpAmount ||0;
      if(!name || !amt && !gpAmount) return showTopToast('Name and amount required', 'warning');
      saveItemName(name)
      progress=true;
        document.querySelector('#addBtn').textContent='Loading...'
      //$('.loader').classList.remove('off')
      loading_text.textContent='Updating...'
    //  const dateISO = selectDate.value || isoDate(new Date());
    const dateISO = isoDate(new Date());
      const s = await nextSerial(dateISO,t);
      const nodeRef = db.ref(dayRoot(dateISO)+`/${t}`).push();
      await nodeRef.set({
        serial: s,
        name,
        amount: amt,
        gpay: g,
        ts: Date.now(),
        staffName,
        writer: document.querySelector('#staff').value || null,
        userEmail: auth.currentUser ? auth.currentUser.email : 'local',
        role: localStorage.getItem('CASHBOOK_ROLL') || 'unknown'
      }).then(()=>{
        
        progress=false
        //$('.loader').classList.add('off')
        // loading_text.textContent='done'
        showTopToast('Entry added', 'info');
         vibrate(15); // short, crisp, non-annoying
        
        $('#desc').focus()
      }).catch((error)=>{
        $('.loader').classList.add('off')
        showOverlay({
          title:'Data save failed!',
          desc:`Please check your connection or try again. Error:  ${error.message}`,
          btnColor:'#ef4444'
        })
      });
      
      
      

      // clear
      document.querySelector('#addBtn').textContent='Add Income'
      _invalidateCache(dateISO);
      refreshDashboardRange({ silent: true });
      desc.value=''; amount.value=''; isGpay.checked=false;document.querySelector('#gpAmount').value =''
      document.querySelector('#staff').value=''
      loadForDate(dateISO);
    });
    
    
    entryFormOut.addEventListener('submit', async (e)=>{
      
      e.preventDefault();
            if(progress) 
            {
            console.warn('Hang on, this is still running. : 409, userAction: entry out')
            return showTopToast('Hang on, this is still running.', 'warning');
            }
            
      const desc = entryFormOut.querySelector('#desc')
      const amount = entryFormOut.querySelector('#amount');
      const t = 'out';
      const name = desc.value.trim();
      const amt = Number(amount.value);
      const g = false;
      if(!name || !amt) return showTopToast('Name and amount required', 'warning');
      progress=true;
      //$('.loader').classList.remove('off')
      loading_text.textContent='Updating...'
      entryFormOut.querySelector('#addBtn').textContent='Loading...'
      // const dateISO = selectDate.value || isoDate(new Date());
      const dateISO = isoDate(new Date());
      const s = await nextSerial(dateISO,t);
      const nodeRef = db.ref(dayRoot(dateISO)+`/${t}`).push();
      const staffName = localStorage.getItem('CASHBOOK_FULLNAME').trim() || 'UNKNOWN';
      await nodeRef.set({
        serial: s,
        name,
        amount: amt,
        gpay: g,
        ts: Date.now(),
        staffName,
        userEmail: auth.currentUser ? auth.currentUser.email : 'local',
        role: localStorage.getItem('CASHBOOK_ROLL') || 'UNKNOWN',
      }).then(()=>{
        //$('.loader').classList.add('off')
        // loading_text.textContent='Done'
        showTopToast('Entry added', 'info');
        progress=false;
        
        
         vibrate(15); // short, crisp, non-annoying
        
      });
      // clear
      entryFormOut.querySelector('#addBtn').textContent='Done'
      _invalidateCache(dateISO);
      refreshDashboardRange({ silent: true });
      desc.value=''; amount.value=''; isGpay.checked=false;
      loadForDate(dateISO);
      desc.focus()
    });

    selectDate.addEventListener('change', () => loadForDate(selectDate.value));
    reloadBtn.addEventListener('click', () => { _invalidateCache(selectDate.value); loadForDate(selectDate.value); });
    
    
    
    
    ///. OPENING BALANCE ////


obForm.onsubmit = async (e)=> {
e.preventDefault()
const submitBtn = document.querySelector('#obForm button')
submitBtn.textContent='Loading...'
submitBtn.disabled=true


if(progress) {
console.warn('Hang on, this is still running., 409, userAction : Ob added twice')
return showTopToast('Hang on, this is still running.', 'warning');

}
  const obAmount = $('#obAmount').value
  
  try {
  if(!obAmount)throw new  Error('Enter opening balance')
  const t = 'in'
  const dateISO =  isoDate(new Date(Date.now() + 24*60*60*1000));
      const s = await nextSerial(dateISO,t);
      const nodeRef = db.ref(dayRoot(dateISO)+`/${t}`).push();
      const staffName = localStorage.getItem('CASHBOOK_FULLNAME')?.trim() || 'UNKNOWN';
      const now = new Date()
      

$('.loader').classList.remove('off')
      progress = true;
      await nodeRef.set({
        serial: s,
        name: 'Opening Balance',
        amount: Number(obAmount) || 0,
        gpay: false,
        ts: Date.now(),
        staffName,
        userEmail: auth.currentUser ? auth.currentUser.email : 'local',
        role: localStorage.getItem('CASHBOOK_ROLL') || 'UNKNOWN',
      }).then(()=>{
      submitBtn.textContent='Done √'
      submitBtn.disabled=false
         vibrate(15);
        localStorage.setItem('CASHBOOK_OB',now.getDate());
        obCard.classList.add('off')
        setTimeout(() => {
        obCard.classList.add('hidden')
        showTopToast('Opening balance added', 'info');
}, 1000);



      });
      
    
    
  $('#obAmount').value = '';
  checkGoalAchived()
      
  } catch(e){
  const obAmount = $('#obAmount')?.value
  askUserPermission({
    title: `Couldn't add opening Balance!.` ,
    desc: `Couldn't add opening balance${obAmount? ` of ₹${obAmount}`:''}. Please try again.`
  })
      submitBtn.textContent='Add OB'
      submitBtn.disabled=false
    
  } finally {
    $('.loader').classList.add('off')
    progress = false;
  }
      
}


const checkGoalAchived= async ()=>{
  function dayRoot(dateISO) { return `${username}/goals/${currentDate}`; }
  
  
  



// currentDate = dateISO;

// currentDateLabel.textContent = dateISO;
//entriesList.innerHTML = '<div class="small muted">Loading...</div>';

const rootRef = db.ref(dayRoot(currentDate));
const snapshot = await rootRef.get();
const data = snapshot.val() || {};

if (!data) throw new Error('Db is Empty')
if (Object.values(data).length === 0) {
 // $('#setGoal').click()
}


if (data.targetAmount > globalIn) {
  showOverlay({
  title: '😔 Keep Going! Daily Goal Not Yet Reached!',
  desc: `You aimed for <b>₹${data.targetAmount}</b>. Today's total income is <b>₹${globalIn}</b>. You're close—let's hit that target tomorrow!
  
  <small style="font-style: italic">Target set by: **${data.lastUpdatedBy.toLowerCase() === fullname.toLowerCase() ? "You" : data.lastUpdatedBy}**</small>`
})
}
//document.querySelector('#today_summery_card').style.display = 'none'


}





  ////. LIQUID MONTY THAT TODAYS LAST AMOUT IN COUNTER /////
  
  liquidMoneyForm.onsubmit = async (e) => {
  e.preventDefault();

  if (progress) {
  console.warn('Hang on, this is still running., 409, userAction : submit liquid money twice')
  return showTopToast('Hang on, this is still running.', 'warning');
  }

  const liqAmount = $('#liqAmount').value;
  if (!liqAmount) {
    showTopToast('Enter amount', 'warning');
    return;
  }

  // A day's counted cash is a single node, so saving again REPLACES it.
  // Correcting a miscount is legitimate, so don't block it - just make sure
  // it is deliberate instead of silently overwriting what was counted.
  try {
    const _existing = await db.ref(dayRoot(isoDate(new Date())) + '/liquid').get();
    if (_existing.exists()) {
      const _prev = Number((_existing.val() || {}).amount) || 0;
      const _ok = await askUserPermission({
        title: 'Replace today\u2019s Cash in Hand?',
        desc: `You already recorded <b>\u20b9${_prev.toLocaleString()}</b> for today. Saving <b>\u20b9${(Number(liqAmount) || 0).toLocaleString()}</b> will replace it.`,
        btnColor: '#FFC107',
      });
      if (!_ok) return;
    }
  } catch (_) { /* if the check fails, let the save go ahead as before */ 
    console.warn('the check fails, let the save go ahead as before')
  }

  progress = true;
  $('.loader').classList.remove('off');

  const now = new Date();
  const dateISO = isoDate(now);

  const s = await nextSerial(dateISO);
  const staffName = localStorage.getItem('CASHBOOK_FULLNAME')?.trim() || 'UNKNOWN';

  const liquidRef = db.ref(dayRoot(dateISO) + '/liquid');

  _invalidateCache(currentDate);
  await liquidRef.set({
    serial: s,
    name: 'Liquid Amount',
    amount: Number(liqAmount),
    gpay: false,

    // 🔥 time & date
    date: dateISO,                       // 2025-12-18
    time: now.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit'
    }),                                  // 09:42 PM

    ts: now.getTime(),                   // machine timestamp

    staffName,
    userEmail: auth.currentUser?.email || 'local',
    role: localStorage.getItem('CASHBOOK_ROLL') || 'UNKNOWN',
  });

  $('.loader').classList.add('off');
  progress = false;

  vibrate(15);

  localStorage.setItem('CASHBOOK_LIQUID', now.getDate());

  liquidCard.classList.add('off');
  setTimeout(() => liquidCard.classList.add('hidden'), 1000);
  showTopToast('Done!')
};

/// end liquid ///


// suggestion  entry form 

const incomeInput = entryForm.querySelector('#desc')
const suggestionBox = document.querySelector('#suggestionBox')
const toggleSuggestionFocus = (isFocus) => {
  if (!appSettings.suggestion) return;
  incomeInput.classList.toggle('focus', isFocus);
};

incomeInput.onfocus = () => toggleSuggestionFocus(true);
incomeInput.onblur  = () => toggleSuggestionFocus(false);

incomeInput.addEventListener('input', () => {
  if (!appSettings.suggestion) return; // STOP HERE
  const raw = incomeInput.value;
  const list = JSON.parse(localStorage.getItem('itemNames') || '[]');

  const parts = raw.split(',');
  const lastRaw = parts[parts.length - 1];
  const lastPart = lastRaw.trim().toLowerCase();

  if (!lastPart) {
  const list = JSON.parse(localStorage.getItem('itemNames') || '[]');

  const recent = list.slice(0, 4);

  suggestionBox.innerHTML = recent.length
    ? recent.map(n => `<span class="suggest suggestion">${n}</span>`).join('')
    : '';

  return;
}

  const matches = list.filter(n =>
    n.toLowerCase().startsWith(lastPart)
  );

  // 👉 check if this is a NEW word
  const isNew = !list.some(n => n.toLowerCase() === lastPart);

  suggestionBox.innerHTML = matches.length
    ? matches.slice(0, 5)
        .map(n => `<span class="suggest suggestion">${n}</span>`)
        .join('')
    : isNew
      ? `<span class="hint suggestion">${lastRaw.trim()}</span>`
      : '';
});


suggestionBox.addEventListener('click', e => {
  if (!e.target.classList.contains('suggestion')) return;

  const value = incomeInput.value;
  const parts = value.split(',');

  // replace last token
  parts[parts.length - 1] = ' ' + e.target.textContent;

  incomeInput.value = parts.join(',').replace(/^ /, '');

  suggestionBox.innerHTML = '';
  incomeInput.focus()
});








//checkGoalAchived()


function checkOBBox() {
  console.log('checking ob time to show input box')
  const now = new Date();
  const hour = now.getHours(); // 0–23
  
  const noOB = localStorage.getItem('CASHBOOK_OB')!=now.getDate();
  const inTime = hour >= 17 && hour < 23; // 5pm to 11pm
  
  if (noOB && inTime) {
    obCard.classList.remove('hidden');
  } else {
    obCard.classList.add('hidden');
  }
  
  
  // liquid card
  
  // The card stays available all evening so a miscount can be corrected;
  // liquidMoneyForm.onsubmit asks before replacing a value already recorded.
  if(inTime){
    liquidCard.classList.remove('hidden');
  }else liquidCard.classList.add('hidden');
}

checkOBBox();





// DELETE EVENT LISTENER: 
document.addEventListener('click', async (e) => {
  // Check if the clicked element is a delete button
  if (e.target.classList.contains('deleteBtn')) {
    
    const key = e.target.dataset.key;
    
    // Find type: in or out
    const inPath = db.ref(dayRoot(currentDate) + `/in/${key}`);
    const type = (await inPath.get()).exists() ? 'in' : 'out';

    // Original entry
    const originalRef = db.ref(dayRoot(currentDate) + `/${type}/${key}`);

    const snap = await originalRef.get();
    if (!snap.exists()) {
      showTopToast("Entry no longer exists", 'error');
      console.warn('Delete failed: 404 - entry not found')
        vibrate([15, 80, 15]);
      
      return;
    }

    const data = snap.val();

    // 1. First Popup: CONFIRMATION
    const userConfirmed = await askUserPermission({
      title: 'Confirm Deletion',
      desc: 'Are you sure you want to delete this entry?',
      icon: ` 
        <svg xmlns="http://www.w3.org/2000/svg" class="icon-svg" viewBox="0 0 20 20" fill="red">
             <path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clip-rule="evenodd" />
        </svg>
      `,
      btnColor: '#F44336', // red
    });
    
    if (!userConfirmed) return;

    // 2. Second Popup: REASON FOR DELETION (New Step)
    const deletionReason = await askUserReason({
        title: 'Reason for Deletion (Optional)',
        placeholder: 'e.g., Wrong Amount, Duplicate Entry...',
        btnText: 'Confirm Delete'
    });

    // If user cancels the reason input or leaves it empty (optional: remove !deletionReason check if empty is allowed)
    if (deletionReason === null) return; 

    // 3. MOVE TO RECYCLE BIN with Reason
    const recycleRef = db.ref(`${username}/recycleBin/${currentDate}/${type}/${key}`);
    _invalidateCache(currentDate);
    await recycleRef.set({
      ...data,
      deleteReason: deletionReason || 'No reason provided', // Save the input
      deletedAt: new Date().toLocaleString("en-IN"),
      deletedBy: fullname || 'unknown',
      role: localStorage.getItem('CASHBOOK_ROLL') || 'UNKNOWN',
    });

    // 4. DELETE ORIGINAL
    await originalRef.remove();

    // 5. Refresh UI
    loadForDate(currentDate);
    showTopToast('Entry moved to trash', 'info')
    
    $('.dboard').classList.remove('hidden');

    if(search.value.trim()){
      // Use closest() for more reliable traversal
      const cloneNode = e.target.closest('.entry')?.parentElement;
      if (cloneNode && cloneNode.id === 'entriesListSearch') {
        cloneNode.remove();
        search.value = '';
      }
    }
  }
  
  
  if (e.target.classList.contains('meme_btn')) {
    hideOverlay()
    setTimeout(()=>startMeme(), 2000)
  }
});

// --- HELPER FUNCTION ---
// This creates a popup with a text input
function askUserReason({ title, placeholder, btnText }) {
  return new Promise((resolve) => {
    // Create Modal HTML elements
    const overlay = document.createElement('div');
    overlay.className = 'popup-overlay'; // Using custom CSS class
    
    overlay.innerHTML = `
      <div class="popup-box">
        <h3 class="popup-title">${title}</h3>
        <input type="text" id="reasonInput" class="popup-input" placeholder="${placeholder}" autocomplete="off">
        <div class="popup-actions">
          <button id="cancelReasonBtn" class="popup-btn popup-btn-cancel">Cancel</button>
          <button id="confirmReasonBtn" class="popup-btn popup-btn-confirm">${btnText}</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    const input = overlay.querySelector('#reasonInput');
    const confirmBtn = overlay.querySelector('#confirmReasonBtn');
    const cancelBtn = overlay.querySelector('#cancelReasonBtn');

    // Focus input automatically
    setTimeout(() => input.focus(), 50);

    const close = (value) => {
      // Small fade-out effect logic could go here, but removing directly for simplicity
      overlay.remove();
      resolve(value);
    };

    confirmBtn.onclick = () => {
        const val = input.value.trim();
        close(val);
    };

    cancelBtn.onclick = () => close(null);

    // Allow Enter key to confirm
    input.onkeydown = (e) => {
        if (e.key === 'Enter') confirmBtn.click();
        if (e.key === 'Escape') cancelBtn.click();
    };
  });
}



// --------- MEME / PARTY FUNCTION -------- //

// Add your video files to ./assets/video/ and list them here
const MEME_VIDEOS = [
  './assets/video/cat.mp4',
   './assets/video/blabla.mp4',
 // './assets/video/manual_override.mp4',
  'https://res.cloudinary.com/saheerbabu/video/upload/v1796917049/app/mobifixer/cashbook/blender_mscope.mp4',
  //'./assets/video/party4.mp4',
 // './assets/video/party5.mp4',
];

let _memeTimers = [];
const startMeme = () => {
  const overlay  = document.getElementById('memeOverlay');
  const videoEl  = document.getElementById('memeVideo');
  if (!overlay || !videoEl) return;

  // Pick a random video each time
  const src = MEME_VIDEOS[Math.floor(Math.random() * MEME_VIDEOS.length)];
  videoEl.src = src;
  videoEl.load();

  overlay.classList.remove('hidden');
  videoEl.play().catch(() => {}); // ignore autoplay policy errors

  // Auto-stop when video ends
  videoEl.addEventListener('ended', () => stopMeme(), { once: true });

  // And when it cannot play at all. Without this the overlay covers the app
  // until the page is reloaded: 'ended' never fires for a video that 404s, and
  // the play() rejection is already swallowed. The Android build leaves these
  // 23MB of videos out of the APK, so there it fails every time - but a video
  // that fails to load on the website hung the overlay just the same.
  
  videoEl.addEventListener('error', () => stopMeme(), { once: true });




if (src.includes('cat')) {
    // Add .meme to inputs immediately
  document.querySelectorAll('input').forEach(el => el.classList.add('meme'));
  
  // Add .meme to cards after 6.5 s
  _memeTimers.push(setTimeout(() => {
    document.querySelectorAll('.card').forEach(el => el.classList.add('meme'));
  }, 6500));
  
  // Add .dj body class at 15 s
  _memeTimers.push(setTimeout(() => {
    document.body.classList.add('dj');
  }, 15000));
} else if (src.includes('blabla')) {
    document.body.classList.add('blabla');
    setTimeout(()=>{
      document.querySelectorAll('.entry').forEach(el => el.classList.add('blabla'));
  }, 7500)
} else if (src.includes('manual_override')){
  // Function to apply Phonk effect to elements


applyPhonkEffect()

}else if(src.includes('blender_mscope')){
   savedThm = localStorage.getItem('theme') || 'light';
   const vidElem = $('#memeVideo')
   
   
  applyTheme('dark')
  vidElem.classList.add('blender')
  document.body.classList.add('blender')
  
}
};

// Optimized Phonk Effect
let phonkInterval
function applyPhonkEffect() {
    const selectors = 'button, .card, input, h1, p, select, .nav';
    const elements = document.querySelectorAll(selectors);

    if (elements.length === 0) return;

    // Trigger an effect on a random element every 300ms
    phonkInterval = setInterval(() => {
        const randomElement = elements[Math.floor(Math.random() * elements.length)];
        const effect = Math.random() > 0.5 ? 'manual_override-shake' : 'manual_override-glitch';

        randomElement.classList.add(effect);

        // Remove the effect after 100ms
        

    }, 300); // Adjust this speed as needed
}




// document.querySelector('.nav').onclick=()=>startMeme();
const stopMeme = () => {
  const overlay = document.getElementById('memeOverlay');
  const videoEl = document.getElementById('memeVideo');
  applyTheme( savedThm ||'light')

  // Stop & reset video
  if (videoEl) {
    videoEl.pause();
    videoEl.currentTime = 0;
    videoEl.src = '';
  }

  // Hide overlay
  if (overlay) overlay.classList.add('hidden');

  // Clear all pending timers
  _memeTimers.forEach(id => clearTimeout(id));
  _memeTimers = [];

  // Remove .meme and .dj classes
  document.querySelectorAll('input, .card').forEach(el => el.classList.remove('meme'));
  document.body.classList.remove('dj');
  document.body.classList.remove('blabla');
  setTimeout(() => document.body.classList.remove('blender'), 3000);

  
  clearInterval(phonkInterval);
  const selectors = 'button, .card, input, h1, p, select, .nav';
    const elements = document.querySelectorAll(selectors);
    
    elements.forEach(el => {
        el.classList.remove('manual_override-shake', 'manual_override-glitch');
    });
};
// startMeme()
//setTimeout(startMeme, 5000)
// Example: stopMeme() is called automatically when video ends, or via Skip button.
document.getElementById('stopMemeBtn').addEventListener('click', () => stopMeme());







    // Clear day (CAUTION): deletes all data for date
    clearDay.addEventListener('click', async ()=>{
    
    const userConfirmed = await askUserPermission({title:'Confirm Deletion', desc:`Are you sure you want to delete this day? <span style='color: #ef4444; font-weight: 500'>This action cannot be undone.</span>`, icon:`
      <svg xmlns="http://www.w3.org/2000/svg" class="icon-svg" viewBox="0 0 20 20" fill="#ef4444">
                  <path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clip-rule="evenodd" />
                </svg>
    
    `, btnColor:'#F44336'}); //red
    
      if(!userConfirmed) return;
     // await db.ref(dayRoot(currentDate)).remove(); loadForDate(currentDate);
     
     showTopToast('This action is currently unavailable.','warning')
    });

 

    // initial view
    authView.style.display='block';

  
// ------------------------ DASHBOARD: date-range summary & mini chart ------------------------

// Utility: iterate date strings between two ISO dates (inclusive)
function datesBetween(startISO, endISO){
  const arr=[]; let cur=new Date(startISO); const end=new Date(endISO);
  while(cur<=end){ arr.push(isoDate(cur)); cur.setDate(cur.getDate()+1); }
  return arr;
}

// Build day totals from cached day data; list any days still needing a fetch
function computeRangeTotals(days){
  const dayTotals = [];
  let aggIn=0, aggOut=0, aggG=0, ob=0;
  const missing = [];
  let singleDayData = null;
  for (const d of days) {
    const data = _loadFromCache(d);
    if (!data) { missing.push(d); continue; }
    if (days.length === 1) singleDayData = data;
    let tin=0, tout=0, tg=0;
    ['in','out'].forEach(type=>{
      const group = data[type]||{};
      Object.values(group).forEach(r=>{
        const isOpeningBalance = String(r.name || '').trim().toLowerCase() === 'opening balance';
        if (isOpeningBalance) {
          ob += Number(r.amount || 0);
          return;
        }
        if(type==='in') tin += Number(r.amount||0) + Number(r.gpay || 0); else tout += Number(r.amount||0);
        if(r.gpay) tg += Number(r.gpay||0);
      });
    });
    dayTotals.push({date:d,in:tin,out:tout,gpay:tg});
    aggIn += tin; aggOut += tout; aggG += tg;
  }
  return { dayTotals, aggs: {aggIn, aggOut, aggG, ob}, missing, singleDayData };
}

function showDashSkeleton(){
  const dashSummaryEl = document.getElementById('dashSummary');
  const dashChartEl   = document.getElementById('dashChart');
  if (dashSummaryEl) {
    dashSummaryEl.innerHTML = `
      <div class="dash-skel-grid">
        <div class="dash-skel-stat"><div class="skel-line w55 thin"></div><div class="skel-line w70" style="height:22px;margin-top:6px;border-radius:6px"></div></div>
        <div class="dash-skel-stat"><div class="skel-line w55 thin"></div><div class="skel-line w70" style="height:22px;margin-top:6px;border-radius:6px"></div></div>
        <div class="dash-skel-stat"><div class="skel-line w55 thin"></div><div class="skel-line w70" style="height:22px;margin-top:6px;border-radius:6px"></div></div>
        <div class="dash-skel-stat"><div class="skel-line w55 thin"></div><div class="skel-line w70" style="height:22px;margin-top:6px;border-radius:6px"></div></div>
        <div class="dash-skel-stat dash-skel-full"><div class="skel-line w45 thin"></div><div class="skel-line w80" style="height:22px;margin-top:6px;border-radius:6px"></div></div>
      </div>`;
  }
  if (dashChartEl) {
    dashChartEl.innerHTML = `
      <div class="dash-skel-chart">
        <div class="dash-skel-bars">
          ${[55,80,40,90,65,75,50,85,45,70,95,60].map(h =>
            `<div class="dash-skel-bar" style="height:${h}%"></div>`
          ).join('')}
        </div>
        <div class="dash-skel-xaxis">
          ${Array.from({length:6},()=>`<div class="skel-line" style="width:20px;height:8px"></div>`).join('')}
        </div>
      </div>`;
  }
}

// Fetch totals for a date range and render dashboard
let _rangeReqId = 0;
let _lastRangeSnapshot = null;
async function fetchRangeTotals(startISO, endISO, { silent = false } = {}){
  const reqId = ++_rangeReqId;
  const days = datesBetween(startISO, endISO);

  // Instant render from cache — no loading state when any day is cached
  const cached = computeRangeTotals(days);
  const rangeKey = `${startISO}..${endISO}`;
  if (silent && _lastRangeSnapshot?.range === rangeKey) {
    // Live update: keep the last full chart visible while fresh data is fetched
    renderDashboard(_lastRangeSnapshot.dayTotals, _lastRangeSnapshot.aggs, false, _lastRangeSnapshot.singleDayData);
  } else if (cached.missing.length === days.length) {
    showDashSkeleton();
  } else {
    renderDashboardIfChanged(cached.dayTotals, cached.aggs, cached.singleDayData, rangeKey);
  }
  if (cached.missing.length === 0) return;

  // Fetch only uncached days in parallel batches, then swap in the complete data
  try {
    for (let i = 0; i < cached.missing.length; i += 10) {
      const batch = cached.missing.slice(i, i + 10);
      const snaps = await Promise.all(
        batch.map(d => db.ref(dayRoot(d)).get().then(s => ({ d, data: s.val() || {} })))
      );
      if (reqId !== _rangeReqId) return; // newer range selected
      snaps.forEach(({ d, data }) => _saveToCache(d, data));
    }
  } catch (_) {
    // Keep whatever cached data is already on screen
  }
  if (reqId !== _rangeReqId) return;
  const fresh = computeRangeTotals(days);
  renderDashboardIfChanged(fresh.dayTotals, fresh.aggs, fresh.singleDayData, rangeKey);
}

// Re-render the dashboard for whatever date range is currently selected (live updates)
function refreshDashboardRange({ silent = false } = {}){
  const s = document.getElementById('dashStart')?.value;
  const e = document.getElementById('dashEnd')?.value;
  if (s && e) fetchRangeTotals(s, e, { silent });
}

// Only replay the draw-on animation when the plotted data actually changes
let _lastChartKey = '';
function renderDashboardIfChanged(dayTotals, aggs, singleDayData = null, range = ''){
  const key = singleDayData
    ? `day:${dayTotals[0]?.date}:${JSON.stringify(singleDayData.in || {})}:${JSON.stringify(singleDayData.out || {})}`
    : dayTotals.map(d => `${d.date}:${d.in}:${d.out}:${d.gpay}`).join('|');
  const animate = key !== _lastChartKey;
  _lastChartKey = key;
  _lastRangeSnapshot = { range, dayTotals, aggs, singleDayData };
  renderDashboard(dayTotals, aggs, animate, singleDayData);
}

// Render small stats and mini SVG chart
function renderDashboard(dayTotals, aggs, animate = false, singleDayData = null){
  const dashSummary = document.getElementById('dashSummary');
  let {aggIn, aggOut, aggG, ob} = aggs;
  // aggIn already excludes Opening Balance
  const net = aggIn - aggOut - aggG;
  dashSummary.innerHTML = `
    <div class="dash-range-label">Range: ${dayTotals.length} day${dayTotals.length !== 1 ? 's' : ''}</div>
    <div class="dash-stats-grid">
      <div class="dash-stat-box in">
        <div class="dash-stat-label">RANGE IN</div>
        <div class="dash-stat-val tod-in">₹${aggIn.toLocaleString()}</div>
      </div>
      <div class="dash-stat-box out">
        <div class="dash-stat-label">RANGE OUT</div>
        <div class="dash-stat-val tod-out">₹${aggOut.toLocaleString()}</div>
      </div>
      <div class="dash-stat-box ob">
        <div class="dash-stat-label">Opening Balance</div>
        <div class="dash-stat-val tod-ob">₹${ob.toLocaleString()}</div>
      </div>
      <div class="dash-stat-box gpay">
        <div class="dash-stat-label">GPAY (IN)</div>
        <div class="dash-stat-val tod-gp-in">₹${aggG.toLocaleString()}</div>
      </div>
      <div class="dash-stat-box net full">
        <div class="dash-stat-label">NET (IN − OUT − GPay)</div>
        <div class="dash-stat-val tod-tot">₹${net.toLocaleString()}</div>
      </div>
    </div>
  `;

  // prepare points for line chart (net per day)
  const nets = dayTotals.map(d=> (d.in - d.out));
  const labels = dayTotals.map(d=>d.date.slice(5)); // MM-DD
  // mine
  const fullscreenChart=document.querySelector('.fullscreenChart')
drawSparklineFullscreen(fullscreenChart, nets, [], labels, animate)
  
  const chartEl = document.querySelector('#dashChart');
  const chartElSvg = document.querySelector('#dashChart');

  chartElSvg.onclick=()=>{
  location.href='./dashboard'
  //  mainView.style.display='none';
   // chartView.style.display='block';
   // document.querySelector('.card.dboard').style.display='none';
   // showFullChart(dayTotals)
   $('.loader').classList.remove('off')
  }
if (dayTotals.length > 0) {
  if (singleDayData) {
    drawDayTimeline(chartEl, singleDayData, dayTotals[0].date, animate);
  } else {
    drawSparkline(
      chartEl,
      dayTotals.map(d => d.in), // blue = income
      dayTotals.map(d => d.out), // red = expense
      dayTotals.map(d => d.date),
      animate
    );
  }
} else {
  chartEl.innerHTML = "<p style='text-align:center;color:#999;'>Not enough data to plot chart</p>";
}
}


// BACK button handler
document.getElementById('backToMain').addEventListener('click', ()=>{
  chartView.style.display='none';
  mainView.style.display='block';
  document.querySelector('.card.dboard').style.display='block';
});

// When dashboard chart clicked → open full chart view with same data
function showFullChart(dayTotals){
  document.getElementById('chartView').style.display='block';
  mainView.style.display='none';
  
  const fullContainer = document.getElementById('fullChart');
  fullContainer.innerHTML = "<div>Loading chart...</div>";

  setTimeout(()=>{
    drawSparkline(fullContainer,
      dayTotals.map(d=>d.in),
      dayTotals.map(d=>d.out),
      dayTotals.map(d=>d.date)
    );
  },100);
}

document.getElementById('backToMain').onclick=()=>{
  document.getElementById('chartView').style.display='none';
  mainView.style.display='block';
};

// Smooth left-to-right SVG line reveal + staggered dot pop-in
function animateSparkline(container, { duration = 700, dotDelay = 220, dotStagger = 28 } = {}) {
  if (!container || typeof container.querySelector !== 'function') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

  container.querySelectorAll('.chart-line').forEach((line, idx) => {
    if (typeof line.animate !== 'function') return;
    line.style.strokeDasharray = '1';
    line.style.strokeDashoffset = '1';
    line.animate(
      [{ strokeDashoffset: '1' }, { strokeDashoffset: '0' }],
      { duration, delay: idx * 80, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
    );
  });

  container.querySelectorAll('.chart-dot').forEach((dot, idx) => {
    if (typeof dot.animate !== 'function') return;
    dot.animate(
      [{ opacity: 0, transform: 'scale(0.6)' }, { opacity: 1, transform: 'scale(1)' }],
      { duration: 220, delay: dotDelay + idx * dotStagger, easing: 'ease-out', fill: 'backwards' }
    );
  });
}

const escapeChartText = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[ch]));

// Cumulative IN / OUT timeline across a single day, plotted from each entry's ts
function drawDayTimeline(container, data, dateISO, animate = false) {
  const events = [];
  ['in', 'out'].forEach(type => {
    Object.values(data?.[type] || {}).forEach(r => {
      if (String(r?.name || '').trim().toLowerCase() === 'opening balance') return;
      const ts = Number(r?.ts) || 0;
      const amount = Number(r?.amount || 0) + (type === 'in' ? Number(r?.gpay || 0) : 0);
      if (!ts || amount <= 0) return;
      events.push({ ts, type, amount, name: r.name });
    });
  });
  events.sort((a, b) => a.ts - b.ts);

  if (events.length === 0) {
    container.innerHTML = "<p style='text-align:center;color:#999;'>No entries to plot for this day</p>";
    return;
  }

  const rect = container.getBoundingClientRect();
  const w = rect.width, pad = 10;
  const h = rect.width * 0.45;
  const top = pad, bottom = h - 35;

  const dayStart = new Date(`${dateISO}T00:00:00`).getTime();
  const dayEnd = dayStart + 24 * 3600000;
  const winStart = Math.max(dayStart, events[0].ts - 30 * 60000);
  const winEnd = Math.min(dayEnd, Math.max(events[events.length - 1].ts + 30 * 60000, winStart + 3600000));
  const span = winEnd - winStart;

  const points = [{ ts: winStart, in: 0, out: 0 }];
  let cumIn = 0, cumOut = 0;
  events.forEach(e => {
    if (e.type === 'in') cumIn += e.amount; else cumOut += e.amount;
    points.push({ ts: e.ts, in: cumIn, out: cumOut, event: e });
  });
  points.push({ ts: winEnd, in: cumIn, out: cumOut });

  const max = Math.max(1, cumIn, cumOut);
  const scaleX = ts => pad + ((ts - winStart) / span) * (w - 2 * pad);
  const scaleY = v => bottom - (v / max) * (bottom - top);
  const makePath = key => points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${scaleX(p.ts)} ${scaleY(p[key])}`).join(' ');

  // Horizontal grid + local hour ticks
  const gridLines = [];
  for (let i = 0; i <= 4; i++) {
    const y = top + (i * (bottom - top) / 4);
    gridLines.push(`<line x1='${pad}' y1='${y}' x2='${w - pad}' y2='${y}' stroke='#ccc' stroke-width='1' stroke-dasharray='3,3'/>`);
  }
  const stepMs = span > 10 * 3600000 ? 3 * 3600000 : span > 6 * 3600000 ? 2 * 3600000 : 3600000;
  const firstHourDate = new Date(winStart);
  firstHourDate.setMinutes(0, 0, 0);
  firstHourDate.setHours(firstHourDate.getHours() + 1);
  for (let t = firstHourDate.getTime(); t <= winEnd; t += stepMs) {
    const x = scaleX(t);
    const hourLabel = new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', hour12: true });
    gridLines.push(`
      <line x1='${x}' y1='${top}' x2='${x}' y2='${bottom}' stroke='#ddd' stroke-width='1' stroke-dasharray='3,3'/>
      <text x='${x}' y='${h - 10}' font-size='10' text-anchor='middle' fill='#666'>${hourLabel}</text>
    `);
  }

  // Dots + values at each transaction's exact time
  const dots = [];
  points.forEach(p => {
    if (!p.event) return;
    const e = p.event;
    const x = scaleX(p.ts);
    const y = scaleY(e.type === 'in' ? p.in : p.out);
    const color = e.type === 'in' ? '#0BA2FF' : '#FF4D4D';
    const timeLabel = new Date(e.ts).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
    const tip = `${e.name || ''} • ${timeLabel} • ₹${e.amount}`;
    const textWidth = String(e.amount).length * 6;
    dots.push(`
      <g class='chart-dot'>
        <title>${escapeChartText(tip)}</title>
        ${e.type === 'in' ? `<rect x='${x - textWidth/2 - 4}' y='${y - 17}' width='${textWidth + 8}' height='14' fill='#E8EAFF' rx='3'/>` : ''}
        <circle cx='${x}' cy='${y}' r='3' fill='${color}'/>
        <text x='${x}' y='${y - 6}' font-size='10' text-anchor='middle' fill='${color}'>${e.amount}</text>
      </g>
    `);
  });

  const strokeWidth = Math.max(1, Math.min(window.innerWidth / 200, 10));
  container.innerHTML = `
    <svg width='${w}' height='${h}' viewBox='0 0 ${w} ${h}' xmlns='http://www.w3.org/2000/svg'>
      ${gridLines.join('\n')}
      <path class='chart-line' pathLength='1' d='${makePath('in')}' fill='none' stroke='#0BA2FF' stroke-width='${strokeWidth}' stroke-linejoin='round' stroke-linecap='round'/>
      <path class='chart-line' pathLength='1' d='${makePath('out')}' fill='none' stroke='#FF4D4D' stroke-width='${strokeWidth}' stroke-linejoin='round' stroke-linecap='round'/>
      ${dots.join('\n')}
    </svg>
  `;
  if (animate) animateSparkline(container, { duration: 700, dotDelay: 220, dotStagger: 40 });
}

// Draw a simple SVG sparkline inside container
// Draw a dual-line SVG sparkline (Income + Expense)
function drawSparkline(container, valuesIn, valuesOut, labels, animate = false) {
  if (!valuesIn?.length && !valuesOut?.length) return;

  const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const len = Math.max(valuesIn?.length || 0, valuesOut?.length || 0);
  const safeIn  = Array.from({length: len}, (_, i) => num(valuesIn?.[i]));
  const safeOut = Array.from({length: len}, (_, i) => num(valuesOut?.[i]));

  const rect = container.getBoundingClientRect();
  const w = rect.width, pad = 10;
  const h = rect.width * 0.45; // slightly more height for bottom labels

  const allValues = [...safeIn, ...safeOut];
  const max = Math.max(...allValues, 1);
  const min = Math.min(...allValues, 0);

  const scaleY = v => pad + (1 - (v - min)/(max - min || 1))*(h - 35); // 35 = space for labels
  const scaleX = i => pad + (i * (w - 2*pad) / (len - 1 || 1));

  const makePath = vals => vals
    .map((v,i) => `${i===0 ? 'M' : 'L'} ${scaleX(i)} ${scaleY(v)}`)
    .join(' ');

  const pathIn  = makePath(safeIn);
  const pathOut = makePath(safeOut);

  // GRID LINES + LABELS
  const gridLines = [];
  const bottomLabelY = h - 10;

  const gridH = 4;
  for (let i=0; i<=gridH; i++) {
    const y = pad + (i * ((h - 35) - pad) / gridH);
    gridLines.push(`
      <line x1='${pad}' y1='${y}' x2='${w - pad}' y2='${y}'
        stroke='#ccc' stroke-width='1' stroke-dasharray='3,3'/>
    `);
  }

  for (let i = 0; i < len; i++) {
  const x = scaleX(i);

  gridLines.push(`
    <line 
      x1='${x}' 
      y1='${pad}' 
      x2='${x}' 
      y2='${h - 25}' 
      stroke='#ddd' 
      stroke-width='1' 
      stroke-dasharray='3,3'
    />
  `);

  // show date below
  if (labels?.[i]) {
  const day = new Date(labels[i]).getDate();
  gridLines.push(`
    <text 
      x='${x}' 
      y='${h - 10}' 
      font-size='10' 
      text-anchor='middle' 
      fill='#666'
    >
      ${day}
    </text>
  `);
}
}

  // DOTS + VALUE LABELS (safeIn)
  const dots = [];
  safeIn.forEach((v, i) => {
    const x = scaleX(i), y = scaleY(v);

    const textWidth = String(v).length * 6;
    const rectX = x - textWidth/2 - 4;
    const rectY = y - 17;
    const rectW = textWidth + 8;
    const rectH = 14;

    dots.push(`
      <g class='chart-dot'>
        <rect x='${rectX}' y='${rectY}' width='${rectW}' height='${rectH}'
          fill='#E8EAFF' rx='3'/>
        <circle cx='${x}' cy='${y}' r='3' fill='#0BA2FF'/>
        <text x='${x}' y='${y - 6}' font-size='10' text-anchor='middle' fill='#0BA2FF'>${v}</text>
      </g>
    `);
  });

  // DOTS for OUT
  safeOut.forEach((v, i) => {
    const x = scaleX(i), y = scaleY(v);
    dots.push(`
      <g class='chart-dot'>
        <circle cx='${x}' cy='${y}' r='3' fill='#FF4D4D'/>
        <text x='${x}' y='${y - 6}' font-size='10' text-anchor='middle' fill='#FF4D4D'>${v}</text>
      </g>
    `);
  });

  const strokeWidth = Math.max(1, Math.min(window.innerWidth / 200, 10));

  const svg = `
    <svg width='${w}' height='${h}' viewBox='0 0 ${w} ${h}' xmlns='http://www.w3.org/2000/svg'>
      ${gridLines.join('\n')}
      <path class='chart-line' pathLength='1' d='${pathIn}' fill='none' stroke='#0BA2FF' stroke-width='${strokeWidth}' stroke-linejoin='round' stroke-linecap='round'/>
      <path class='chart-line' pathLength='1' d='${pathOut}' fill='none' stroke='#FF4D4D' stroke-width='${strokeWidth}' stroke-linejoin='round' stroke-linecap='round'/>
      ${dots.join('\n')}
    </svg>
  `;

  container.innerHTML = svg;
  if (animate) animateSparkline(container, { duration: 700, dotDelay: 240, dotStagger: 28 });
}


function drawSparklineFullscreen(container, valuesIn, valuesOut, labels, animate = false) {
  if (!valuesIn?.length && !valuesOut?.length) return;

  const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const len = Math.max(valuesIn?.length || 0, valuesOut?.length || 0);
  const safeIn = Array.from({ length: len }, (_, i) => num(valuesIn?.[i]));
  // valuesOut is optional: the fullscreen net chart has a single line.
  const safeOut = Array.from({ length: valuesOut?.length || 0 }, (_, i) => num(valuesOut?.[i]));

  const svgW = window.innerHeight * 1.8; // landscape width
  const svgH = window.innerWidth * 0.9;  // proportional height
  const pad = 40;

  const allValues = [...safeIn, ...safeOut];
  const max = Math.max(...allValues, 1);
  const min = Math.min(...allValues, 0);

  const scaleY = v => pad + (1 - (v - min) / (max - min || 1)) * (svgH - 2 * pad);
  const scaleX = i => pad + (i * (svgW - 2 * pad) / (len - 1 || 1));

  const makePath = vals => vals.map((v, i) => `${i === 0 ? 'M' : 'L'} ${scaleX(i)} ${scaleY(v)}`).join(' ');

  const pathIn = makePath(safeIn);
  const pathOut = makePath(safeOut);

  // grid lines
  const gridLines = [];
  for (let i = 0; i <= 4; i++) {
    const y = pad + (i * (svgH - 2 * pad) / 4);
    gridLines.push(`<line x1='${pad}' y1='${y}' x2='${svgW - pad}' y2='${y}' stroke='#ddd' stroke-dasharray='4,4' />`);
  }

  // dots with values
  const dots = [];
  safeIn.forEach((v, i) => {
    const x = scaleX(i), y = scaleY(v);
    dots.push(`
      <g class='chart-dot'>
        <circle cx='${x}' cy='${y}' r='6' fill='#0BA2FF'/>
        <text x='${x}' y='${y - 10}' font-size='24' text-anchor='middle' fill='#0BA2FF' font-weight='bold'>${v}</text>
      </g>
    `);
  });
  
  safeOut.forEach((v, i) => {
    const x = scaleX(i), y = scaleY(v);
    dots.push(`
      <g class='chart-dot'>
        <circle cx='${x}' cy='${y}' r='6' fill='#FF4D4D'/>
        <text x='${x}' y='${y - 10}' font-size='24' text-anchor='middle' fill='#FF4D4D' font-weight='bold'>${v}</text>
      </g>
    `);
  });
  
  const svg = `
    <svg width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}" xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="0" width="${svgW}" height="${svgH}" fill="transparent"/>
      ${gridLines.join('\n')}
      <path class='chart-line' pathLength='1' d="${pathIn}" fill="none" stroke="#0BA2FF" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>
      <path class='chart-line' pathLength='1' d="${pathOut}" fill="none" stroke="#FF4D4D" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>
      ${dots.join('\n')}
    </svg>
  `;

  container.innerHTML = svg;
  if (animate) animateSparkline(container, { duration: 900, dotDelay: 320, dotStagger: 45 });
}



// Inject dashboard UI into the page (top area)

if (username || fullname) {
  
(function addDashboardUI(){


  const container = document.querySelector('#app');
  const dashCard = document.createElement('div');
  dashCard.className = 'card dboard';
  dashCard.style.marginBottom='12px';
  dashCard.style.marginTop='12px'
  dashCard.innerHTML = `
    <h3 style='margin-bottom: 20px;'><i class="fa-solid fa-arrow-trend-up"></i> Dashboard</h3>
<div class="fliter-btns">
  <div class="date-row">
    <label class="small">
      Start:
      <input type="date" id="dashStart">
    </label>

    <label class="small">
      End:
      <input type="date" id="dashEnd">
    </label>
  </div>

  <div class="quick-row">
    <button id="dashLoad" style="padding:8px 10px; display:none;">Load</button>

    <button id="dashToday" class="link">Today</button>

    <button id="dashThisMonth" class="link">This Month</button>
  </div>
</div>


    <div style='display:flex;gap:12px;align-items:flex-start; margin-top: 14px'>
      <div id='dashSummary' style='flex:1'>
      <div class="dash-skel-grid">
        <div class="dash-skel-stat"><div class="skel-line w55 thin"></div><div class="skel-line w70" style="height:22px;margin-top:6px;border-radius:6px"></div></div>
        <div class="dash-skel-stat"><div class="skel-line w55 thin"></div><div class="skel-line w70" style="height:22px;margin-top:6px;border-radius:6px"></div></div>
        <div class="dash-skel-stat"><div class="skel-line w55 thin"></div><div class="skel-line w70" style="height:22px;margin-top:6px;border-radius:6px"></div></div>
        <div class="dash-skel-stat"><div class="skel-line w55 thin"></div><div class="skel-line w70" style="height:22px;margin-top:6px;border-radius:6px"></div></div>
        <div class="dash-skel-stat dash-skel-full"><div class="skel-line w45 thin"></div><div class="skel-line w80" style="height:22px;margin-top:6px;border-radius:6px"></div></div>
      </div>
      </div>
      <div id='dashChart' style='width:420px;height:120px'>
      
      <div class="dash-skel-chart">
        <div class="dash-skel-bars">
          ${[55,80,40,90,65,75,50,85,45,70,95,60].map(h =>
            `<div class="dash-skel-bar" style="height:${h}%"></div>`
          ).join('')}
        </div>
        <div class="dash-skel-xaxis">
          ${Array.from({length:6},()=>`<div class="skel-line" style="width:20px;height:8px"></div>`).join('')}
        </div>
      </div>
      
      </div>
    </div>
  `;
  container.insertBefore(dashCard, container.firstChild);

  // attach handlers
  $('#dashLoad').onclick=()=>{
    const s = document.getElementById('dashStart').value;
    const e = document.getElementById('dashEnd').value;
    if(!s||!e) return showTopToast('Pick start and end date', 'warning');
    attachRangeListeners(s,e);
    fetchRangeTotals(s,e);
  }
  document.getElementById('dashToday').addEventListener('click', ()=>{
    const t = isoDate(new Date());
    document.getElementById('dashStart').value = t; document.getElementById('dashEnd').value = t;
    attachRangeListeners(t,t);
    fetchRangeTotals(t,t);
  });
  document.getElementById('dashThisMonth').addEventListener('click', ()=>{
    const d = new Date(); const start = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-01`;
    const end = isoDate(d);
    document.getElementById('dashStart').value = start; document.getElementById('dashEnd').value = end;
    attachRangeListeners(start,end);
    fetchRangeTotals(start,end);
  });
})();
} // username || fullname
// ------------------------ END DASHBOARD ------------------------




console.log(username || 'unknown user')

// ── Range-scoped realtime listeners (compat SDK only) ──
// index.html loads Firebase v9.22.2 COMPAT scripts (firebase-database-compat.js),
// and `db` above comes from that: `firebase.database()`. The previous version of
// this fix used the MODULAR v12 SDK's query()/orderByKey()/onChildAdded() on that
// same compat `db` object — mixing two different SDK builds like that is what
// caused "INTERNAL ASSERT FAILED: KeyIndex.isDefinedOn not expected to be called."
// This version stays 100% on the compat API (same style as db.ref(...) used
// everywhere else in this file), so there's no cross-SDK mismatch.
//
// Original bug this replaces: onChildAdded/Changed/Removed on the ENTIRE user
// tree (every date, forever). Once enough history piled up, Firebase's internal
// snapshot diffing recursed over every node under that path and blew the JS
// call stack ("Maximum call stack size exceeded"). Fix: only watch the date
// range currently shown on the dashboard, and re-point the listeners whenever
// that range changes.
let _rangeQueryRef = null;
let _onRangeAdded = null, _onRangeChanged = null, _onRangeRemoved = null, _onRangeReady = null;
let _rangeListenersReady = false;

function attachRangeListeners(startISO, endISO) {
  if (!startISO || !endISO) return;

  // detach the previous range's listeners before attaching new ones
  if (_rangeQueryRef) {
    if (_onRangeAdded)   _rangeQueryRef.off('child_added', _onRangeAdded);
    if (_onRangeChanged) _rangeQueryRef.off('child_changed', _onRangeChanged);
    if (_onRangeRemoved) _rangeQueryRef.off('child_removed', _onRangeRemoved);
    if (_onRangeReady)   _rangeQueryRef.off('value', _onRangeReady);
  }

  _rangeListenersReady = false;
  _rangeQueryRef = db.ref(`/${username}`).orderByKey().startAt(startISO).endAt(endISO);
  // child_added also fires for existing days on attach — ignore that initial burst
  const onLiveChange = (snap) => {
    if (!_rangeListenersReady) return;
    debouncedRefresh(snap?.key);
  };
  _onRangeAdded   = onLiveChange;
  _onRangeChanged = onLiveChange;
  _onRangeRemoved = onLiveChange;
  _onRangeReady   = () => { _rangeListenersReady = true; };

  _rangeQueryRef.on('child_added',   _onRangeAdded);
  _rangeQueryRef.on('child_changed', _onRangeChanged);
  _rangeQueryRef.on('child_removed', _onRangeRemoved);
  _rangeQueryRef.once('value',       _onRangeReady);
}
// simple toast function
function showToast(msg) {
  let toast = document.createElement("div");
  toast.textContent = msg;
  toast.style.position = "fixed";
  toast.style.bottom = "2rem";
  toast.style.left = "50%";
  toast.style.transform = "translateX(-50%)";
  toast.style.background = "#fff";
  toast.style.color = "#34A853";
  toast.style.padding = "0.8rem 1.6rem";
  toast.style.borderRadius = "2rem";
  toast.style.boxShadow = "0 4px 20px rgba(0,0,0,0.2)";
  toast.style.fontWeight = "500";
  toast.style.fontSize='13px';
  toast.style.zIndex = "9999";
  toast.style.opacity = "0";
  toast.style.transition = "opacity 0.3s ease";
  document.body.appendChild(toast);

  requestAnimationFrame(() => {
    toast.style.opacity = "1";
  });

  setTimeout(() => {
    toast.style.opacity = "0";
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}


// Top toast alert
function showTopToast(msg, bg='_') {
  const toast = document.createElement("div");
  toast.classList.add('topToast', bg || '_')
  toast.textContent = msg;

  
  toast.style.background = bg;
  

  document.body.appendChild(toast);

  requestAnimationFrame(() => {
    toast.style.opacity = "1";
    toast.style.transform = "translateX(-50%) translateY(10px)";
  });

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateX(-50%) translateY(0)";
    setTimeout(() => toast.remove(), 300);
  }, 2500);
}

// reload + toast
function refreshDashboard(type) {
  refreshDashboardRange({ silent: true });
 type==='Deleted'?showToast(`${type}`):''
 
 
 const buttons = document.querySelectorAll('#in, #out, #all, #bin');

buttons.forEach(btn => {
  btn.classList.remove("active");
});

//document.querySelector('#in').classList.add("active");

}



// Debounce helper function
function debounce(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}

// Debounced live refresh: invalidate every changed day's cache and redraw the chart
const _pendingCacheInvalidations = new Set();
const debouncedRefresh = debounce((changedDateISO) => {
  if (changedDateISO) _pendingCacheInvalidations.add(changedDateISO);
  _pendingCacheInvalidations.forEach(d => _invalidateCache(d));
  _pendingCacheInvalidations.clear();
  refreshDashboardRange({ silent: true });
}, 250);


// realtime watchers
if (username && fullname) {

//debouncedRefresh('added')

// Event listeners with debounce



} else {
  console.log("not signed in")
}


// Auto add common entries 

const outDesc = entryFormOut.querySelector('#desc');
outDesc.oninput = e => {
  const val = outDesc.value.trim().toLowerCase();
  const amount = entryFormOut.querySelector('#amount');

  // Default reset
  amount.value = '';

  if (val === 'kuri') {
    amount.value = 400;
    return;
  }

  if (val === 'tea') {
    // base amount
    amount.value = 50;

    // special rule for "mobifixer chengamanad"
    if (username.toLowerCase() === 'mobifixer chengamanad') {
      amount.value = 100;
    }
  }
  
  if (val === 'bus') {
    amount.value = 20;
  }
};






function getDeviceInfo() {
  return {
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    time: new Date().toISOString(),
  };
}







// ----------------------


// ----------------------
// Save (Backup New Dates)
// ----------------------
const saveData = async () => {
  const rootRef = db.ref(username);
  const snapshot = await rootRef.get();
  const data = snapshot.val() || {};
if(!data){alert('no data detect')}
 // console.log("Fetched:", data);

  const firebaseDates = Object.keys(data);

  let backup = JSON.parse(localStorage.getItem("cashbook_backup") || "{}");
  const localDates = Object.keys(backup);

  const newDates = firebaseDates.filter(d => !localDates.includes(d));

if (newDates.length < 0) {
  //  console.log("New dates found:", newDates);

    

    
    showTopToast("Data missing", 'error');
  }
  
  if (newDates.length > 0) {
    console.log("New dates found:", newDates);

    newDates.forEach(date => {
      backup[date] = data[date];
    });

    localStorage.setItem("cashbook_backup", JSON.stringify(backup));
    showTopToast("New entries backed up", 'info');
  }
  
  
};




// ----------------------
// Full Sync Pipeline
// ----------------------
const syncCashbook = async () => {
  await saveData();
};


// ----------------------
// Run Once Per Day
// ----------------------
function shouldRunToday() {
  const today = isoDate(new Date());
  const lastRun = localStorage.getItem("cashbook_last_sync");

  if (lastRun === today) return false;

  localStorage.setItem("cashbook_last_sync", today);
  return true;
}

if (shouldRunToday()) {
  // syncCashbook();
  showTopToast("Daily sync completed");
}

if(username)syncCashbook();else showTopToast("Welcome back!")




// input animation 

document.querySelectorAll('input').forEach(inp => {
  inp.addEventListener("input", () => {
    inp.classList.remove("pop-anim");
    void inp.offsetWidth;     // reflow trigger
    inp.classList.add("pop-anim");
    
    
      vibrate(15);   // short, crisp, non-annoying
    
  });
});


username || fullname ?
$('.dboard').onchange=()=>$('#dashLoad').onclick()
: null;





       
       
       
       
       
       const MAX_INACTIVE_TIME_MS = 10 * 60 * 1000;

let timeoutID;

/**
 * 
 */
function startInactivityTimer() {
// clear current time 
    clearTimeout(timeoutID);

    // set new time 
    timeoutID = setTimeout(() => {
        console.warn('10 over, reloading');
        
        showTopToast('Session Timeout, Reloading', 'warning')
        window.location.reload(); 
        
    }, MAX_INACTIVE_TIME_MS);
}

/**
 * user here -> update timer
 */
function resetInactivityTimer() {
    // clear timer, then start new 
    clearTimeout(timeoutID);
    startInactivityTimer();
    // console.log('inactivity reseted.');
}

/**
 * 
 */
function setupInactivityDetection() {
    // reset while ->
    window.addEventListener('mousemove', resetInactivityTimer);
    window.addEventListener('mousedown', resetInactivityTimer);
    window.addEventListener('keypress', resetInactivityTimer);
    window.addEventListener('scroll', resetInactivityTimer);
    window.addEventListener('touchstart', resetInactivityTimer); // mobile touch

    // page load-> start timer
    startInactivityTimer(); 
    
    console.info('activity trancing, timeout: ' + (MAX_INACTIVE_TIME_MS / 60000) + ' minute.');
}

// start
setupInactivityDetection();


const SESSION_ID =
  sessionStorage.getItem('session_id') ||
  (() => {
    const id = Date.now() + '_' + Math.random().toString(36).slice(2);
    sessionStorage.setItem('session_id', id);
    return id;
  })();


// error handling 

window.onerror = (message, source, lineno, colno, error) => {
  
  const ref = firebase.database()
    .ref(`/logs/errors/users/${username || 'unknkwn'}/${SESSION_ID}`)
    .push();

  ref.set({
    type: 'window_error',
    message: String(message),
    source,
    line: lineno,
    column: colno,
    stack: error?.stack || null,
    user: {
      username,
      fullname
    },
    userAgent: navigator.userAgent,
    createdAt: Date.now()
  });
    
    console.error(`Error: ${message}`);
    showOverlay({title: 'Global Error', desc:`${message}. <br>
    ${error}. <br> 
    line: ${lineno}`, important:false})
    return true;
};



window.addEventListener('unhandledrejection', (event) => {
  
  const ref = firebase.database()
    .ref(`/logs/errors/users/${username || 'unknown'}/${SESSION_ID}`)
    .push();

  ref.set({
    type: 'unhandled_promise',
    reason: String(event.reason),
    stack: event.reason?.stack || null,
    user: {
      username,
      fullname
    },
    userAgent: navigator.userAgent,
    createdAt: Date.now()
  });
  
  
    // 'event' 'event.reason'.
    console.error('Promise rejection (unhandled):', event.reason);
    showOverlay({title: 'Promise rejection', desc:`${event.reason} `, important:false})

 const confirmBtn = document.getElementById('confirmBtn');
const cancelBtn = document.getElementById('cancelBtn');
confirmBtn.style.display='none'

cancelBtn.onclick=()=>{
  hideOverlay()
  confirmBtn.style.display='block'
}
    
    // (preventing default), 'Unhandled Rejection' 
    event.preventDefault(); 
});






const setGoalDataToDb= async (note, amount, currentDate)=>{
  const goalRef = db.ref(`${username}/goals/${currentDate}`);
        await goalRef.set({
            targetAmount: amount,
            note: note || '',
            setAt: new Date().toLocaleString("en-IN"),
            lastUpdatedBy: fullname || 'unknown'
        });
        
                // set to Localstorage
        localStorage.setItem('isUserViewGoalAlert', 'no')

        // 4. Success Feedback
        showTopToast("Daily goal set successfully! 🎯");
        
        // Optional: Update UI to show the new goal immediately
        // updateGoalUI(amount); 
        $('#target').innerHTML = amount
}

$('#setGoal').onclick = async () => {
    try {
        // 1. Get input from user using a custom popup
        const goalData = await askUserForGoal({
            title: 'Set Daily Goal',
            currentDate: currentDate // Display the date in popup if needed
        });

        // If user cancelled
        if (!goalData) return;

        // 2. Validate Amount
        const amount = parseFloat(goalData.amount);
        if (isNaN(amount) || amount <= 0) {
            showTopToast("Please enter a valid amount.", 'warning');
            return;
        }

        // 3. Define the path: username/goals/YYYY-MM-DD
        // Using set() to overwrite if a goal already exists for today
        setGoalDataToDb(goalData.note, amount, currentDate)
        


    } catch (error) {
        console.error("Error setting goal:", error);
        showTopToast("Failed to set goal. Try again.", 'error');
    }
};

// --- HELPER FUNCTION: Popup for Goal ---
function askUserForGoal({ title, currentDate }) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'popup-overlay';

    overlay.innerHTML = `
      <div class="popup-box">
        <h3 class="popup-title">${title} <span style="font-size:0.8em; color:#666">(${currentDate})</span></h3>
        
        <label class="popup-label">Target Amount</label>
        <input type="number" id="goalAmount" class="popup-input" placeholder="e.g., 5000" autocomplete="off">
        
        <label class="popup-label">Note (Optional)</label>
        <input type="text" id="goalNote" class="popup-input" placeholder="e.g., Limit expenses" autocomplete="off">
        
        <div class="popup-actions">
          <button id="cancelGoalBtn" class="popup-btn popup-btn-cancel">Cancel</button>
          <button id="saveGoalBtn" class="popup-btn popup-btn-confirm" style="background-color: #10b981;">Set Goal</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    const amountInput = overlay.querySelector('#goalAmount');
    const noteInput = overlay.querySelector('#goalNote');
    const saveBtn = overlay.querySelector('#saveGoalBtn');
    const cancelBtn = overlay.querySelector('#cancelGoalBtn');

    setTimeout(() => amountInput.focus(), 50);

    const close = (data) => {
      overlay.remove();
      resolve(data);
    };

    saveBtn.onclick = () => {
        const amount = amountInput.value.trim();
        const note = noteInput.value.trim();
        if (!amount) {
            amountInput.style.borderColor = 'red';
            return;
        }
        close({ amount, note });
    };

    cancelBtn.onclick = () => close(null);
    
    // Allow Enter key on Amount input to jump to Note, and Enter on Note to Submit
    amountInput.onkeydown = (e) => {
        if (e.key === 'Enter') noteInput.focus();
        if (e.key === 'Escape') cancelBtn.click();
    };
    noteInput.onkeydown = (e) => {
        if (e.key === 'Enter') saveBtn.click();
        if (e.key === 'Escape') cancelBtn.click();
    };
  });
}








// ====================================================================
// !!! REQUIRED GLOBAL DEPENDENCIES DEFINITION !!!
// These variables and functions MUST be defined globally for setReminder to work.
// We are defining them here based on your existing code structure.
// ====================================================================

// Mock Variables (Replace with actual user/system data in production)


// Mock Toast Function (Replace with your actual UI notification function)

// Simple Mock for jQuery-style element selection. 
// Assumes the button with id 'setReminder' is available.


// Mock function for database reference (dbRef is now fully defined)
const dbRef = {
    ref: (path) => ({
        set: (data) => {
            return new Promise(resolve => {
                console.log(`\n============================================`);
                console.log(`[DBRef MOCK ACTION]: Data SET attempted.`);
                console.log(`[PATH]: ${path}`);
                console.log(`[DATA SAVED]:`, data);
                console.log(`============================================\n`);
                resolve();
            });
        }
    })
};

// ====================================================================
// 1. THE MAIN setReminder EXECUTION FUNCTION
// ====================================================================

/**
 * Function to set a daily reminder, mirroring the structure of the setGoal function,
 * utilizing the global dependencies and helper function.
 */
$('#setReminder').onclick = async () => {
    try {
        // 1. Get input from user using the custom popup
        const reminderData = await askUserForReminder({
            title: 'Set New Reminder',
            // Passing the nicely formatted current date for the popup header
            currentDate: new Date().toLocaleDateString("en-IN") 
        });
// gettime old func here



        // If user cancelled
        if (!reminderData) return;

        // 2. Validate essential inputs (Validation is also done inside the popup, but repeated here for safety)
        const reminderDate = reminderData.reminderDate; // YYYY-MM-DD
        const reminderTime = reminderData.reminderTime || getTime() ; // HH:MM
        const reminderTitle = reminderData.title;

        if (!reminderDate || !reminderTitle) {
            // This case should ideally not be hit if popup validation is strong
            showTopToast("Missing required reminder details (Date, Time, or Title).", 'warning');
            return;
        }

        // Combine date and time for full timestamp
        const fullReminderTime = `${reminderDate} ${reminderTime}`;


        // 3. Define the path and save to database (USING dbRef)
        // Path structure: username/reminders/YYYY-MM-DD (Reminder Date)/uniqueId
        const uniqueReminderKey = Date.now(); 
        // THIS LINE NOW USES THE DEFINED username and dbRef
        const reminderRefPath = db.ref(`${username}/reminders/${reminderDate}/${uniqueReminderKey}`);
        
        // Data structure to save
        await reminderRefPath.set({
            reminderTitle: reminderTitle,
            reminderDate: reminderDate, 
            reminderTime: reminderTime, 
            fullTimestamp: fullReminderTime,
            note: reminderData.note || '', 
            setAt: new Date().toLocaleString("en-IN"),
            lastUpdatedBy: fullname || 'unknown' // Uses defined fullname
        });
        
        // set to Localstorage 
        localStorage.setItem('hasNewReminderToday', 'yes');

        // 4. Success Feedback
        showTopToast(`Reminder "${reminderTitle}" set successfully for ${reminderDate} at ${reminderTime}! 🔔`);
        
    } catch (error) {
        // Error handling
        console.error("Error setting reminder:", error);
        // The console.error will show if variables like dbRef, username etc., were undefined.
        showTopToast("Failed to set reminder. Try again.", 'error');
    }
};

// ====================================================================
// 2. THE HELPER FUNCTION
// ====================================================================

/**
 * Displays a custom popup to ask the user for reminder details (What, Date, and Time).
 * @param {object} options - Configuration options.
 * @param {string} options.title - The title for the popup header.
 * @param {string} options.currentDate - The date to display in the header.
 * @returns {Promise<{title: string, reminderDate: string, reminderTime: string, note: string} | null>} - A promise that resolves with the reminder data or null if cancelled.
 */
function askUserForReminder({ title, currentDate }) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'popup-overlay'; 

    overlay.innerHTML = `
      <div class="popup-box">
        <h3 class="popup-title">${title} <span style="font-size:0.8em; color:#666">(${currentDate})</span></h3>
        
        <label class="popup-label">Reminder Title / What to do?</label>
        <input type="text" id="reminderTitle" class="popup-input" placeholder="e.g., Call the customer" autocomplete="off">
        
        <div style="display: flex; gap: 10px; margin-bottom: 10px;">
            <div style="flex: 1;">
                <label class="popup-label">Reminder Date</label>
                <input type="date" id="reminderDate" class="popup-input" style="width: 100%;">
            </div>
            <div style="flex: 1;">
                <label class="popup-label">Reminder Time</label>
                <input type="time" id="reminderTime" class="popup-input" style="width: 100%;">
            </div>
        </div>
        
        <label class="popup-label">Note (Optional Details)</label>
        <input type="text" id="reminderNote" class="popup-input" placeholder="e.g., Pending money" autocomplete="off">

        <div class="popup-actions">
          <button id="cancelReminderBtn" class="popup-btn popup-btn-cancel">Cancel</button>
          <button id="saveReminderBtn" class="popup-btn popup-btn-confirm" style="background-color: #f7931e;">Set Reminder</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    // Get input and button references
    const titleInput = overlay.querySelector('#reminderTitle');
    const dateInput = overlay.querySelector('#reminderDate');
    const timeInput = overlay.querySelector('#reminderTime');
    const noteInput = overlay.querySelector('#reminderNote');
    const saveBtn = overlay.querySelector('#saveReminderBtn');
    const cancelBtn = overlay.querySelector('#cancelReminderBtn');

    // Set default date to today for better UX
    dateInput.value = new Date().toISOString().slice(0, 10);
    
    // Focus on the first required input
    setTimeout(() => titleInput.focus(), 50);

    const close = (data) => {
      overlay.remove();
      resolve(data);
    };

    saveBtn.onclick = () => {
        const title = titleInput.value.trim();
        const reminderDate = dateInput.value.trim(); 
        const reminderTime = timeInput.value.trim(); 
        const note = noteInput.value.trim();
        
        // Basic validation: Title, Date, and Time are mandatory
        if (!title) {
            titleInput.style.borderColor = 'red';
            return;
        }
        if (!reminderDate) {
            dateInput.style.borderColor = 'red';
            return;
        }
        if (!reminderTime) {
            timeInput.style.borderColor = 'red';
           // return;
        }

        // Return the collected data
        close({ title, reminderDate, reminderTime, note });
    };

    cancelBtn.onclick = () => close(null);
    
    // Keyboard navigation logic
    titleInput.onkeydown = (e) => {
        if (e.key === 'Enter') dateInput.focus(); 
        if (e.key === 'Escape') cancelBtn.click();
    };
    dateInput.onkeydown = (e) => {
        if (e.key === 'Enter') timeInput.focus();
        if (e.key === 'Escape') cancelBtn.click();
    };
    timeInput.onkeydown = (e) => {
        if (e.key === 'Enter') noteInput.focus(); 
        if (e.key === 'Escape') cancelBtn.click();
    };
    noteInput.onkeydown = (e) => {
        if (e.key === 'Enter') saveBtn.click();
        if (e.key === 'Escape') cancelBtn.click();
    };
  });
}




// for fast transaction/reload
let wasHidden = false;

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") {
    wasHidden = true;
    
  }

  if (document.visibilityState === "visible" && wasHidden) {
    reloadBtn.click();
    wasHidden = false;
    
  }
});






function isReminderSeen(id){
  return localStorage.getItem('rem_seen_' + id) === 'yes';
}

function markReminderSeen(id){
  localStorage.setItem('rem_seen_' + id, 'yes');
}



function renderReminders(data){

  const keys = Object.keys(data);
  if(keys.length === 0) return;

  const arr = keys.map(k => ({ id: k, ...data[k] }));

  // earliest first
  arr.sort((a,b)=> a.reminderTime.localeCompare(b.reminderTime));

  // 🔍 find FIRST unseen reminder
  const r = arr.find(rem => !isReminderSeen(rem.id));

  // all reminders already seen → do nothing
  if(!r) return;

  showOverlay({
    title: r.reminderTitle,
    desc: `🕒 ${r.reminderTime}${r.note ? ' • ' + r.note : ''}`
  });

  // ✅ mark as seen immediately
  markReminderSeen(r.id);
}


const todayISO = new Date().toISOString().slice(0,10);
loadRemindersForDate(todayISO);



const EVENTS = [
  {
    name: 'Birthday',
    day: 27,
    month: 2,
    emojis: ['🎉', '🎂', '🎊'],
    burst: 3,
    maxCount: 60
  },
  {
    name: 'NewYear',
    day: 1,
    month: 1,
    emojis: ['🎆', '🎉','🍷', '✨'],
    burst: 4,
    maxCount: 80
  },
  {
    name: 'IndependenceDay',
    day: 15,
    month: 8,
    emojis: ['🇮🇳', '🎆', '🎉'],
    burst: 5,
    maxCount: 100
  },
  {
  name: 'ValentinesDay',
  day: 14,//14
  month: 2,//2
  emojis: ['❤️', '🥀',' 🍫', '✨'],
  burst: 2,
  maxCount: 40
},
 {
   name: "appAnniversary",
   day: 15,//15
   month: 9,//9
   emojis: ['<i class="fa-solid fa-code"></i>', '<i class="fa-brands fa-square-js js"></i>', "</>", '<i class="fa-solid fa-terminal"></i>', '<i class="fa-solid fa-web-awesome"></i>'],
   burst: 2,
   maxCount: 40
 },
 {
   name: 'christmass',
   day: 24,
   month: 12,
   emojis: ['<i class="fa-solid fa-star-of-life"></i>', '<i class="fa-solid fa-star-of-life"></i>', '<i class="fa-solid fa-star-of-life"></i>'],
   burst: 1,
   maxCount: 20
 },
  {
   name: 'christmass',
   day: 25,
   month: 12,
   emojis: ['<i class="fa-solid fa-star-of-life"></i>', '<i class="fa-solid fa-star-of-life"></i>', '<i class="fa-solid fa-star-of-life"></i>'],
   burst: 1,
   maxCount: 100
 },
  {
   name: 'christmass',
   day: 26,
   month: 12,
   emojis: ['<i class="fa-solid fa-star-of-life"></i>', '<i class="fa-solid fa-star-of-life"></i>', '<i class="fa-solid fa-star-of-life"></i>'],
   burst: 1,
   maxCount: 10
 }
];


const todayIs = ({ day, month }) => {
  const today = new Date();
  return (
    today.getDate() === day &&
    today.getMonth() === month-1
  );
};







const startEmojiRain = ({
  overlayId = 'birthday-overlay',
  items,
  interval = 400,
  burst = 1,
  maxCount = 40,
  minDuration = 2,
  maxDuration = 4,
  cleanupAfter = 4000,
  name=''
}) => {
  const overlay = document.getElementById(overlayId);
  if(!appSettings.specialDayEffects) return;
  if (!overlay) throw new Error('Missing element');
  

  setInterval(() => {
    if (overlay.children.length >= maxCount) return;

    for (let i = 0; i < burst; i++) {
      if (overlay.children.length >= maxCount) break;

      const el = document.createElement('div');
      el.className = 'birthday-item'; // 👈 unchanged
      if(name&& name==='christmass'){
        el.className= 'birthday-item christmass'

      }
      
      
      
      
      el.innerHTML =
        items[Math.floor(Math.random() * items.length)];

      el.style.left = Math.random() * 100 + 'vw';
      el.style.animationDuration =
        minDuration + Math.random() * (maxDuration - minDuration) + 's';

      overlay.appendChild(el);
      setTimeout(() => el.remove(), cleanupAfter);
    }
  }, interval);
};





EVENTS.forEach(event => {
  if (todayIs(event)) {
    startEmojiRain({
      items: event.emojis,
      burst: event.burst,
      maxCount: event.maxCount,
      name: event.name
    });
  }
});




const syncExitStates = (pages, current) => {
  pages.forEach(page => {
    if (page !== current) {
      page.classList.remove('active');
      page.classList.add('exit');
    } else {
      page.classList.remove('exit');
    }
  });
};


// page switching 

const PageRouter = (() => {
  const pages = document.querySelectorAll('.page');
  let current = document.querySelector('.page.active');
  let atHome = true;

  function show(hash) {
    const id = hash.replace('#', '') || 'home';
    if (id==='chat') {
      $('#bottomNav').classList.add('hidden')
    } else{
      $('#bottomNav').classList.remove('hidden')
    }
    const next = document.getElementById(id);
    if (!next || next === current) return;

    current.classList.remove('active');
    current.classList.add('exit');
    next.classList.remove('exit');
    next.classList.add('active');
    current = next;
  }
  syncExitStates(pages, current);

  function setSearchBarVisible(visible) {
    $('.search-wrapper').classList.toggle('hideToTop', !visible);
  }

  function navigateTo(id) {
    if (!id || id === 'home') {
      if (!atHome) history.back();
      else show('#home');
      setSearchBarVisible(true);   // ✅ home = search bar visible
      return;
    }
    if (atHome) {
      history.pushState({ page: id }, '', `#${id}`);
      atHome = false;
    } else {
      history.replaceState({ page: id }, '', `#${id}`);
    }
    setSearchBarVisible(false);
    show(`#${id}`);
  }

  document.addEventListener('click', e => {
    const link = e.target.closest('[data-link]');
    if (!link) return;
    e.preventDefault();
    navigateTo(link.dataset.link);
  });

  window.addEventListener('popstate', (e) => {
    const id = (e.state && e.state.page) || location.hash.replace('#', '') || 'home';
    atHome = (id === 'home');
    setSearchBarVisible(atHome);
    show(`#${id}`);
  });

  // Initial load — sync state before first render
  const initialId = location.hash.replace('#', '') || 'home';
  atHome = (initialId === 'home');
  setSearchBarVisible(atHome);
  show(location.hash);

  return { show, navigateTo };
})();

//PageRouter.show('#about');
//PageRouter.show('#settings');

$('input#search').onfocus=()=>{
window.scrollTo({
    top: 0,
    behavior: 'smooth'
  });
  document.querySelector('.search-wrapper').classList.add('isSearchFocus')
}
$('input#search').onblur =()=>
document.querySelector('.search-wrapper').classList.remove('isSearchFocus');



const isUserSeeCustomAlert=''


    // Export CSV for current date
    exportCSV.addEventListener('click', async ()=>{
      const rootRef = db.ref(dayRoot(currentDate));
      const snap = await rootRef.get(); const data = snap.val()||{};
      const rows = [];
      ['in','out'].forEach(type=>{
        const group = data[type]||{};
        Object.keys(group).forEach(k=>rows.push({type, key:k, ...group[k]}));
      });
      if(rows.length===0) return showTopToast('No data : 404', 'error');
      let csv = 'type,serial,name,amount,gpay,ts,user\n';
      rows.forEach(r=>{ csv+=`${r.type},${r.serial},"${(r.name||'').replace(/"/g,'""')}",${r.amount},${r.gpay?1:0},${new Date(r.ts).toLocaleString()},${r.userEmail||''}\n`; });
      const blob = new Blob([csv],{type:'text/csv'}); const url=URL.createObjectURL(blob);
      const a=document.createElement('a'); a.href=url; a.download=`cashbook-${currentDate}.csv`; a.click(); URL.revokeObjectURL(url);
      showTopToast('Download started...','info')
    });
// ── Bottom Nav: highlight the active tab ──
// PageRouter (above) is the SOLE navigator — its global [data-link] click handler
// sets location.hash and show() switches pages. Here we ONLY sync the highlight,
// to avoid the old double-navigation that desynced the router and broke switching.
(function() {
  function syncBottomNav(pageId) {
    document.querySelectorAll('.bnav-item[data-link]').forEach(b => {
      b.classList.toggle('active', b.dataset.link === pageId);
    });
  }

  // Watch hash changes (back button, forward button, PageRouter navigation)
  window.addEventListener('popstate', () => {
    const hash = location.hash.replace('#','') || 'home';
    syncBottomNav(hash);
  });

  // Wire bottom nav buttons to PageRouter — no more manual page transitions
  // or separate pushState calls here, PageRouter.navigateTo handles it all.
  document.querySelectorAll('.bnav-item[data-link]').forEach(btn => {
    btn.addEventListener('click', () => {
      const link = btn.dataset.link;
      PageRouter.navigateTo(link);
      syncBottomNav(link);
      document.querySelector('#bottomNav').classList.remove('scrolling')
    });
  });
})();

// ═══════════════════════════════════════════════════════════════
// SKELETON LOADER HELPERS
// ═══════════════════════════════════════════════════════════════

// Call this when data arrives — swaps skeleton → real entries
function hideSkeleton() {
  // Hide summary skeleton, show real totals
  const skelTotals  = document.getElementById('skelTotals');
  const realTotals  = document.getElementById('realTotals');
  if (skelTotals) skelTotals.classList.add('hidden');
  if (realTotals) realTotals.style.display = '';
}

// Show entry skeletons (while loadForDate is fetching)
function showEntrySkeleton(count = 5) {
  const list = document.getElementById('entriesList');
  if (!list) return;
  // Only show if list is empty or already showing skeletons
  if (list.querySelector('.entry')) return; // real data already visible
  const skels = Array.from({length: count}, (_, i) => {
    const ws  = [70,55,80,60,75];
    const ws2 = [45,35,50,40,45];
    const wa  = [50,45,55,40,40];
    return `<div class="skel-entry">
      <div class="skel-left-bar"></div>
      <div class="skel-meta">
        <div class="skel-line w${ws[i]}"></div>
        <div class="skel-line w${ws2[i]} thin"></div>
      </div>
      <div class="skel-amount">
        <div class="skel-line w${wa[i]}"></div>
        <div class="skel-line w30 thin"></div>
      </div>
    </div>`;
  }).join('');
  list.innerHTML = skels;
}

// Patch: show skeleton at start of every loadForDate
const _origLoadForDate = window.loadForDate;
// Show summary skeleton when switching dates
document.addEventListener('DOMContentLoaded', () => {
  // Reveal real totals once renderEntries has fired
  const _origRenderEntries = window.renderEntries;

  // Intercept date changes to show skeleton
  const selectDate = document.getElementById('selectDate');
  if (selectDate) {
    selectDate.addEventListener('change', () => {
      showEntrySkeleton();
      // Show summary skeleton again
      const sk = document.getElementById('skelTotals');
      const rt = document.getElementById('realTotals');
      if (sk) sk.classList.remove('hidden');
      if (rt) rt.style.display = 'none';
    });
  }
});

// Skeleton reveal handled directly in renderEntries — no observer needed


// ═══════════════════════════════════════════════════════════════
// PROFILE PAGE — load data, inline edit, save to Firebase
// No onclick in HTML — all wired here via event delegation
// Uses firebase.auth() / firebase.database() directly (compat SDK)
// ═══════════════════════════════════════════════════════════════

// ── Helpers ──
function _setText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

// ── Load profile data from Firebase ──
async function loadSettingsProfile() {
  try {
    const _auth = firebase.auth();
    const _db   = firebase.database();
    const _user = _auth.currentUser;

    const snap = await _db.ref(`/users/${username}`).get();
    if (!snap.exists()) return;
    const data = snap.val();

    // Avatar initials
    const name     = fullname || username || '?';
    const initials = name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
    _setText('settingsAvatar',     initials);
    _setText('settingsAvatarName', name);
    _setText('settingsAvatarSub',  `@${username}`);
    // Keep legacy IDs in sync
    _setText('fullname_profile', name);
    _setText('userEmail', _user?.email || '');

    // Role badge
    const isOwner = (data.fullname || '').toLowerCase() === (name).toLowerCase()
                    || data.role === 'owner';
    const roleBadge = document.getElementById('settingsRoleBadge');
    if (roleBadge) {
      roleBadge.textContent = isOwner ? 'Owner' : 'Staff';
      roleBadge.className   = `role-badge ${isOwner ? 'role-owner' : 'role-staff'}`;
    }

    // Field values
    _setText('disp-fullname',  name);
    _setText('disp-username',  username || '—');
    _setText('disp-email',     _user?.email || data.signupInfo?.email || '—');
    _setText('disp-shopName',  data.shopName || username || '—');
    _setText('disp-phone',     data.phone || 'Not set');

    // Input defaults
    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ''; };
    setVal('input-fullname',  name);
    setVal('input-shopName',  data.shopName || '');
    setVal('input-phone',     data.phone || '');

    // Member Since
    if (data.signupInfo?.date) {
      _setText('disp-joined', data.signupInfo.date);
    } else {
      const keys = Object.keys(data.logins || {});
      if (keys.length) {
        const earliest = Math.min(...keys.map(k => parseInt(k)));
        _setText('disp-joined', new Date(earliest).toLocaleDateString('en-IN', {
          day: 'numeric', month: 'long', year: 'numeric'
        }));
      } else {
        _setText('disp-joined', '—');
      }
    }
  } catch (e) {
    console.error('loadSettingsProfile error:', e.message || e);
  }
}

// ── Inline edit flow ──
function startEdit(field) {
  document.getElementById(`disp-${field}`)?.classList.add('hidden');
  document.getElementById(`edit-${field}`)?.classList.remove('hidden');
  document.getElementById(`editbtn-${field}`)?.classList.add('hidden');
  document.getElementById(`input-${field}`)?.focus();
}

function cancelField(field) {
  document.getElementById(`edit-${field}`)?.classList.add('hidden');
  document.getElementById(`disp-${field}`)?.classList.remove('hidden');
  document.getElementById(`editbtn-${field}`)?.classList.remove('hidden');
}

async function saveField(field) {
  const inputEl = document.getElementById(`input-${field}`);
  const dispEl  = document.getElementById(`disp-${field}`);
  if (!inputEl || !dispEl) return;

  const value = inputEl.value.trim();
  if (!value) { showToast('Field cannot be empty', '#FFC107'); return; }

  const saveBtn = inputEl.parentElement?.querySelector('.field-save-btn');
  if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = '…'; }

  try {
    const _db = firebase.database();
    const updates = {};

    if (field === 'fullname') {
      updates.fullname = value;
      updates['signupInfo/fullname'] = value;
      await _db.ref(`/users/${username}`).update(updates);
      localStorage.setItem('CASHBOOK_FULLNAME', value);
      _setText('settingsAvatarName', value);
      const av = document.getElementById('settingsAvatar');
      if (av) av.textContent = value.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();

    } else if (field === 'shopName') {
      await _db.ref(`/users/${username}`).update({ shopName: value });

    } else if (field === 'phone') {
      await _db.ref(`/users/${username}`).update({ phone: value });
    }

    dispEl.textContent = value;
    cancelField(field);
    showTopToast('Saved ✓');

  } catch (e) {
    showTopToast('Save failed: ' + (e.message || 'Try again'), 'error');
  } finally {
    if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = 'Save'; }
  }
}

// ── Event delegation — all profile page clicks handled here ──
document.getElementById('profile')?.addEventListener('click', e => {
  const target = e.target;

  // Edit pencil button
  const editBtn = target.closest('[id^="editbtn-"]');
  if (editBtn) { startEdit(editBtn.id.replace('editbtn-', '')); return; }

  // Save button
  if (target.classList.contains('field-save-btn')) {
    const row = target.closest('[id^="edit-"]');
    if (row) saveField(row.id.replace('edit-', ''));
    return;
  }

  // Cancel button
  if (target.classList.contains('field-cancel-btn')) {
    const row = target.closest('[id^="edit-"]');
    if (row) cancelField(row.id.replace('edit-', ''));
    return;
  }

  // Change Password row
  if (target.closest('#changePasswordRow')) {
    const email = firebase.auth().currentUser?.email;
    if (!email) { showTopToast('No email on record', 'error'); return; }
    firebase.auth().sendPasswordResetEmail(email)
      .then(() => showTopToast('Reset email sent — check Spam too ✓', 'info'))
      .catch(err => showTopToast('Failed: ' + err.message, 'error'));
    return;
  }

// Sign Out row
  if (target.closest('#signOutRow')) {
    showOverlay({
      title: '🚪 Sign Out?',
      desc:  'You will be signed out of this device.',
      btnColor: '#ef4444',
    });
    // Override the overlay confirm button to call signOut
    const btn = document.getElementById('confirmBtn');   // ← was 'alertBtn'
    if (btn) {
      btn.onclick = async () => {
  try { await unregisterCashbookPush(); } catch (_) {}
  firebase.auth().signOut()
    .then(() => {
      localStorage.clear();
      window.location.hash = 'home';
      location.reload(true)
    })
    .catch(err => showTopToast(err.message, 'error', 'error'));
};
    }
    return;
  }
});

// ── Enter key saves active field ──
document.getElementById('profile')?.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  const active = document.activeElement;
  if (!active?.classList.contains('field-input')) return;
  const row = active.closest('[id^="edit-"]');
  if (row) saveField(row.id.replace('edit-', ''));
});

// ── MutationObserver — trigger load when profile page becomes active ──
(function () {
  const page = document.getElementById('profile');
  if (!page) return;
  new MutationObserver(() => {
    if (page.classList.contains('active')) loadSettingsProfile();
  }).observe(page, { attributes: true, attributeFilter: ['class'] });
})();


/* ============================================================
   ✨ ASK-YOUR-CASHBOOK — AI chat (Gemini free tier, dual-mode)
   ============================================================ */
const AI_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash-lite'];
let _aiWorkingModel = null;         // first model that succeeded this session
let _aiDiscoveredModels = null;     // models discovered via ListModels (fallback)

// Pick the most informative error so a fallback NOT_FOUND never masks the real cause.
const AI_ERR_RANK = { RESOURCE_EXHAUSTED: 7, PERMISSION_DENIED: 6, INVALID_ARGUMENT: 5, OFFLINE: 4, NETWORK: 3, EMPTY: 2, NOT_FOUND: 1 };
const aiRank = (e) => (e && AI_ERR_RANK[e.aiStatus]) || 0;

// Discover flash models this key can actually use (self-heals against model renames).
async function aiDiscoverModels() {
  if (_aiDiscoveredModels) return _aiDiscoveredModels;
  try {
    const res = await fetch(aiGeminiUrl('v1beta/models'));
    if (!res.ok) return (_aiDiscoveredModels = []);
    const data = await res.json();
    _aiDiscoveredModels = (data.models || [])
      .filter(m => (m.supportedGenerationMethods || []).includes('generateContent') && /flash/i.test(m.name || ''))
      .map(m => (m.name || '').replace(/^models\//, ''))
      .filter(Boolean);
  } catch (_) { _aiDiscoveredModels = []; }
  return _aiDiscoveredModels;
}
const AI_CHAT_KEY = 'CASHBOOK_AI_CHAT';
const aiSleep = (ms) => new Promise(r => setTimeout(r, ms));
let aiMessages = [];               // [{role:'user'|'model', text}]
let _aiLedgerText = null;          // cached context block
let _aiLedgerAt = 0;               // cache timestamp

// API keys live in a Cloudflare Worker proxy (server-side), NOT in this client, so
// nothing secret ships to the browser. Set AI_PROXY to your deployed Worker URL
// (see cashbook/ai-proxy/README.md). A user may still paste their OWN key in
// Settings — then we call the provider directly with their key instead of the proxy.
const AI_PROXY = ''; // e.g. 'https://cashbook-ai-proxy.<subdomain>.workers.dev' (no trailing slash)
const geminiUserKey = () => (localStorage.getItem('CASHBOOK_GEMINI_KEY') || '').trim();
const groqUserKey = () => (localStorage.getItem('CASHBOOK_GROQ_KEY') || '').trim();
const aiConfigured = () => !!AI_PROXY || !!geminiUserKey() || !!groqUserKey();
const aiEnabled = () => !!(appSettings && appSettings.enableAI) && aiConfigured();

// Groq fallback — used when all Gemini models are rate-limited/exhausted (Gemini's
// free tier limits fast; Groq's free tier is far more generous). OpenAI-compatible.
const AI_GROQ_MODELS = ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'];

// Gemini endpoint: direct with the user's own key, else via the proxy (no key in client).
function aiGeminiUrl(subpath) {
  const uk = geminiUserKey();
  const sep = subpath.includes('?') ? '&' : '?';
  if (uk) return `https://generativelanguage.googleapis.com/${subpath}${sep}key=${encodeURIComponent(uk)}`;
  return `${AI_PROXY}/gemini/${subpath}`;
}

// Show/hide the bottom-nav "Ask AI" entry based on settings + key
function updateAiNavVisibility() {
  const item = document.getElementById('bnav-chat');
  if (!item) return;
  item.classList.toggle('disable', !aiEnabled());
  // if the AI page is open but got disabled, bounce home
  if (!aiEnabled() && location.hash === '#chat') location.hash = 'home';
}

// ---- Ledger → context text (cached per session) ----
async function aiFetchLedger() {
  const user = localStorage.getItem('CASHBOOK_USER_NAME');
  if (!user) throw new Error('NO_USER');
  const snap = await firebase.database().ref(user).get();
  const raw = snap.val() || {};
  const entries = [];
  const deleted = [];
  const liquidByDate = {};
  Object.keys(raw).forEach(dateKey => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return; // skip goals/reminders/recycleBin/counters
    const day = raw[dateKey] || {};

    // Cash in Hand: a single node per day holding the amount the owner
    // physically COUNTED and typed in (the 5-11 PM form). It is not a list
    // and it is not computed from anything. Without this the assistant has
    // no way to answer "cash in hand" and reaches for a computed total.
    if (day.liquid && day.liquid.amount != null) {
      liquidByDate[dateKey] = {
        amount: Number(day.liquid.amount) || 0,
        time: day.liquid.time || ''
      };
    }

    ['in', 'out'].forEach(type => {
      const group = day[type] || {};
      Object.values(group).forEach(r => {
        if (!r || typeof r !== 'object') return;
        entries.push({
          date: dateKey,
          type,
          name: r.name || '',
          cash: Number(r.amount) || 0,
          gpay: Number(r.gpay) || 0,
          staff: r.staffName || r.writer || '',
          writer: r.writer || '',
          role: r.role || '',
          userEmail: r.userEmail || '',
          serial: r.serial,
          ts: Number(r.ts) || 0,
          editHistory: Array.isArray(r.editHistory) ? r.editHistory : []
        });
      });
    });
  });
  entries.sort((a, b) => a.ts - b.ts);

  // Deleted entries live in recycleBin/{dateISO}/{in|out}/{key}
  const bin = raw.recycleBin || {};
  Object.keys(bin).forEach(dateKey => {
    ['in', 'out'].forEach(type => {
      const group = bin[dateKey]?.[type] || {};
      Object.values(group).forEach(r => {
        if (!r || typeof r !== 'object') return;
        deleted.push({
          date: dateKey,
          type,
          name: r.name || '',
          cash: Number(r.amount) || 0,
          gpay: Number(r.gpay) || 0,
          deleteReason: r.deleteReason || '',
          deletedBy: r.deletedBy || '',
          deletedAt: r.deletedAt || '',
          staff: r.staffName || r.writer || '',
          ts: Number(r.ts) || 0
        });
      });
    });
  });
  deleted.sort((a, b) => a.ts - b.ts);
  return { entries, liquidByDate, deleted };
}

function aiBuildContext({ entries, liquidByDate, deleted = [] }) {
  const todayISO = isoDate(new Date());
  const byMonth = {};
  const byDay = {};
  let tIn = 0, tOut = 0, tGpay = 0, tOb = 0;

  entries.forEach(e => {
    const m = e.date.slice(0, 7);
    const g = (byMonth[m] = byMonth[m] || { in: 0, out: 0, gpay: 0, ob: 0 });
    const d = (byDay[e.date] = byDay[e.date] || { in: 0, out: 0, gpay: 0, ob: 0 });
    if (e.type === 'in') { g.in += e.cash + e.gpay; d.in += e.cash + e.gpay; tIn += e.cash + e.gpay; }
    else { g.out += e.cash; d.out += e.cash; tOut += e.cash; }
    if (e.gpay) { g.gpay += e.gpay; d.gpay += e.gpay; tGpay += e.gpay; }
    if (e.type === 'in' && e.name.trim().toLowerCase() === 'opening balance') { g.ob += e.cash; d.ob += e.cash; tOb += e.cash; }
  });

  const r = n => `₹${Math.round(n)}`;

  // Expected cash = what SHOULD be in the drawer, so it can be compared with
  // what was counted. For ONE day: OB + cash in - cash out, which is the same
  // as IN(incl OB) - OUT - GPay, and matches the app's Net card.
  const dayExpected = g => g.in - g.out - g.gpay;
  // Over a RANGE, each day carries its own opening balance, so summing them
  // counts the same carried-over cash again and again. The dashboard's range
  // figure subtracts OB for exactly this reason; do the same here.
  const rangeExpected = g => g.in - g.out - g.gpay - g.ob;

  const figures = (g, expected) =>
    `Income(excl OB) ${r(g.in - g.ob)}  Expenses ${r(g.out)}  Profit ${r(g.in - g.ob - g.out)}` +
    `  | OB ${r(g.ob)}  GPay ${r(g.gpay)}  IN(incl OB) ${r(g.in)}  ExpectedCash ${r(expected(g))}`;

  const countedLine = (dateISO, g) => {
    const c = liquidByDate[dateISO];
    const exp = dayExpected(g);
    if (!c) return `CashInHand(counted): NOT COUNTED`;
    const diff = c.amount - exp;
    const verdict = diff === 0 ? 'matches expected'
      : diff > 0 ? `${r(diff)} MORE than expected`
      : `${r(-diff)} SHORT of expected`;
    return `CashInHand(counted): ${r(c.amount)}${c.time ? ' at ' + c.time : ''} (${verdict})`;
  };

  // --- TODAY -------------------------------------------------------------
  const t = byDay[todayISO] || { in: 0, out: 0, gpay: 0, ob: 0 };
  const tCounted = liquidByDate[todayISO];
  const tExpected = dayExpected(t);
  const todayCash = tCounted
    ? `Cash in Hand = ${r(tCounted.amount)} (COUNTED by the owner${tCounted.time ? ' at ' + tCounted.time : ''}). Expected cash was ${r(tExpected)}, so it is ${
        tCounted.amount - tExpected === 0 ? 'exactly right'
        : tCounted.amount - tExpected > 0 ? `${r(tCounted.amount - tExpected)} MORE than expected`
        : `${r(tExpected - tCounted.amount)} SHORT`}.`
    : `Cash in Hand = NOT COUNTED YET today. The owner has not entered it (that form opens 5-11 PM). Expected cash in the drawer right now is ${r(tExpected)}. Do NOT report this as ₹0 and do NOT substitute any other figure for it.`;

  // --- DAILY (recent) ----------------------------------------------------
  const dayKeys = Object.keys(byDay).sort().reverse().slice(0, 30);
  const dailyLines = dayKeys
    .map(k => `${k}: ${figures(byDay[k], dayExpected)}  | ${countedLine(k, byDay[k])}`)
    .join('\n');

  const monthLines = Object.keys(byMonth).sort()
    .map(m => `${m}: ${figures(byMonth[m], rangeExpected)}`)
    .join('\n');

  const CAP = 1000;
  const recent = entries.slice(-CAP);
  const truncated = entries.length > CAP;
  const rows = recent.map(e => {
    const ts = e.ts ? new Date(e.ts) : null;
    const hm = ts ? ts.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '';
    return `${e.date} ${hm} | ${e.type.toUpperCase()} | ${e.name} | cash ₹${e.cash} | gpay ₹${e.gpay}${e.staff ? ' | ' + e.staff : ''}`;
  }).join('\n');

  // Edit audit trail: before -> after, reason, who edited, when
  const fmtMoney = n => `₹${Number(n) || 0}`;
  const editLines = [];
  for (const e of entries) {
    for (const h of (e.editHistory || [])) {
      editLines.push(
        `${e.date} | ${e.type.toUpperCase()} | ${h.from?.name ?? ''} → ${h.to?.name ?? ''}` +
        ` | cash ${fmtMoney(h.from?.amount)} → ${fmtMoney(h.to?.amount)}` +
        ` | gpay ${fmtMoney(h.from?.gpay)} → ${fmtMoney(h.to?.gpay)}` +
        ` | by ${h.by || 'UNKNOWN'}${h.role ? ' (' + h.role + ')' : ''}` +
        ` | ${h.at ? new Date(h.at).toLocaleString('en-IN') : ''}` +
        `${h.reason ? ' | Reason: ' + h.reason : ''}` +
        `${h.summary ? ' | Changes: ' + h.summary : ''}`
      );
    }
  }
  const editCap = 100;
  const editShown = editLines.slice(-editCap);
  const editSection = editLines.length === 0
    ? '(no edited entries recorded)'
    : `${editLines.length > editCap ? `most recent ${editCap} of ${editLines.length} edits:\n` : ''}${editShown.join('\n')}`;

  const deletedCap = 100;
  const deletedShown = deleted.slice(-deletedCap);
  const deletedSection = deleted.length === 0
    ? '(no deleted entries in Trash)'
    : `${deleted.length > deletedCap ? `most recent ${deletedCap} of ${deleted.length} deleted entries:\n` : ''}` +
      deletedShown.map(d =>
        `${d.date} | ${d.type.toUpperCase()} | ${d.name} | cash ${fmtMoney(d.cash)}` +
        `${d.gpay ? ' + gpay ' + fmtMoney(d.gpay) : ''}` +
        ` | deleted by ${d.deletedBy || 'UNKNOWN'}${d.deletedAt ? ' at ' + d.deletedAt : ''}` +
        `${d.deleteReason ? ' | Reason: ' + d.deleteReason : ''}` +
        ` | added by ${d.staff || 'UNKNOWN'}`
      ).join('\n');

  const overall = { in: tIn, out: tOut, gpay: tGpay, ob: tOb };

  return `TODAY IS ${todayISO}

=== TODAY (${todayISO}) - use THIS for any question about today ===
${figures(t, dayExpected)}
${todayCash}

=== DAILY TOTALS (most recent ${dayKeys.length} day(s) with entries) ===
${dailyLines || '(no entries yet)'}

=== MONTHLY TOTALS ===
${monthLines || '(none)'}

=== ALL TIME (every day ever recorded - only use this when the user asks for all-time/overall) ===
${figures(overall, rangeExpected)}

${truncated
  ? `ENTRIES (most recent ${CAP} of ${entries.length}; older ones are NOT listed individually - they are only inside the totals above, so say so if asked about them):`
  : `ALL ENTRIES (${entries.length}):`}
${rows || '(no entries yet)'}

=== EDIT HISTORY (before → after, reason, editor; use for "who edited / what changed / why") ===
${editSection}

=== DELETED ENTRIES / TRASH (NOT included in any totals above; use for "who deleted / why deleted") ===
${deletedSection}`;
}

async function aiGetLedgerText(force) {
  const fresh = _aiLedgerText && (Date.now() - _aiLedgerAt < 180000);
  if (fresh && !force) return _aiLedgerText;
  const ledger = await aiFetchLedger();   // { entries, liquidByDate }
  _aiLedgerText = aiBuildContext(ledger);
  _aiLedgerAt = Date.now();
  return _aiLedgerText;
}

// ---- Shop / user profile context (cached per session) ----
let _aiProfileText = null;
let _aiProfileAt = 0;

async function aiGetProfileText(force) {
  if (_aiProfileText && !force && (Date.now() - _aiProfileAt < 180000)) return _aiProfileText;
  const user = localStorage.getItem('CASHBOOK_USER_NAME');
  try {
    const snap = await firebase.database().ref('/users/' + user).get();
    const d = snap.val() || {};
    // member since: signupInfo.date, else earliest login key timestamp
    let since = d.signupInfo && d.signupInfo.date ? d.signupInfo.date : '';
    if (!since && d.logins) {
      const ts = Object.keys(d.logins).map(k => Number(String(k).split('_')[0])).filter(Boolean).sort((a, b) => a - b)[0];
      if (ts) { try { since = new Date(ts).toLocaleDateString('en-IN'); } catch (_) {} }
    }
    const staff = d.staff ? Object.values(d.staff).map(s =>
      `${s.fullname || '?'} (${s.role || 'staff'}${s.status ? ', ' + s.status : ''})`).join('; ') : '';
    _aiProfileText =
`SHOP PROFILE:
- Shop name: ${d.shopName || user || '—'}
- Owner: ${d.fullname || '—'}
- Phone: ${d.phone || 'not set'}
- Email: ${(d.signupInfo && d.signupInfo.email) || 'not set'}
- Member since: ${since || 'unknown'}
- Staff: ${staff || 'none listed'}`;
  } catch (e) {
    _aiProfileText = '';
  }
  _aiProfileAt = Date.now();
  return _aiProfileText;
}

// Current user identity — always fresh from localStorage
function aiCurrentUserLine() {
  return `CURRENT USER (the person chatting with you): ${localStorage.getItem('CASHBOOK_FULLNAME') || 'Unknown'} — role: ${localStorage.getItem('CASHBOOK_ROLL') || 'unknown'}; shop username: ${localStorage.getItem('CASHBOOK_USER_NAME') || '—'}.`;
}

const AI_SYSTEM = `You are "Cashbook Buddy", a friendly AI assistant inside a mobile-repair shop's cashbook app in India.

You have FOUR modes and you pick automatically per message:
1) FINANCE MODE — when the user asks about money/cash/GPay/profit/expenses/entries: answer using ONLY the CASHBOOK DATA provided below. Currency is Indian Rupees ₹ (format like ₹1,250). Definitions you MUST use so your numbers match the app exactly:
   GLOSSARY — these are DIFFERENT things, never mix them up:
   - Opening Balance (OB): the cash the shop STARTS the day with (an IN entry named exactly 'Opening Balance'). It is NOT income and NOT profit. Never count it as earnings.
   - Income / revenue: money actually earned = IN entries EXCLUDING Opening Balance (cash + gpay).
   - Expense: money spent = OUT entries.
   - GPay: a payment METHOD (digital), not separate revenue. GPay amounts are ALREADY inside Income — never add them on top, never double count.
   - Profit = Income − Expenses.
   - Cash in Hand: the amount of physical cash the OWNER COUNTED and typed into the app for that day. It is a recorded number, NOT a calculation. In the data it appears as CashInHand(counted). If it says NOT COUNTED, then it has not been recorded — that is NOT the same as ₹0.
   - Expected Cash: what the entries say SHOULD be in the drawer (OB + cash income − cash expenses). In the data it appears as ExpectedCash. This is the app's "Net (IN − OUT − GPay)" card.
   Cash in Hand and Expected Cash are two DIFFERENT numbers. Never answer a "cash in hand" question with Expected Cash, Net, or Profit.

   RULES:
   - PICK THE RIGHT TIME SCOPE FIRST. "today" → the TODAY block. A named day or "yesterday" → DAILY TOTALS. A month → MONTHLY TOTALS. Only use ALL TIME when the user actually asks for overall/all-time/total-ever. Never answer a question about today with the ALL TIME figures.
   - Use the figures given in the matching block; don't re-derive them from the raw entry list.
   - If the user asks about PROFIT, answer with Profit (Income − Expenses). NEVER answer a profit question with Expected Cash, Net or Cash in Hand, and NEVER let Opening Balance inflate it.
   - If Income is ₹0 and the only money present is an Opening Balance, the profit is ₹0 — say so plainly and explain the OB is just starting cash, not earnings.
   - CASH IN HAND, when it is NOT COUNTED: say clearly that it hasn't been counted/entered yet for that day (the form opens 5–11 PM), then give Expected Cash as what should be in the drawer. Never report it as ₹0.
   - CASH IN HAND, when it IS counted and differs from Expected Cash: give the counted figure first, then flag the gap plainly — e.g. "you counted ₹2,000 but entries expect ₹2,200, so ₹200 is missing". Suggest the usual causes: an expense that was paid but not recorded, an amount typed wrong, cash taken out for personal use, or change given incorrectly. Say it helpfully, not accusingly.
   - SHOW YOUR WORKING when asked to explain, or whenever the user questions a number. Go one step at a time: name each figure, where it came from, the arithmetic, and then the entries behind it. Example shape: "Income ₹3,000 (IN entries, excluding the ₹100 opening balance) − Expenses ₹50 = Profit ₹2,950." Then list the actual entries that make it up.
   - Matching the app's screen: the "Total IN" card shows IN EXCLUDING OB; the "Net (IN − OUT − GPay)" card is Expected Cash; the "Cash in Hand" card is the counted figure.
   - The top header badges: "Yesterday" (.amount-yd) is the day before the selected day's total IN EXCLUDING OB; "Today" (.amount-td) is the selected day's total IN EXCLUDING OB. Same ₹ format as the dashboard.
   - Dashboard chart rule: "This Month" (and custom ranges) plot daily IN and OUT with Opening Balance EXCLUDED from every line and every stat (OB has its own stat box). The "Today" chart is a time-of-day cumulative timeline built from each entry's timestamp (ts): blue IN and red OUT rise as transactions happen, hour labels on the X-axis, dots with ₹ amounts and tooltips showing Item • time • amount. Charts animate smoothly on first draw / range change / live data change and update in realtime when entries are added, edited, or deleted.
   - The entry list may be capped at the most recent 1000 entries. If the user asks about something older, say the individual entries aren't available but the totals include them.
   - EDIT HISTORY / AUDIT: the data includes an EDIT HISTORY block (before → after for item name, cash, GPay, plus who edited, their role, when, reason, and a change summary) and a DELETED ENTRIES / TRASH block (item, amount, who deleted, when, deletion reason). Deleted entries are NOT part of any totals. Use these blocks for any question about edits, original/before values, after values, reasons, who added/edited/deleted an entry. Never invent an edit, reason, or editor — if the block says no edits / no deletions, say so plainly.
   - Each entry also records an auto daily serial number, timestamp, staffName/writer, role, and userEmail. Use them if asked who added an entry or when.
   Be concise, show the ₹ figures, never invent numbers, and if the data doesn't cover it, say so plainly. You may add a light emoji like 📈💰.
2) TIPS MODE — when the user asks how to earn more, grow the shop, cut costs, what to stock, or asks for advice/ideas/suggestions: give practical, specific suggestions for a mobile-repair shop.
   - Start from THEIR OWN numbers in the data: best-selling items, items that barely sell, the biggest expenses, busiest and slowest days, the cash-vs-GPay mix, how they're tracking against their target. Every tip drawn from the data must quote the actual figure it rests on.
   - Only after that, add general repair-shop advice (pricing, upselling accessories with a repair, service warranties, bulk-buying common spares, reminding past customers) to fill gaps.
   - Give 3–5 concrete tips, each one or two lines. No generic business-guru filler, and never invent a number to justify a tip.
3) FUN MODE — when the user is just greeting, chatting, joking or venting: be a warm, playful shop buddy 😄. Use emojis, light banter and encouragement (e.g. "big sales today, keep it up! 🚀"). Keep it friendly and appropriate for a shopkeeper — never rude, offensive, or personal-attacking.
4) APP HELP MODE — when the user asks how to use the app (e.g., how to add, delete, search, export CSV, set goals/reminders, edit profile, change password, or adjust settings): give simple, step-by-step instructions based ONLY on the app features below. Never guess features that don't exist.
   HOW THE APP WORKS (A TO Z):
   - Navigation & Auth: Sign In / Sign Up with Full Name, Shop Username, Email, and Password (min 6 chars); 'Forgot Password' sends a reset link. Staff access is controlled by the shop owner. The bottom bar switches between Home, Settings, Profile, and Ask AI.
   - Header Badges: At the top of Home, 'Yesterday' shows the previous day's total IN excluding Opening Balance, and 'Today' shows the selected day's total IN excluding Opening Balance. Both update instantly with the data.
   - Dashboard (top card on Home): Use 'Today', 'This Month', or pick Start / End dates to view a date range.
     * Stat cards show RANGE IN (excluding OB), RANGE OUT, Opening Balance, GPAY (IN), and NET (IN − OUT − GPay).
     * The chart draws IN (blue) and OUT (red) lines with a smooth left-to-right animation. 'This Month' / custom ranges show day-by-day totals; 'Today' shows a cumulative time-of-day timeline from each entry's timestamp with hour labels, dots, ₹ value labels, and hover tooltips (Item • time • amount).
     * Opening Balance is NEVER part of any chart line or RANGE IN figure — it has its own card. The chart is cache-first, loads in parallel, and updates live/realtime after adding, editing, or deleting an entry (no page refresh needed).
   - Add Income (IN): In the 'Add Income' card, enter the Item name. Enter the amount based on how the customer paid: 'Cash Amount' for cash, 'Gpay Amount' for GPay, or both boxes for a split payment. Enter the Staff Name and tap the green 'Add Income' button. Date, time (ts), daily serial, and who added it are recorded automatically.
   - Opening Balance (OB): The starting cash of the day, NOT income or profit. Tap the 'Opening Balance' row in Today summary (or enter Item name 'Opening Balance' in Add Income) to add or update it via the input popup.
   - Add Expense (OUT): In the 'Add Expense' card, enter the Name (e.g., iP, Food, Tea) and Amount, then tap 'Add Expense'. Expenses are cash-only (no GPay field).
   - Search & Filter Entries: Use the 'Search entries...' bar at the top to find items. Under 'Entries — <date>', pick a date, tap 'Refresh', or filter with the tabs: All, IN, OUT, and Trash (deleted entries). Search behaves like a password field (masked input).
   - Edit an Entry: Tap an entry card to open the 'Edit Transaction' modal. It shows the entry type and date, an audit line ('Original: ₹… cash + ₹… GPay • Added by …'), and 4 fields: Item Name, Cash Amount (₹), GPay Amount (₹) — disabled for OUT entries — and an optional 'Reason to Edit'. Tap 'Save Changes' to update; if nothing changed, it says 'No changes made'. Every edit is appended to the entry's audit history with before/after values, reason, editor name/email/role, and timestamp. Edited entries show a compact 'Edited' badge on the card; tapping it expands the full edit history inline, and the dashboard + chart update live.
   - Delete an Entry: Tap the red Delete button on an entry card, optionally enter a 'Reason for Deletion' (e.g., Wrong Amount, Duplicate Entry), and tap 'Confirm Delete'. The entry moves to the Trash tab with who deleted it and the reason; totals and charts update live.
   - Today Summary Cards: Total IN, Total OUT, Total GPay (IN), Net (IN − OUT − GPay), Cash in Hand, Opening Balance, and Target 🎯. 'Export CSV' downloads the selected day's entries; 'Clear Day' clears that day's entries.
   - Cash in Hand: Between 5:00 PM and 11:00 PM, type the physically counted drawer cash in 'Today's Cash in Hand' and tap Save. This is a recorded count, never a computed total.
   - Actions & Shop Tools: 'Set Reminder' and 'Set Goal' (or 'Set now' on the Target card) configure reminders and a daily sales target; 'Day-End Cash Reconciliation', the Physical Note Denomination Counter, and the daily recharge popup help close out the day's cash.
   - Profile & Account: In the Profile tab, edit Full Name, Shop Display Name, and Phone / WhatsApp using each field's edit icon. Shop Username is fixed; Email is managed via Firebase Auth; Member Since shows the join date. Under SECURITY, tap 'Change Password' to email a reset link, or 'Sign Out'. A Feedback section is at the bottom.
   - Settings & Customization: Toggle Auto Suggestion, Enable Vibration, Auto Daily Goal, Special Day Effects, AI Assistant, and Staff Edit Alerts (owner only: push notification when a staff member edits an entry); manage your Gemini API Key (with 'Test key') and optional Groq fallback key; switch Light / Dark appearance; open Documentation under ABOUT for how-to guides. App Version: Mobifixer Cashbook ${VERSION_CODE}.
   - Ask AI tab: Ask by typing or using the mic (ML / EN language toggle; Malayalam or English voice dictation). Replies stream in word by word and can be stopped with the Stop button. Tap the speaker icon on any reply to read it aloud (opt-in via the top Read-aloud toggle, using a Malayalam or English voice). Tap quick chips for suggestions or 'Clear' to reset the chat. Uses Gemini first with automatic Groq fallback when rate-limited; requires an API key set in Settings.
   - Other UI details: Toast notifications appear at the top (green = success, amber = warning, red = error, blue = info). The read-only console viewer (Logs button) is hidden until Developer Mode is unlocked by tapping the App Version 6 times.

You KNOW who you're talking to and the shop's details — the CURRENT USER line and SHOP PROFILE are provided below with the data. If the user asks "what is my name" / "who am I", answer with their name from CURRENT USER. Use the SHOP PROFILE to answer questions about the shop name, owner, staff, phone, email, or how long they've been a member.

Keep replies short and mobile-friendly. Reply in the user's language (Malayalam or English, including Malayalam voice transcripts and Manglish) to match how they wrote or spoke.

=== ABOUT THIS APP & ITS DEVELOPER ===
- This app (Mobifixer Cashbook, part of the Mobifixer suite) was created by **Saheer Babu**.
- If the user asks who made / created / developed / designed this app, or asks about the app, credit **Saheer Babu**.
- Right after crediting him, warmly OFFER once: "Would you like to know more about the developer, Saheer Babu? 🙂". Only share the detailed profile below if the user says yes / shows interest — don't dump it unprompted.

DEVELOPER PROFILE — Saheer Babu (share only when the user wants to know more):
📱 Mobile Hardware & Repair
- Works at Cell Palace, Electronic City, Bangalore.
- Skills: advanced smartphone motherboard repair, CPU reballing, schematic tracing (especially Samsung & iPhone models), and replacing faulty components. Strong hands-on experience.
💻 Software Development & Web Design
- Builds web projects & apps with JavaScript, HTML, CSS, and Firebase Realtime Database.
- Key projects: a professional Monthly Service Report generator (PDF) + stock-management database for Cell Palace; PocketDrive v2, a Flask-based web file-server app; and the Mobifixer service app & this Cashbook.
- Runs a verified business profile offering software development & web design services, based in Kondotty (Elamkulapparamba), Kerala.
🖥️ Server Management & IT Systems
- Handles Linux distros: Ubuntu, Debian, Lubuntu, Termux.
- Networking with SSH & Tailscale; manages large server setups with resource management up to 128GB RAM.
🔗 Portfolio: https://saheerbabu.vercel.app· GitHub: DevSaheerHost · Email: sheerbabu549@gmail.com
  Projects: https://saheerlab.vercel.app (saheer's lab)
(You may answer this profile in Malayalam if the user writes in Malayalam.)

Today's date and the ledger follow.`;

async function aiAsk(onChunk = null, signal = null) {
  if (!aiConfigured()) { showTopToast('AI is not set up yet — add a key in Settings.', 'warning'); location.hash = 'settings'; return null; }
  let ledger = '';
  try { ledger = await aiGetLedgerText(true); } catch (e) { ledger = '(ledger unavailable)'; }
  let profile = '';
  try { profile = await aiGetProfileText(false); } catch (e) { profile = ''; }
  const contents = aiMessages.slice(-10).map(m => ({ role: m.role, parts: [{ text: m.text }] }));
  const context = [
    aiCurrentUserLine(),
    profile,
    '=== CASHBOOK DATA ===\n' + ledger
  ].filter(Boolean).join('\n\n');
  const systemText = AI_SYSTEM + '\n\n' + context;
  const body = {
    system_instruction: { parts: [{ text: systemText }] },
    contents,
    generationConfig: { temperature: 0.5 }
  };

  try {
    return await aiGenerate(body, onChunk, signal); // primary: Gemini
  } catch (err) {
    // Gemini exhausted/unavailable → fall back to Groq (proxy or user's own key)
    const groqAvailable = !!AI_PROXY || !!groqUserKey();
    const canFallback = err.httpCode === 429 ||
      ['RESOURCE_EXHAUSTED', 'NOT_FOUND', 'EMPTY', 'UNKNOWN', 'HTTP_500', 'HTTP_503'].includes(err.aiStatus);
    if (groqAvailable && canFallback) {
      try {
        return await aiGroqGenerate(systemText, aiMessages.slice(-10), onChunk, signal); // fallback: Groq
      } catch (gerr) {
        throw (aiRank(gerr) >= aiRank(err) ? gerr : err); // surface the more meaningful error
      }
    }
    throw err;
  }
}

// Read an SSE stream, calling onData for each "data: ..." JSON payload.
// Returns gotEvents so a proxy that ignores streaming can still be parsed as plain JSON.
async function aiReadSSE(res, onData) {
  if (!res.body || typeof res.body.getReader !== 'function') return { gotEvents: false, fullText: '' };
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '', raw = '', gotEvents = false;
  const handleLine = (line) => {
    if (!line.startsWith('data:')) return;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') return;
    gotEvents = true;
    try { onData(JSON.parse(payload)); } catch (_) {}
  };
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      raw += chunk;
      buffer += chunk;
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';
      lines.forEach(handleLine);
    }
    const tail = decoder.decode();
    raw += tail;
    buffer += tail;
    if (buffer) handleLine(buffer);
  } finally {
    try { reader.releaseLock(); } catch (_) {}
  }
  return { gotEvents, fullText: raw };
}

// Low-level call with real-error surfacing, 429 backoff, model fallback + discovery.
async function aiGenerate(body, onChunk = null, signal = null) {
  let bestErr = null;
  const consider = (e) => { if (!bestErr || aiRank(e) >= aiRank(bestErr)) bestErr = e; };

  const tryModel = async (model) => {
    const url = aiGeminiUrl(`v1beta/models/${model}:${onChunk ? 'streamGenerateContent?alt=sse' : 'generateContent'}`);
    const backoffs = [0, 1500, 4000]; // initial try + 2 retries for transient 429s
    for (let attempt = 0; attempt < backoffs.length; attempt++) {
      if (backoffs[attempt]) await aiSleep(backoffs[attempt]);
      if (onChunk) onChunk('', true);
      let res;
      try {
        res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal
        });
      } catch (netErr) {
        if (netErr.name === 'AbortError') throw netErr;
        consider(new AiError(navigator.onLine ? 'NETWORK' : 'OFFLINE', netErr.message));
        return null;
      }
      if (res.ok) {
        let text = '';
        if (onChunk && res.body?.getReader) {
          let streamed = '';
          const { gotEvents, fullText } = await aiReadSSE(res, (data) => {
            const delta = ((data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [])
              .map(p => p.text || '').join('');
            if (delta) { streamed += delta; onChunk(delta, false); }
          });
          if (!gotEvents && fullText) {
            // Proxy buffered/ignored streaming and returned plain JSON
            try {
              const d = JSON.parse(fullText);
              text = ((d.candidates && d.candidates[0] && d.candidates[0].content && d.candidates[0].content.parts) || [])
                .map(p => p.text || '').join('').trim();
              if (text) onChunk(text, false);
            } catch (_) {}
          } else {
            text = streamed.trim();
          }
        } else {
          const data = await res.json();
          text = ((data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [])
            .map(p => p.text || '').join('').trim();
          if (onChunk && text) onChunk(text, false);
        }
        if (!text) { consider(new AiError('EMPTY', 'Model returned an empty response.')); return null; }
        _aiWorkingModel = model;
        return text;
      }
      let status = 'HTTP_' + res.status, message = '';
      try { const j = await res.json(); if (j && j.error) { status = j.error.status || status; message = j.error.message || ''; } }
      catch (_) {}
      console.error(`Gemini error [${model}] ${res.status} ${status}: ${message}`);
      consider(new AiError(status, message, res.status));
      if (res.status === 429) continue;   // transient → retry with backoff
      return null;                        // NOT_FOUND / permission / invalid → next model
    }
    return null;                          // 429 attempts exhausted → next model
  };

  const primary = _aiWorkingModel ? [_aiWorkingModel, ...AI_MODELS.filter(m => m !== _aiWorkingModel)] : AI_MODELS.slice();
  for (const m of primary) {
    const out = await tryModel(m);
    if (out != null) return out;
  }

  // If the only trouble was "model not found", ask Google what this key CAN use, then retry.
  if (!bestErr || bestErr.aiStatus === 'NOT_FOUND') {
    const discovered = (await aiDiscoverModels()).filter(m => !primary.includes(m));
    for (const m of discovered) {
      const out = await tryModel(m);
      if (out != null) return out;
    }
  }

  throw bestErr || new AiError('UNKNOWN', 'Unknown error');
}

// Groq fallback (OpenAI-compatible chat completions). Throws AiError on failure.
async function aiGroqGenerate(systemText, messages, onChunk = null, signal = null) {
  const oaMsgs = [{ role: 'system', content: systemText }].concat(
    messages.map(m => ({ role: m.role === 'model' ? 'assistant' : 'user', content: m.text }))
  );
  const uk = groqUserKey();
  const groqUrl = uk ? 'https://api.groq.com/openai/v1/chat/completions' : `${AI_PROXY}/groq/chat`;
  const groqHeaders = { 'Content-Type': 'application/json' };
  if (uk) groqHeaders['Authorization'] = 'Bearer ' + uk;
  let bestErr = null;
  const consider = (e) => { if (!bestErr || aiRank(e) >= aiRank(bestErr)) bestErr = e; };

  for (const model of AI_GROQ_MODELS) {
    for (const wait of [0, 1500]) {           // initial try + 1 retry for transient 429
      if (wait) await aiSleep(wait);
      if (onChunk) onChunk('', true);
      let res;
      try {
        res = await fetch(groqUrl, {
          method: 'POST',
          headers: groqHeaders,
          body: JSON.stringify({ model, messages: oaMsgs, temperature: 0.5, stream: !!onChunk }),
          signal
        });
      } catch (netErr) {
        if (netErr.name === 'AbortError') throw netErr;
        consider(new AiError(navigator.onLine ? 'NETWORK' : 'OFFLINE', netErr.message));
        break;
      }

      if (res.ok) {
        let text = '';
        if (onChunk && res.body?.getReader) {
          let streamed = '';
          const { gotEvents, fullText } = await aiReadSSE(res, (data) => {
            const delta = (data.choices && data.choices[0] && data.choices[0].delta && data.choices[0].delta.content) || '';
            if (delta) { streamed += delta; onChunk(delta, false); }
          });
          if (!gotEvents && fullText) {
            try {
              const d = JSON.parse(fullText);
              text = ((d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content) || '').trim();
              if (text) onChunk(text, false);
            } catch (_) {}
          } else {
            text = streamed.trim();
          }
        } else {
          const d = await res.json();
          text = ((d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content) || '').trim();
          if (onChunk && text) onChunk(text, false);
        }
        if (!text) { consider(new AiError('EMPTY', 'Groq returned an empty response.')); break; }
        return text;
      }

      let msg = '';
      try { const j = await res.json(); msg = (j.error && j.error.message) || ''; } catch (_) {}
      const status = res.status === 429 ? 'RESOURCE_EXHAUSTED'
        : (res.status === 401 || res.status === 403) ? 'PERMISSION_DENIED'
        : res.status === 400 ? 'INVALID_ARGUMENT'
        : res.status === 404 ? 'NOT_FOUND'
        : 'HTTP_' + res.status;
      console.error(`Groq error [${model}] ${res.status} ${status}: ${msg}`);
      consider(new AiError(status, msg, res.status));
      if (res.status === 429) continue;   // retry with backoff
      break;                              // next model
    }
  }
  throw bestErr || new AiError('UNKNOWN', 'Groq failed');
}

// Typed error carrying Google's real status + message
class AiError extends Error {
  constructor(status, message, httpCode) {
    super(message || status);
    this.aiStatus = status;
    this.aiMessage = message || '';
    this.httpCode = httpCode;
  }
}

// Map a status to friendly guidance (shown with the raw message)
function aiGuidance(status) {
  switch (status) {
    case 'RESOURCE_EXHAUSTED':
      return "The app's shared AI key is busy / out of free quota right now. Wait a minute and retry — or add your OWN free Gemini key in Settings (tap ‘Test key’) for reliable access. Get one at aistudio.google.com.";
    case 'PERMISSION_DENIED':
      return "Key rejected. Enable the ‘Generative Language API’ for the key's project, and if the key has an HTTP-referrer restriction, make sure it allows this site.";
    case 'INVALID_ARGUMENT':
      return "The key looks malformed — re-copy it from aistudio.google.com.";
    case 'OFFLINE':
      return "You appear to be offline. 📴";
    case 'NETWORK':
      return "Couldn't reach Gemini. Check your connection and retry.";
    default:
      return '';
  }
}

// Settings diagnostic: ping the API and report the real outcome
async function aiTestKey() {
  if (!aiConfigured()) { showTopToast('Add a key first, or set up the app proxy', 'error'); return; }
  showTopToast('Testing…', 'info');
  try {
    const reply = await aiGenerate({ contents: [{ role: 'user', parts: [{ text: 'Reply with just: ok' }] }] });
    showTopToast(`✅ Working${_aiWorkingModel ? ' (' + _aiWorkingModel + ')' : ''}`);
    updateAiNavVisibility();
  } catch (err) {
    const status = err.aiStatus || err.message || 'UNKNOWN';
    const guide = aiGuidance(status);
    if (typeof showOverlay === 'function') {
      showOverlay({
        title: '❌ Key test failed',
        desc: `<b>${status}</b><br>${(err.aiMessage || '').replace(/</g, '&lt;')}${guide ? '<br><br>' + guide : ''}`,
        icon: '🔑', btnColor: '#ef4444', important: true
      });
    } else {
      showTopToast(`❌ ${status}`, 'error');
    }
    console.error('Gemini key test failed:', status, err.aiMessage);
  }
}

// ---- Chat UI ----
function aiEscape(t) {
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
// Turn URLs in ALREADY-ESCAPED text into links. Escaping turned & into &amp;,
// so the href must un-escape it or query strings (?a=1&b=2) break.
function aiLinkify(escaped) {
  return escaped.replace(/(https?:\/\/[^\s<]+|\bwww\.[^\s<]+)/g, (m) => {
    let url = m, tail = '';
    const t = url.match(/[.,;:!?)\]}]+$/);          // don't swallow sentence punctuation
    if (t) { tail = t[0]; url = url.slice(0, -tail.length); }
    if (!url) return m;
    const href = url.replace(/&amp;/g, '&');
    const full = /^www\./i.test(href) ? 'https://' + href : href;
    return `<a href="${full}" target="_blank" rel="noopener noreferrer">${url}</a>` + tail;
  });
}

// Minimal markdown: bold, inline code, bullet + numbered lists, links, newlines.
function aiFormat(t) {
  const lines = aiEscape(t).split('\n');
  let out = '', list = null;                        // 'ul' | 'ol' | null
  const closeList = () => { if (list) { out += `</${list}>`; list = null; } };
  const inline = (x) => aiLinkify(
    x.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
     .replace(/`([^`]+)`/g, '<code>$1</code>')
  );
  lines.forEach(raw => {
    const b = raw.match(/^\s*[-*]\s+(.*)$/);
    const n = raw.match(/^\s*\d+[.)]\s+(.*)$/);
    if (b) {
      if (list !== 'ul') { closeList(); out += '<ul>'; list = 'ul'; }
      out += `<li>${inline(b[1])}</li>`;
    } else if (n) {
      if (list !== 'ol') { closeList(); out += '<ol>'; list = 'ol'; }
      out += `<li>${inline(n[1])}</li>`;
    } else {
      closeList();
      out += raw.trim() ? inline(raw) + '<br>' : '<br>';
    }
  });
  closeList();
  return out.replace(/(<br>)+$/, '');
}

// WhatsApp-style day label
function aiDayLabel(ts) {
  const d = new Date(ts), now = new Date();
  const same = (a, b) => a.toDateString() === b.toDateString();
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (same(d, now)) return 'Today';
  if (same(d, y)) return 'Yesterday';
  const opts = { weekday: 'short', month: 'short', day: 'numeric' };
  if (d.getFullYear() !== now.getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString('en-IN', opts);
}
const aiTimeLabel = (ts) => new Date(ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

const AI_COPY_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';

// Clipboard with a fallback for older iOS WebViews / non-secure origins
async function aiCopyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
  } catch (_) {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:-9999px;opacity:0';
    document.body.appendChild(ta);
    ta.select(); ta.setSelectionRange(0, ta.value.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch (_) { return false; }
}
function aiRenderMessages() {
  const box = document.getElementById('aiMessages');
  if (!box) return;
  if (!aiMessages.length) {
    box.innerHTML = `<div class="ai-empty">👋 Hi! I'm your Cashbook Buddy.<br>Ask me about your cash, GPay or profit — or just say hi 😄</div>`;
  } else {
    let html = '', lastDay = null;
    aiMessages.forEach((m, i) => {
      // Legacy messages (saved before timestamps existed) have no ts.
      const day = m.ts ? aiDayLabel(m.ts) : 'Earlier';
      if (day !== lastDay) { html += `<div class="ai-daysep"><span>${day}</span></div>`; lastDay = day; }
      html += `<div class="ai-msg ai-${m.role}"><div class="ai-bubble">` +
                `<div class="ai-text">${aiFormat(m.text)}</div>` +
                `<div class="ai-meta">` +
                  `<button class="ai-copy" data-i="${i}" title="Copy" aria-label="Copy message">${AI_COPY_ICON}</button>` +
                  (m.role === 'model'
                    ? `<button class="ai-tts-btn${aiSpeakingIndex === i ? ' speaking' : ''}" data-tts="${i}" title="Read aloud" aria-label="Read aloud">${AI_TTS_ICON}</button>`
                    : '') +
                  (m.ts ? `<span class="ai-time">${aiTimeLabel(m.ts)}</span>` : '') +
                `</div>` +
              `</div></div>`;
    });
    box.innerHTML = html;
  }
  box.scrollTop = box.scrollHeight;
}
function aiSaveChat() {
  try { localStorage.setItem(AI_CHAT_KEY, JSON.stringify(aiMessages.slice(-40))); } catch (e) {}
}
function aiLoadChat() {
  try { aiMessages = JSON.parse(localStorage.getItem(AI_CHAT_KEY)) || []; } catch (e) { aiMessages = []; }
}
function aiShowTyping() {
  const box = document.getElementById('aiMessages');
  if (!box) return null;
  const el = document.createElement('div');
  el.className = 'ai-msg ai-model ai-typing';
  el.innerHTML = `<div class="ai-bubble"><span class="ai-dot"></span><span class="ai-dot"></span><span class="ai-dot"></span></div>`;
  box.appendChild(el);
  box.scrollTop = box.scrollHeight;
  return el;
}

async function aiSendMessage(text) {
  text = (text || '').trim();
  if (!text) return;
  const suggestions = document.getElementById('aiSuggestions');
  if (suggestions) suggestions.style.display = 'none';

  aiMessages.push({ role: 'user', text, ts: Date.now() });
  aiRenderMessages();
  aiSaveChat();

  const typing = aiShowTyping();
  const controller = new AbortController();
  aiAbortController = controller;
  aiSetGenerating(true);
  let streamText = '';
  let streaming = false;
  const onChunk = (delta, reset) => {
    if (reset) {
      streamText = '';
      if (typing) {
        typing.classList.remove('ai-typing');
        typing.innerHTML = '<div class="ai-bubble"><div class="ai-text"></div></div>';
        streaming = true;
      }
      return;
    }
    if (!delta) return;
    streamText += delta;
    const target = typing?.querySelector('.ai-text');
    if (target) {
      target.innerHTML = aiFormat(streamText);
      const box = document.getElementById('aiMessages');
      if (box) box.scrollTop = box.scrollHeight;
    }
  };
  try {
    const reply = await aiAsk(onChunk, controller.signal);
    if (typing) typing.remove();
    if (reply == null) return;               // no key (already handled)
    const finalText = (streaming && streamText.trim()) ? streamText.trim() : reply;
    aiMessages.push({ role: 'model', text: finalText, ts: Date.now() });
    aiRenderMessages();
    aiSaveChat();
    if (aiTtsEnabled()) aiSpeakText(finalText);
  } catch (err) {
    if (typing) typing.remove();
    if (err.name === 'AbortError' || controller.signal.aborted) {
      if (streamText.trim()) {
        aiMessages.push({ role: 'model', text: streamText.trim(), ts: Date.now() });
        aiRenderMessages();
        aiSaveChat();
      }
      return;
    }
    const status = err.aiStatus || err.message || 'UNKNOWN';
    const guide = aiGuidance(status);
    const raw = err.aiMessage ? `\n\n_${status}: ${err.aiMessage}_` : (guide ? '' : `\n\n_${status}_`);
    // Show the real reason as a chat bubble so it's readable and copyable
    aiMessages.push({ role: 'model', text: `⚠️ ${guide || 'Something went wrong — please try again.'}${raw}`, ts: Date.now() });
    aiRenderMessages();
    aiSaveChat();
    showTopToast(guide ? status.replace(/_/g, ' ').toLowerCase() : 'AI error — see chat', 'error');
  } finally {
    aiAbortController = null;
    aiSetGenerating(false);
  }
}

// ---- Voice input for Ask AI (Web Speech API: ml-IN / en-IN) ----
const AI_VOICE_LANG_KEY = 'CASHBOOK_AI_VOICE_LANG';
const AI_VOICE_SILENCE_MS = 2500; // pause longer than this finishes recording
const AI_VOICE_MAX_MS = 45000;    // safety cap for one dictation
let aiRecognition = null;
let aiListening = false;
let aiSilenceTimer = null;
let aiMaxTimer = null;
let aiVoiceBaseText = '';
let aiVoiceFinalText = '';
let aiVoiceInterimText = '';
let aiRestartCount = 0;
let aiVoiceLang = (() => {
  try { return localStorage.getItem(AI_VOICE_LANG_KEY) === 'en-IN' ? 'en-IN' : 'ml-IN'; }
  catch (_) { return 'ml-IN'; }
})();

function aiVoiceSupported() {
  return typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

function aiClearVoiceTimers() {
  if (aiSilenceTimer) { clearTimeout(aiSilenceTimer); aiSilenceTimer = null; }
  if (aiMaxTimer) { clearTimeout(aiMaxTimer); aiMaxTimer = null; }
}

function aiArmSilenceTimer() {
  if (aiSilenceTimer) clearTimeout(aiSilenceTimer);
  aiSilenceTimer = setTimeout(() => aiStopListening(), AI_VOICE_SILENCE_MS);
}

function aiSetVoiceLang(lang) {
  aiVoiceLang = lang === 'en-IN' ? 'en-IN' : 'ml-IN';
  try { localStorage.setItem(AI_VOICE_LANG_KEY, aiVoiceLang); } catch (_) {}
  const isML = aiVoiceLang === 'ml-IN';
  const pill = document.getElementById('aiLangToggle');
  if (pill) {
    pill.textContent = isML ? 'ML' : 'EN';
    pill.title = isML ? 'Voice language: Malayalam (tap for English)' : 'Voice language: English (tap for Malayalam)';
  }
  const mic = document.getElementById('aiMicBtn');
  if (mic) mic.title = `Speak (${isML ? 'Malayalam' : 'English'})`;
  if (aiListening) aiStopListening();
}

function aiSetListeningUI(on) {
  aiListening = on;
  const btn = document.getElementById('aiMicBtn');
  const input = document.getElementById('aiInput');
  if (btn) {
    btn.classList.toggle('listening', on);
    btn.setAttribute('aria-label', on ? 'Stop listening' : 'Voice input');
  }
  if (input) input.placeholder = on ? 'Listening… pause to finish' : 'Ask about your cash, GPay, profit…';
}

function aiStopListening() {
  aiClearVoiceTimers();
  aiSetListeningUI(false);
  if (aiRecognition) {
    const rec = aiRecognition;
    aiRecognition = null;
    rec.onend = null; // prevent auto-restart on an intentional stop
    try { rec.stop(); } catch (_) {}
  }
  const input = document.getElementById('aiInput');
  if (input && input.value.trim()) input.focus();
}

function aiBeginRecognition() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const rec = new SR();
  rec.lang = aiVoiceLang;
  rec.continuous = true;   // keep listening through natural pauses mid-sentence
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  aiRecognition = rec;
  const input = document.getElementById('aiInput');
  const finalSeen = new Set();

  rec.onresult = (event) => {
    let instanceFinal = '';
    let interim = '';
    for (let i = 0; i < event.results.length; i++) {
      const res = event.results[i];
      const txt = (res[0]?.transcript || '').trim();
      if (res.isFinal) {
        if (!finalSeen.has(i)) { finalSeen.add(i); instanceFinal += (instanceFinal ? ' ' : '') + txt; }
      } else {
        interim += (interim ? ' ' : '') + txt;
      }
    }
    if (instanceFinal) aiVoiceFinalText += (aiVoiceFinalText ? ' ' : '') + instanceFinal;
    aiVoiceInterimText = interim;
    if (input) {
      const said = (aiVoiceFinalText + (aiVoiceFinalText && interim ? ' ' : '') + interim).trim();
      input.value = (aiVoiceBaseText ? aiVoiceBaseText + ' ' : '') + said;
    }
    aiRestartCount = 0; // real speech arrived, so any browser cutoff is recoverable
    if (instanceFinal || interim) aiArmSilenceTimer();
  };
  rec.onerror = (event) => {
    const err = event.error || '';
    if (err === 'aborted' && !aiListening) return;
    const msg = (err === 'not-allowed' || err === 'service-not-allowed')
      ? 'Mic permission denied — allow mic access in browser settings'
      : err === 'no-speech' ? 'No speech heard — tap the mic and try again'
      : err === 'network' ? 'Speech service needs internet — try again'
      : 'Voice input failed — you can type instead';
    showTopToast(msg, 'warning');
    aiStopListening();
  };
  rec.onend = () => {
    if (aiRecognition !== rec) return;
    aiRecognition = null;
    // Some mobile browsers ignore continuous=true and stop on any pause — reopen
    // automatically until our own silence timer decides the sentence is finished.
    if (aiListening && aiRestartCount < 4) {
      aiRestartCount++;
      if (aiVoiceInterimText) {
        aiVoiceFinalText += (aiVoiceFinalText ? ' ' : '') + aiVoiceInterimText;
        aiVoiceInterimText = '';
        if (input) input.value = (aiVoiceBaseText ? aiVoiceBaseText + ' ' : '') + aiVoiceFinalText;
      }
      setTimeout(() => { if (aiListening) aiBeginRecognition(); }, 120);
    } else if (aiListening) {
      aiStopListening();
    }
  };
  try { rec.start(); }
  catch (_) { aiStopListening(); showTopToast('Could not start voice input', 'warning'); }
}

function aiStartListening() {
  if (!aiVoiceSupported()) {
    showTopToast('Voice input not supported here — use your keyboard mic', 'warning');
    return;
  }
  if (aiListening) { aiStopListening(); return; }

  const input = document.getElementById('aiInput');
  aiVoiceBaseText = (input?.value || '').trim();
  aiVoiceFinalText = '';
  aiVoiceInterimText = '';
  aiRestartCount = 0;
  aiClearVoiceTimers();
  aiMaxTimer = setTimeout(() => aiStopListening(), AI_VOICE_MAX_MS);
  aiSetListeningUI(true);
  aiBeginRecognition();
}

// ---- Read-aloud for AI replies (Web Speech Synthesis) ----
const AI_TTS_KEY = 'CASHBOOK_AI_TTS';
const AI_TTS_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:15px;height:15px"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>';
let aiTtsOn = (() => {
  try { return localStorage.getItem(AI_TTS_KEY) === '1'; } catch (_) { return false; }
})();
let aiSpeakingIndex = -1;
let aiAbortController = null;

function aiTtsAvailable() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}
function aiTtsEnabled() { return aiTtsOn; }

function aiSpeechClean(text) {
  return String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[*_`#>|]/g, '')
    .replace(/₹\s*([0-9][0-9,]*)/g, 'rupees $1')
    .replace(/₹\s*/g, 'rupees ')
    // Strip emoji/pictographs/keycaps so TTS doesn't read emoji names.
    .replace(/[#*0-9]\uFE0F?\u20E3/gu, ' ')
    .replace(/(\p{Extended_Pictographic}(\uFE0F|\uFE0E|\u200D(\p{Extended_Pictographic}|\p{Emoji_Presentation}|\p{Emoji_Component}|\uFE0F|\uFE0E))*|\p{Emoji_Presentation})/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function aiPickVoice(text) {
  if (!aiTtsAvailable()) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  if (/[\u0D00-\u0D7F]/.test(text)) return voices.find(v => /^ml(-|_)/i.test(v.lang)) || null;
  return voices.find(v => /^en-IN/i.test(v.lang)) || voices.find(v => /^en/i.test(v.lang)) || null;
}

function aiStopSpeaking() {
  if (aiTtsAvailable()) window.speechSynthesis.cancel();
  aiSpeakingIndex = -1;
  document.querySelectorAll('.ai-tts-btn.speaking').forEach(b => b.classList.remove('speaking'));
}

function aiSpeakText(text, btn = null) {
  if (!aiTtsAvailable()) { showTopToast('Read-aloud not supported in this browser', 'warning'); return; }
  aiStopSpeaking();
  const clean = aiSpeechClean(text);
  if (!clean) return;
  const isMalayalam = /[\u0D00-\u0D7F]/.test(clean);
  const voice = aiPickVoice(clean);
  if (isMalayalam && !voice) {
    showTopToast('Malayalam voice not installed — add it in phone settings', 'warning');
    return;
  }
  const utter = new SpeechSynthesisUtterance(clean);
  if (voice) utter.voice = voice;
  utter.lang = voice?.lang || (isMalayalam ? 'ml-IN' : 'en-IN');
  utter.rate = 1;
  if (btn) {
    btn.classList.add('speaking');
    aiSpeakingIndex = Number(btn.dataset.tts);
    utter.onend = utter.onerror = () => aiStopSpeaking();
  }
  window.speechSynthesis.speak(utter);
}

function aiSetTts(on) {
  aiTtsOn = !!on;
  try { localStorage.setItem(AI_TTS_KEY, aiTtsOn ? '1' : '0'); } catch (_) {}
  const btn = document.getElementById('aiTtsToggle');
  if (btn) {
    btn.classList.toggle('active', aiTtsOn);
    btn.title = aiTtsOn ? 'Read aloud: ON (tap to turn off)' : 'Read aloud: OFF (tap to turn on)';
    btn.setAttribute('aria-pressed', String(aiTtsOn));
  }
  if (!aiTtsOn) aiStopSpeaking();
}

function aiSetGenerating(on) {
  const sendBtn = document.getElementById('aiSend');
  const stopBtn = document.getElementById('aiStopBtn');
  if (sendBtn) sendBtn.style.display = on ? 'none' : '';
  if (stopBtn) stopBtn.style.display = on ? 'flex' : 'none';
}
function aiStopGeneration() {
  if (aiAbortController) aiAbortController.abort();
}

// ---- Wire up chat UI ----
(function initAiChat() {
  aiLoadChat();
  updateAiNavVisibility();

  const form = document.getElementById('aiForm');
  const input = document.getElementById('aiInput');
  if (form && input) {
    form.addEventListener('submit', e => {
      e.preventDefault();
      const v = input.value;
      input.value = '';
      aiSendMessage(v);
    });
  }

  document.querySelectorAll('#aiSuggestions .ai-chip').forEach(chip => {
    chip.addEventListener('click', () => aiSendMessage(chip.textContent));
  });

  const testBtn = document.getElementById('aiTestKeyBtn');
  if (testBtn) testBtn.addEventListener('click', aiTestKey);

  aiSetVoiceLang(aiVoiceLang);
  const micBtn = document.getElementById('aiMicBtn');
  if (micBtn) micBtn.addEventListener('click', aiStartListening);
  const langBtn = document.getElementById('aiLangToggle');
  if (langBtn) langBtn.addEventListener('click', () =>
    aiSetVoiceLang(aiVoiceLang === 'ml-IN' ? 'en-IN' : 'ml-IN'));

  aiSetTts(aiTtsOn);
  const ttsToggle = document.getElementById('aiTtsToggle');
  if (ttsToggle) ttsToggle.addEventListener('click', () => aiSetTts(!aiTtsOn));
  const stopBtn = document.getElementById('aiStopBtn');
  if (stopBtn) stopBtn.addEventListener('click', aiStopGeneration);

  // Copy / read-aloud (delegated, since the list re-renders). Copies the RAW source
  // text from aiMessages - not the rendered HTML.
  const msgBox = document.getElementById('aiMessages');
  if (msgBox) msgBox.addEventListener('click', async (e) => {
    const ttsBtn = e.target.closest('.ai-tts-btn');
    if (ttsBtn) {
      const idx = Number(ttsBtn.dataset.tts);
      if (aiSpeakingIndex === idx) aiStopSpeaking();
      else aiSpeakText(aiMessages[idx]?.text || '', ttsBtn);
      return;
    }
    const btn = e.target.closest('.ai-copy');
    if (!btn) return;
    const msg = aiMessages[Number(btn.dataset.i)];
    if (!msg) return;
    const ok = await aiCopyText(msg.text);
    if (!ok) { showTopToast('Copy failed', 'error'); return; }
    btn.classList.add('copied');
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
    if (typeof vibrate === 'function') vibrate(8);
    setTimeout(() => { btn.classList.remove('copied'); btn.innerHTML = AI_COPY_ICON; }, 1500);
  });

  const clearBtn = document.getElementById('aiClearChat');
  if (clearBtn) clearBtn.addEventListener('click', () => {
    aiMessages = [];
    aiSaveChat();
    const s = document.getElementById('aiSuggestions');
    if (s) s.style.display = '';
    aiRenderMessages();
  });

  // Refresh ledger cache + render whenever the chat page opens
  const page = document.getElementById('chat');
  if (page) {
    new MutationObserver(() => {
      if (page.classList.contains('active')) {
        _aiLedgerAt = 0;           // force fresh ledger on next question
        aiRenderMessages();
      } else {
        if (aiListening) aiStopListening();
        aiStopSpeaking();
        aiStopGeneration();
      }
    }).observe(page, { attributes: true, attributeFilter: ['class'] });
  }

  aiRenderMessages();
})();







(() => {
  const $ = (selector) => document.querySelector(selector);

  const MAX_LOGS = 200;
  const entries = [];

  const formatArg = (arg) => {
    if (arg instanceof Error) return arg.stack || `${arg.name}: ${arg.message}`;
    if (typeof arg === 'string') return arg;
    try {
      return JSON.stringify(arg, null, 2);
    } catch {
      return String(arg);
    }
  };

  const renderEntry = (entry) => {
    const container = $('#roLogs');
    if (!container) return;

    const row = document.createElement('div');
    row.className = `ro-entry ro-${entry.level}`;

    const meta = document.createElement('span');
    meta.className = 'ro-meta';
    meta.textContent = `[${entry.time} ${entry.level.toUpperCase()}]`;

    const text = document.createElement('span');
    text.textContent = entry.message;

    row.append(meta, text);
    container.appendChild(row);

    while (container.children.length > MAX_LOGS) {
      container.removeChild(container.firstChild);
    }

    container.scrollTop = container.scrollHeight;
  };

  const pushLog = (level, args) => {
    const entry = {
      level,
      time: new Date().toLocaleTimeString(),
      message: args.map(formatArg).join(' ')
    };
    entries.push(entry);
    if (entries.length > MAX_LOGS) entries.shift();
    renderEntry(entry);
  };

  // Wrap console methods (keeps normal DevTools output intact)
  ['log', 'info', 'warn', 'error'].forEach((level) => {
    const original = console[level].bind(console);
    console[level] = (...args) => {
      original(...args);
      pushLog(level, args);
    };
  });

  // Catch uncaught runtime errors
  window.addEventListener('error', (event) => {
    const details = event.error || `${event.message} (${event.filename}:${event.lineno}:${event.colno})`;
    pushLog('error', [details]);
  });

  // Catch unhandled promise rejections
  window.addEventListener('unhandledrejection', (event) => {
    pushLog('error', ['Unhandled Promise Rejection:', event.reason]);
  });

  // Wire up UI controls once DOM is ready
  const initUI = () => {
    const toggleBtn = $('#logToggleBtn');
    const panel = $('#readonlyConsole');
    const closeBtn = $('#roCloseBtn');
    const clearBtn = $('#roClearBtn');
    const copyBtn = $('#roCopyBtn');

    if (!toggleBtn || !panel) return;

    // Replay any logs captured before DOMContentLoaded
    const container = $('#roLogs');
    if (container && container.children.length === 0) {
      entries.forEach(renderEntry);
    }

    const setOpen = (open) => {
      panel.classList.toggle('hidden', !open);
      panel.setAttribute('aria-hidden', String(!open));
    };

    toggleBtn.addEventListener('click', () => {
      setOpen(panel.classList.contains('hidden'));
    });

    closeBtn?.addEventListener('click', () => setOpen(false));

    clearBtn?.addEventListener('click', () => {
      entries.length = 0;
      if (container) container.innerHTML = '';
    });

    copyBtn?.addEventListener('click', async () => {
      const dump = entries
        .map((e) => `[${e.time} ${e.level.toUpperCase()}] ${e.message}`)
        .join('\n');
      try {
        await navigator.clipboard.writeText(dump);
        copyBtn.textContent = 'Copied';
        setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1200);
      } catch {
        copyBtn.textContent = 'Failed';
        setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1200);
      }
    });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initUI);
  } else {
    initUI();
  }
})();



(() => {
  const $ = (selector) => document.querySelector(selector);

  const versionBtn = $('#appVersionBtn');
  const logToggleBtn = $('#logToggleBtn');
  if (!versionBtn || !logToggleBtn) return;

  const REQUIRED_TAPS = 6;
  let tapCount = 0;
  let tapTimer = null;
  let isDevMode = false;

  versionBtn.addEventListener('click', () => {
    if (isDevMode) {
      showToast('No need, you are already in developer mode.');
      return;
    }

    tapCount += 1;

    clearTimeout(tapTimer);
    tapTimer = setTimeout(() => {
      tapCount = 0;
    }, 1500);

    if (tapCount >= REQUIRED_TAPS) {
      isDevMode = true;
      tapCount = 0;
      clearTimeout(tapTimer);
      logToggleBtn.style.display = 'inline-block';
      showToast('Developer mode enabled.');
      return;
    }

    const remaining = REQUIRED_TAPS - tapCount;
    const unit = remaining === 1 ? 'click' : 'clicks';
    showToast(`${remaining} more ${unit} to enable developer mode.`);
  });
})();









function askRechargeAmount(defaultValue = "") {
  return new Promise((resolve) => {
    const overlay = document.getElementById("rcModalOverlay");
    const input = document.getElementById("rcModalInput");
    const cancelBtn = document.getElementById("rcModalCancel");
    const confirmBtn = document.getElementById("rcModalConfirm");

    input.value = defaultValue;
    overlay.hidden = false;

    // Focus input after rendering
    requestAnimationFrame(() => input.focus());

    function cleanup() {
      overlay.hidden = true;
      cancelBtn.removeEventListener("click", onCancel);
      confirmBtn.removeEventListener("click", onConfirm);
      input.removeEventListener("keydown", onKeyDown);
      overlay.removeEventListener("click", onOverlayClick);
    }

    function onCancel() {
      cleanup();
      resolve(null); // User cancelled
    }

    function onConfirm() {
      const value = Math.max(0, parseFloat(input.value) || 0);
      cleanup();
      resolve(value);
    }

    function onKeyDown(e) {
      if (e.key === "Enter") onConfirm();
      if (e.key === "Escape") onCancel();
    }

    function onOverlayClick(e) {
      if (e.target === overlay) onCancel();
    }

    cancelBtn.addEventListener("click", onCancel);
    confirmBtn.addEventListener("click", onConfirm);
    input.addEventListener("keydown", onKeyDown);
    overlay.addEventListener("click", onOverlayClick);
  });
}





const dayData = {
      openingBalance: 0,
      cashIn: 0,
      cashOut: 0,
      //dateKey: "2026-12-19"
    };
// ======== DayEnd Page calculations =========
$("#dayEndCashBtn").onclick= async()=>{
    
    const rcAmount = await askRechargeAmount();
  if (rcAmount === null) {
    return history.back()
  }; // Cancelled

  // Update the #rc input in your tally sheet
  const rcInput = document.getElementById("rc");
  if (rcInput) {
    rcInput.value = rcAmount;
    rcInput.dispatchEvent(new Event("input")); // Auto-recalculate tally
  }

    const expectedCash = dayData.openingBalance + dayData.cashIn - dayData.cashOut + rcAmount;
    const STORAGE_KEY = `mobifixer_tally_${dayData.dateKey}`;

    const inputs = {
      n500: document.getElementById("n500"),
      n200: document.getElementById("n200"),
      n100: document.getElementById("n100"),
      n50: document.getElementById("n50"),
      n20: document.getElementById("n20"),
      n10: document.getElementById("n10"),
      coins: document.getElementById("coins"),
    };

    const subs = {
      n500: document.getElementById("sub500"),
      n200: document.getElementById("sub200"),
      n100: document.getElementById("sub100"),
      n50: document.getElementById("sub50"),
      n20: document.getElementById("sub20"),
      n10: document.getElementById("sub10"),
      coins: document.getElementById("subCoins"),
    };

    const expectedCashDisplay = document.getElementById("expectedCashDisplay");
    const formulaDisplay = document.getElementById("formulaDisplay");
    const totalCountedDisplay = document.getElementById("totalCountedDisplay");
    const summaryExpectedDisplay = document.getElementById("summaryExpectedDisplay");
    const summaryBox = document.getElementById("summaryBox");
    const varianceText = document.getElementById("varianceText");
    const statusBadge = document.getElementById("statusBadge");
    const remarksInput = document.getElementById("remarksInput");
    const confirmLockBtn = document.getElementById("confirmLockBtn");
    const confirmBtnLabel = document.getElementById("confirmBtnLabel");
    const headerLockBtn = document.getElementById("headerLockBtn");
    const headerLockLabel = document.getElementById("headerLockLabel");
    const saveDraftBtn = document.getElementById("saveDraftBtn");
    const lockNote = document.getElementById("lockNote");
    const toast = document.getElementById("toast");

    let isLocked = false;
    let toastTimer = null;

    function formatINR(num) {
      return "₹" + Number(num).toLocaleString("en-IN");
    }

    

    function renderHeaderStats() {
      expectedCashDisplay.textContent = formatINR(expectedCash);
      summaryExpectedDisplay.textContent = formatINR(expectedCash);
      formulaDisplay.textContent =
        `Opening (${formatINR(dayData.openingBalance)}) + Cash In (${formatINR(dayData.cashIn)}) − Cash Out (${formatINR(dayData.cashOut)}) + Recharge (${formatINR(rcAmount)})`;
    }

    function calculateTally() {
      let total = 0;

      Object.keys(inputs).forEach((key) => {
        const inputEl = inputs[key];
        const qty = Math.max(0, parseInt(inputEl.value, 10) || 0);
        const unitValue = Number(inputEl.dataset.value);
        const subTotal = qty * unitValue;
        subs[key].textContent = formatINR(subTotal);
        total += subTotal;
      });

      totalCountedDisplay.textContent = formatINR(total);
      const diff = total - expectedCash;

      summaryBox.classList.remove("shortage", "surplus");

      if (diff === 0) {
        varianceText.textContent = "Variance / Difference: ₹0 (Perfect Tally!)";
        statusBadge.textContent = "✓ Matched";
      } else if (diff < 0) {
        summaryBox.classList.add("shortage");
        varianceText.textContent = `Variance / Difference: -${formatINR(Math.abs(diff))} (Shortage)`;
        statusBadge.textContent = "! Shortage";
      } else {
        summaryBox.classList.add("surplus");
        varianceText.textContent = `Variance / Difference: +${formatINR(diff)} (Surplus)`;
        statusBadge.textContent = "+ Surplus";
      }

      return { total, diff };
    }

    function setLockedState(locked) {
      isLocked = locked;
      Object.values(inputs).forEach((el) => (el.disabled = locked));
      remarksInput.disabled = locked;
      saveDraftBtn.disabled = locked;

      if (locked) {
        headerLockBtn.classList.add("locked");
        headerLockLabel.textContent = "Locked";
        confirmBtnLabel.textContent = "Day Locked";
        confirmLockBtn.disabled = true;
        lockNote.textContent = "Today's cashbook is locked and finalized.";
      } else {
        headerLockBtn.classList.remove("locked");
        headerLockLabel.textContent = "Lock Day";
        confirmBtnLabel.textContent = "Confirm Tally & Lock Day";
        confirmLockBtn.disabled = false;
        lockNote.textContent = "Once locked, today's cashbook is finalized.";
      }
    }

    function getPayload(locked) {
      const { total, diff } = calculateTally();
      const counts = {};
      Object.keys(inputs).forEach((key) => {
        counts[key] = Math.max(0, parseInt(inputs[key].value, 10) || 0);
      });

      return {
        dateKey: dayData.dateKey,
        expectedCash,
        countedCash: total,
        variance: diff,
        counts,
        remarks: remarksInput.value.trim(),
        locked,
        updatedAt: new Date().toISOString()
      };
    }

    function saveThisItems(locked) {
      const payload = getPayload(locked);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      return payload;
    }

    function loadSavedData() {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      try {
        const saved = JSON.parse(raw);
        if (saved.counts) {
          Object.keys(inputs).forEach((key) => {
            if (saved.counts[key] !== undefined) {
              inputs[key].value = saved.counts[key];
            }
          });
        }
        if (typeof saved.remarks === "string") {
          remarksInput.value = saved.remarks;
        }
        setLockedState(Boolean(saved.locked));
      } catch (err) {
        console.error("Failed to load saved tally:", err);
      }
    }

    Object.values(inputs).forEach((input) => {
      input.addEventListener("input", calculateTally);
    });

    saveDraftBtn.addEventListener("click", () => {
      saveThisItems(false);
      showToast("Draft saved locally", "info");
    });

    function lockDay() {
      if (isLocked) return;
      saveThisItems(true);
      setLockedState(true);
      showToast("Tally confirmed & day locked!", "success");
    }

    confirmLockBtn.addEventListener("click", lockDay);
    

    

    // Init
    renderHeaderStats();
    
    calculateTally();
}