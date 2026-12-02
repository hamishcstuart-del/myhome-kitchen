/* ============================================================
   myhome-kitchen — Core State, Supabase Layer & Health Engine
   ============================================================ */

const SUPABASE_URL = 'https://fedmxmkrbgwlhygpkksi.supabase.co';
const SUPABASE_KEY = 'sb_publishable_z83PEhDYauk-VZoEsvNWcg_pPOPRUIy';
const WORKER_URL = 'https://script.google.com/macros/s/AKfycbzVuXDgVXdOjiQJ8BHcHcfdo8GVAwVv9agwr_At-LVbaTHLBePt-MBoj_yAiq8RhurgJA/exec';

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// Strict Single-Module Shell: Switcher drawer renders ONLY when LIVE_MODULES.length > 1
const LIVE_MODULES = [
  { id: 'kitchen', label: 'myhome-kitchen', accent: '#E07A5F' }
];
let ACTIVE_MODULE = 'kitchen';

const NHMRC_PRESETS = {
  'Australian Average Adult': { energy_kj: 8700, energy_kcal: 2080, fibre_g: 30, protein_g: 64, plant_points: 30, biome_boosts: 2 },
  'Female Baseline':          { energy_kj: 7600, energy_kcal: 1815, fibre_g: 25, protein_g: 46, plant_points: 30, biome_boosts: 2 },
  'Male Baseline':            { energy_kj: 9800, energy_kcal: 2340, fibre_g: 30, protein_g: 64, plant_points: 30, biome_boosts: 2 },
  'Active / Endurance':       { energy_kj: 11200, energy_kcal: 2680, fibre_g: 35, protein_g: 100, plant_points: 35, biome_boosts: 2 }
};

const COACH_MARKS = {
  plan: 'Plan your week by meal slot, toggle Batch Cook to auto-link next-day leftovers, then tap Generate List.',
  recipes: 'Your upcoming meals stay pinned at the top. Use the cascading pills below to narrow by occasion and dish type.',
  pantry: 'Track fridge expiry dates and staples here. Cooking a recipe automatically deducts matched ingredients.',
  shop: 'Groceries group by supermarket walk order with Food & Household support—tap Finish Shop to restock your Pantry.'
};

let AUTH_MODE = 'login';
let USER = null;
let PROFILE = null;
let HOUSEHOLD = null;
let SETTINGS = null;
let CURRENT_TAB = 'recipes';
let LOADING_TIMER = null;

const STATE = {
  recipes: [],
  communityRecipes: [],
  weeklyPlan: [],
  inventory: [],
  shoppingList: [],
  priceBook: [],
  filters: [],
  healthLogs: [],
  essentials: [],
  priceWatch: [],
  suggestedWatch: []
};

const UI = {
  recipeSearch: '',
  recipeScope: 'mine',      // 'mine' | 'community'
  tier1: 'all',
  tier2: '',
  smartFilterSlug: '',
  pantryFilter: 'all',
  shopFilter: 'all'
};

/* ==================== UTILITIES ==================== */

function esc(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normTag(str) {
  return String(str || '').trim().toLowerCase();
}

function getBrisbaneToday() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Australia/Brisbane' });
}

function daysUntilExpiry(dateStr) {
  if (!dateStr) return null;
  const parts = String(dateStr).split('-');
  if (parts.length !== 3) return null;
  const exp = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((exp - today) / 86400000);
}

function showToast(message, variant) {
  const wrap = document.getElementById('toastContainer');
  if (!wrap) return;
  const el = document.createElement('div');
  const bg = variant === 'accent'
    ? 'background: var(--accent-cta); color: #fff;'
    : (variant === 'error' ? 'background: #B91C1C; color: #fff;' : 'background: var(--structure); color: #fff;');
  el.className = 'pointer-events-auto rounded-2xl px-4 py-3 text-xs font-semibold shadow-lg flex items-center justify-between gap-2 transition-all duration-200';
  el.setAttribute('style', bg);
  el.innerHTML = '<span>' + esc(message) + '</span>';
  wrap.appendChild(el);
  setTimeout(function() {
    el.style.opacity = '0';
    setTimeout(function() { el.remove(); }, 250);
  }, 3400);
}

function startLoading(label, pct, immediate) {
  clearTimeout(LOADING_TIMER);
  const run = function() {
    const wrap = document.getElementById('loadingBarWrap');
    if (!wrap) return;
    wrap.classList.remove('hidden');
    if (label) document.getElementById('loadingBarText').textContent = label;
    if (typeof pct === 'number') {
      document.getElementById('loadingBarFill').style.width = Math.max(10, Math.min(100, pct)) + '%';
    }
  };
  if (immediate) run();
  else LOADING_TIMER = setTimeout(run, 650);
}

function stopLoading() {
  clearTimeout(LOADING_TIMER);
  const wrap = document.getElementById('loadingBarWrap');
  if (wrap && !wrap.classList.contains('hidden')) {
    document.getElementById('loadingBarFill').style.width = '100%';
    setTimeout(function() { wrap.classList.add('hidden'); }, 280);
  }
}

function openDrawer(title, html) {
  document.getElementById('drawerTitle').textContent = title;
  document.getElementById('drawerBody').innerHTML = html;
  document.getElementById('drawerBackdrop').classList.remove('hidden');
}

function closeDrawer() {
  document.getElementById('drawerBackdrop').classList.add('hidden');
}

function openModal(title, html) {
  document.getElementById('modalTitle').textContent = title;
  document.getElementById('modalBody').innerHTML = html;
  document.getElementById('modalBackdrop').classList.remove('hidden');
}

function closeModal() {
  document.getElementById('modalBackdrop').classList.add('hidden');
}

async function workerPost(action, payload) {
  const res = await fetch(WORKER_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: action, payload: payload })
  });
  const data = await res.json();
  if (data && data.error) throw new Error(data.error);
  return data;
}

/* ==================== MODULE SHELL ==================== */

function initModuleShell() {
  const mod = LIVE_MODULES.find(m => m.id === ACTIVE_MODULE) || LIVE_MODULES[0];
  document.documentElement.style.setProperty('--accent-cta', mod.accent);

  const slot = document.getElementById('headerModuleSlot');
  if (!slot) return;

  // Strict single-module rule: static title when only 1 module is live
  if (LIVE_MODULES.length <= 1) {
    slot.innerHTML = '<span class="text-base font-extrabold tracking-tight truncate">' + esc(mod.label) + '</span>';
  } else {
    slot.innerHTML = '<button onclick="openModuleSwitcher()" class="flex items-center gap-1.5 text-base font-extrabold tracking-tight">'
      + '<span>' + esc(mod.label) + '</span><span class="text-xs opacity-80">▾</span></button>';
  }
}

/* ==================== AUTH & BOOTSTRAP ==================== */

function setAuthMode(mode) {
  AUTH_MODE = mode;
  document.getElementById('authNameWrap').classList.toggle('hidden', mode !== 'signup');
  document.getElementById('authSubmitBtn').textContent = mode === 'signup' ? 'Create Account' : 'Sign In';
  const loginTab = document.getElementById('authTab-login');
  const signupTab = document.getElementById('authTab-signup');
  loginTab.className = mode === 'login' ? 'py-2 rounded-lg bg-white shadow-2xs' : 'py-2 rounded-lg';
  loginTab.style.color = mode === 'login' ? 'var(--structure)' : 'var(--ink-muted)';
  signupTab.className = mode === 'signup' ? 'py-2 rounded-lg bg-white shadow-2xs' : 'py-2 rounded-lg';
  signupTab.style.color = mode === 'signup' ? 'var(--structure)' : 'var(--ink-muted)';
  document.getElementById('authError').classList.add('hidden');
}

async function submitAuth(e) {
  e.preventDefault();
  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPassword').value;
  const displayName = document.getElementById('authName').value.trim();
  const errEl = document.getElementById('authError');
  const btn = document.getElementById('authSubmitBtn');
  errEl.classList.add('hidden');
  btn.disabled = true;
  btn.textContent = AUTH_MODE === 'signup' ? 'Creating account...' : 'Signing in...';

  try {
    if (AUTH_MODE === 'signup') {
      const res = await sb.auth.signUp({
        email: email,
        password: password,
        options: { data: { display_name: displayName || email.split('@')[0] } }
      });
      if (res.error) throw res.error;
      if (!res.data.session) {
        errEl.textContent = 'Check your email to confirm your account, then sign in.';
        errEl.classList.remove('hidden');
        return;
      }
      await onSignedIn(res.data.user);
    } else {
      const res = await sb.auth.signInWithPassword({ email: email, password: password });
      if (res.error) throw res.error;
      await onSignedIn(res.data.user);
    }
  } catch (err) {
    errEl.textContent = err.message || 'Authentication failed.';
    errEl.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.textContent = AUTH_MODE === 'signup' ? 'Create Account' : 'Sign In';
  }
}

async function bootAuth() {
  initModuleShell();
  const { data } = await sb.auth.getSession();
  if (data && data.session && data.session.user) {
    await onSignedIn(data.session.user);
  } else {
    document.getElementById('authScreen').classList.remove('hidden');
    document.getElementById('appShell').classList.add('hidden');
  }
}

async function onSignedIn(user) {
  USER = user;
  document.getElementById('authScreen').classList.add('hidden');
  document.getElementById('appShell').classList.remove('hidden');
  try {
    await loadKitchenBootstrap();
    await loadAll();
    if (PROFILE && !PROFILE.onboarding_completed && typeof openOnboardingWizard === 'function') {
      openOnboardingWizard(false);
    } else {
      maybeShowCoachMark();
    }
  } catch (err) {
    showToast('Setup Error: ' + (err.message || err), 'error');
  }
}

async function loadKitchenBootstrap() {
  const { data, error } = await sb.rpc('get_or_create_my_kitchen');
  if (error) throw error;
  if (!data || !data.household) throw new Error('Could not initialize household.');
  PROFILE = data.profile;
  HOUSEHOLD = data.household;
  SETTINGS = data.settings || {};
}

async function signOut() {
  await sb.auth.signOut();
  USER = null; PROFILE = null; HOUSEHOLD = null; SETTINGS = null;
  closeDrawer();
  closeModal();
  document.getElementById('appShell').classList.add('hidden');
  document.getElementById('authScreen').classList.remove('hidden');
}

/* ==================== DATA LOADER ==================== */

async function loadAll() {
  if (!HOUSEHOLD) return;
  startLoading('Syncing myhome-kitchen...', 35, false);
  try {
    const sevenDaysAgo = new Date(Date.now() - 7 * 86400000).toISOString();
    const [recRes, commRes, planRes, invRes, shopRes, priceRes, filtRes, healthRes, essRes, pwRes, sugRes] = await Promise.all([
      sb.from('recipes').select('*').eq('household_id', HOUSEHOLD.id).order('created_at', { ascending: false }),
      sb.from('recipes').select('*').or('is_public.eq.true,is_community.eq.true').order('downloads_count', { ascending: false }).limit(80),
      sb.from('weekly_plan').select('*').eq('household_id', HOUSEHOLD.id).order('sort_order', { ascending: true }),
      sb.from('inventory').select('*').eq('household_id', HOUSEHOLD.id).order('created_at', { ascending: false }),
      sb.from('shopping_list').select('*').eq('household_id', HOUSEHOLD.id).order('created_at', { ascending: false }),
      sb.from('price_book').select('*').eq('household_id', HOUSEHOLD.id).order('item', { ascending: true }),
      sb.from('recipe_filters').select('*').eq('household_id', HOUSEHOLD.id).order('sort_order', { ascending: true }),
      sb.from('health_logs').select('*').eq('household_id', HOUSEHOLD.id).gte('cooked_at', sevenDaysAgo).order('cooked_at', { ascending: false }),
      sb.from('quick_add_essentials').select('*').eq('household_id', HOUSEHOLD.id).order('sort_order', { ascending: true }),
      sb.rpc('get_price_watch_summary'),
      sb.rpc('get_suggested_price_watch_items')
    ]);

    if (recRes.error) throw recRes.error;
    STATE.recipes = recRes.data || [];
    STATE.communityRecipes = commRes.data || [];
    STATE.weeklyPlan = planRes.data || [];
    STATE.inventory = invRes.data || [];
    STATE.shoppingList = shopRes.data || [];
    STATE.priceBook = priceRes.data || [];
    STATE.filters = filtRes.data || [];
    STATE.healthLogs = healthRes.data || [];
    STATE.essentials = essRes.data || [];
    STATE.priceWatch = (pwRes && !pwRes.error && Array.isArray(pwRes.data)) ? pwRes.data : [];
    STATE.suggestedWatch = (sugRes && !sugRes.error && Array.isArray(sugRes.data)) ? sugRes.data : [];

    updateHealthHeaderPill();
    if (typeof renderApp === 'function') renderApp();
  } catch (err) {
    showToast('Sync Error: ' + (err.message || err), 'error');
  } finally {
    stopLoading();
  }
}

/* ==================== NAVIGATION & COACH-MARKS ==================== */

function setTab(tab) {
  CURRENT_TAB = tab;
  ['plan', 'recipes', 'pantry', 'shop'].forEach(function(t) {
    const btn = document.getElementById('tab-' + t);
    if (!btn) return;
    btn.classList.toggle('is-active', t === tab);
  });
  maybeShowCoachMark();
  if (typeof renderApp === 'function') renderApp();
}

function maybeShowCoachMark() {
  const wrap = document.getElementById('coachMarkWrap');
  const txt = document.getElementById('coachMarkText');
  if (!wrap || !txt || !PROFILE || !PROFILE.onboarding_completed) {
    if (wrap) wrap.classList.add('hidden');
    return;
  }
  const visited = PROFILE.visited_tabs || {};
  if (!visited[CURRENT_TAB] && COACH_MARKS[CURRENT_TAB]) {
    txt.textContent = COACH_MARKS[CURRENT_TAB];
    wrap.classList.remove('hidden');
  } else {
    wrap.classList.add('hidden');
  }
}

async function dismissCoachMark() {
  document.getElementById('coachMarkWrap').classList.add('hidden');
  if (!PROFILE || !USER) return;
  const nextVisited = Object.assign({}, PROFILE.visited_tabs || {});
  nextVisited[CURRENT_TAB] = true;
  PROFILE.visited_tabs = nextVisited;
  await sb.from('household_members').update({ visited_tabs: nextVisited }).eq('user_id', USER.id);
}

/* ==================== PLANT POINTS & HEALTH ENGINE ==================== */

const PLANT_QUARTER_KEYWORDS = [
  'garlic', 'ginger', 'basil', 'coriander', 'parsley', 'mint', 'thyme', 'rosemary', 'oregano', 'sage',
  'dill', 'chive', 'cumin', 'paprika', 'turmeric', 'cinnamon', 'garam masala', 'curry powder', 'cardamom',
  'nutmeg', 'chilli flake', 'cayenne', 'sumac', 'zaatar', 'extra virgin olive oil', 'evoo', 'olive oil',
  'coffee', 'green tea', 'black tea', 'dark chocolate', 'cocoa', 'cacao'
];

const PLANT_FULL_KEYWORDS = [
  'tomato', 'capsicum', 'red capsicum', 'green capsicum', 'yellow capsicum', 'onion', 'red onion', 'spring onion',
  'carrot', 'broccoli', 'broccolini', 'cauliflower', 'spinach', 'kale', 'rocket', 'lettuce', 'cabbage',
  'zucchini', 'eggplant', 'pumpkin', 'sweet potato', 'potato', 'mushroom', 'celery', 'leek', 'fennel',
  'beetroot', 'radish', 'cucumber', 'avocado', 'corn', 'pea', 'green bean', 'bok choy', 'snow pea',
  'asparagus', 'brussels sprout', 'chickpea', 'lentil', 'black bean', 'kidney bean', 'cannellini', 'edamame',
  'tofu', 'tempeh', 'oats', 'quinoa', 'brown rice', 'basmati rice', 'barley', 'buckwheat', 'wholemeal',
  'sourdough', 'almond', 'walnut', 'cashew', 'peanut', 'pine nut', 'pistachio', 'pecan', 'macadamia',
  'chia', 'flax', 'linseed', 'sunflower seed', 'pumpkin seed', 'pepita', 'sesame', 'tahini',
  'apple', 'banana', 'berry', 'blueberry', 'strawberry', 'raspberry', 'mango', 'orange', 'lemon', 'lime',
  'pear', 'peach', 'plum', 'grape', 'kiwi', 'pineapple', 'passionfruit', 'pomegranate', 'coconut'
];

const FERMENT_KEYWORDS = ['yoghurt', 'yogurt', 'kefir', 'sauerkraut', 'kimchi', 'miso', 'tempeh', 'sourdough', 'kombucha'];
const OMEGA3_KEYWORDS = ['salmon', 'sardine', 'mackerel', 'trout', 'anchovy', 'walnut', 'chia', 'flax', 'linseed', 'hemp seed'];

function analyzeRecipeNutrition(recipe) {
  const raw = String(recipe.full_ingredients || recipe.key_ingredients || '');
  const lines = raw.split(/\n|;/).map(s => s.trim()).filter(Boolean);
  const baseServes = Math.max(1, Number(recipe.base_servings) || 4);

  const plantMap = {};
  let biomeBoosts = 0;
  let omega3Hits = 0;
  const colours = new Set();

  lines.forEach(function(line) {
    const low = line.toLowerCase();
    const gMatch = low.match(/(\d+(?:\.\d+)?)\s*(g|ml)\b/);
    const gramsPerServe = gMatch ? (parseFloat(gMatch[1]) / baseServes) : 0;

    PLANT_FULL_KEYWORDS.forEach(function(kw) {
      if (low.includes(kw)) {
        plantMap[kw] = { name: kw, base_points: 1.0, grams_per_serve: Math.round(gramsPerServe), awarded_points: 1.0 };
      }
    });

    PLANT_QUARTER_KEYWORDS.forEach(function(kw) {
      if (low.includes(kw) && !plantMap[kw]) {
        const awarded = gramsPerServe >= 10 ? 1.0 : 0.25;
        plantMap[kw] = { name: kw, base_points: 0.25, grams_per_serve: Math.round(gramsPerServe), awarded_points: awarded };
      }
    });

    if (FERMENT_KEYWORDS.some(k => low.includes(k))) biomeBoosts += 1;
    if (OMEGA3_KEYWORDS.some(k => low.includes(k))) omega3Hits += 1;

    if (/(tomato|red capsicum|strawberry|raspberry|beetroot|radish|pomegranate|red onion)/.test(low)) colours.add('Red');
    if (/(carrot|pumpkin|sweet potato|corn|lemon|mango|pineapple|yellow capsicum|orange|turmeric)/.test(low)) colours.add('Orange/Yellow');
    if (/(spinach|kale|broccoli|broccolini|zucchini|pea|green bean|avocado|bok choy|basil|parsley|coriander|lime|green capsicum|cucumber)/.test(low)) colours.add('Green');
    if (/(eggplant|blueberry|plum|grape|red cabbage|black bean)/.test(low)) colours.add('Blue/Purple');
    if (/(garlic|onion|mushroom|cauliflower|potato|ginger|leek|chickpea|oats|quinoa|tahini|almond|walnut)/.test(low)) colours.add('White/Brown');
  });

  const plantEntries = Object.values(plantMap);
  const totalPlantPoints = Math.round(plantEntries.reduce((sum, p) => sum + p.awarded_points, 0) * 100) / 100;
  const estFibre = Math.min(22, Math.round((plantEntries.length * 1.9 + 2) * 10) / 10);
  const estProtein = /(beef|chicken|pork|lamb|salmon|fish|tuna|prawn|tofu|tempeh|egg|lentil|chickpea|bean)/.test(raw.toLowerCase()) ? 32 : 16;
  const estKcal = Math.round(360 + Math.min(340, lines.length * 24));
  const estKj = Math.round(estKcal * 4.184);

  const lowerAll = raw.toLowerCase();
  let proteinSource = 'plant';
  if (/(beef|lamb|pork|steak|bacon|sausage)/.test(lowerAll)) proteinSource = 'red_meat';
  else if (/(chicken|turkey|salmon|fish|tuna|prawn|seafood|egg)/.test(lowerAll)) proteinSource = 'poultry_seafood';

  return {
    plant_entries: plantEntries,
    total_plant_points: totalPlantPoints,
    biome_boosts: Math.min(2, biomeBoosts),
    energy_kcal: estKcal,
    energy_kj: estKj,
    fibre_g: estFibre,
    protein_g: estProtein,
    whole_food_pct: 92,
    rainbow_colours: Array.from(colours),
    omega3_hits: Math.min(2, omega3Hits),
    protein_source: proteinSource
  };
}

function getRollingHealthSummary() {
  const dedupPlants = {};
  const rainbowSet = new Set();
  const todayStr = getBrisbaneToday();
  let todayBiome = 0;
  let totalKcal = 0, totalKj = 0, totalFibre = 0, totalProtein = 0, totalOmega3 = 0, wholeSum = 0;
  const proteinCounts = { plant: 0, poultry_seafood: 0, red_meat: 0 };

  STATE.healthLogs.forEach(function(log) {
    (log.plant_entries || []).forEach(function(p) {
      const k = normTag(p.name);
      if (!k) return;
      const pts = Number(p.awarded_points) || 0;
      if (!dedupPlants[k] || pts > dedupPlants[k].points) {
        dedupPlants[k] = { name: p.name, points: pts };
      }
    });
    const logDay = new Date(log.cooked_at).toLocaleDateString('en-CA', { timeZone: 'Australia/Brisbane' });
    if (logDay === todayStr) todayBiome += Number(log.biome_boosts) || 0;

    (log.rainbow_colours || []).forEach(c => rainbowSet.add(c));
    totalKcal += Number(log.energy_kcal) || 0;
    totalKj += Number(log.energy_kj) || 0;
    totalFibre += Number(log.fibre_g) || 0;
    totalProtein += Number(log.protein_g) || 0;
    totalOmega3 += Number(log.omega3_hits) || 0;
    wholeSum += Number(log.whole_food_pct) || 100;
    if (proteinCounts[log.protein_source] !== undefined) proteinCounts[log.protein_source] += 1;
  });

  const plantList = Object.values(dedupPlants).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
  const weeklyPlants = Math.round(plantList.reduce((s, p) => s + p.points, 0) * 10) / 10;
  const mealCount = STATE.healthLogs.length;

  return {
    weeklyPlants: weeklyPlants,
    plantList: plantList,
    todayBiome: Math.round(todayBiome * 10) / 10,
    rainbowColours: Array.from(rainbowSet),
    avgWholeFoodPct: mealCount ? Math.round(wholeSum / mealCount) : 0,
    totalOmega3: totalOmega3,
    proteinCounts: proteinCounts,
    mealCount: mealCount,
    dailyAvgKcal: mealCount ? Math.round(totalKcal / Math.min(7, mealCount)) : 0,
    dailyAvgKj: mealCount ? Math.round(totalKj / Math.min(7, mealCount)) : 0,
    dailyAvgFibre: mealCount ? Math.round((totalFibre / Math.min(7, mealCount)) * 10) / 10 : 0,
    dailyAvgProtein: mealCount ? Math.round(totalProtein / Math.min(7, mealCount)) : 0
  };
}

function updateHealthHeaderPill() {
  const summary = getRollingHealthSummary();
  const plantTarget = Number(SETTINGS && SETTINGS.target_plant_points) || 30;
  const biomeTarget = Number(SETTINGS && SETTINGS.target_biome_boosts) || 2;

  const circ = 56.55;
  const pRatio = Math.min(1, summary.weeklyPlants / Math.max(1, plantTarget));
  const bRatio = Math.min(1, summary.todayBiome / Math.max(1, biomeTarget));

  const pArc = document.getElementById('ringPlantsArc');
  const bArc = document.getElementById('ringBiomeArc');
  if (pArc) pArc.setAttribute('stroke-dashoffset', (circ * (1 - pRatio)).toFixed(2));
  if (bArc) bArc.setAttribute('stroke-dashoffset', (circ * (1 - bRatio)).toFixed(2));

  const pTxt = document.getElementById('ringPlantsText');
  const bTxt = document.getElementById('ringBiomeText');
  if (pTxt) pTxt.textContent = summary.weeklyPlants + '/' + plantTarget;
  if (bTxt) bTxt.textContent = summary.todayBiome + '/' + biomeTarget;
}

/* ==================== PANTRY MATCH ENGINE ==================== */

function getRecipePantryMatch(recipe) {
  const stockTerms = STATE.inventory
    .filter(i => i.status !== 'Low / Out')
    .map(i => normTag(i.item))
    .filter(s => s.length > 2);

  const expiringTerms = STATE.inventory
    .filter(i => {
      if (i.status === 'Low / Out') return false;
      const d = daysUntilExpiry(i.expiry_date);
      return i.status === 'Use This Week' || (d !== null && d <= 3);
    })
    .map(i => normTag(i.item))
    .filter(s => s.length > 2);

  const lines = String(recipe.full_ingredients || recipe.key_ingredients || '')
    .split(/\n|;/)
    .map(s => s.replace(/^[-•]\s*/, '').trim())
    .filter(s => s && !/^(salt|pepper|water)\b/i.test(s));

  if (lines.length === 0) return { matched: 0, total: 0, missing: 0, pct: 0, usesExpiring: false };

  let matched = 0;
  let usesExpiring = false;
  lines.forEach(function(line) {
    const low = line.toLowerCase();
    if (stockTerms.some(t => low.includes(t))) matched++;
    if (expiringTerms.some(t => low.includes(t))) usesExpiring = true;
  });

  const missing = Math.max(0, lines.length - matched);
  const pct = Math.round((matched / lines.length) * 100);
  return { matched: matched, total: lines.length, missing: missing, pct: pct, usesExpiring: usesExpiring };
}

/* ==================== GOOGLE SHEET MIGRATION HELPER ==================== */

function inferOccasion(category, name) {
  const hay = normTag(category + ' ' + name);
  if (/(breakfast|pancake|waffle|porridge|granola|omelette|frittata)/.test(hay)) return 'breakfast';
  if (/(dessert|baking|cake|brownie|cookie|tart)/.test(hay)) return 'desserts & baking';
  if (/(snack|dip|sausage roll|side)/.test(hay)) return 'snacks';
  if (/(drink|smoothie)/.test(hay)) return 'drinks & smoothies';
  return 'dinner';
}

async function migrateFromGoogleSheet() {
  startLoading('Importing from Google Sheet...', 25, true);
  try {
    const res = await fetch(WORKER_URL + '?api=data');
    const sheet = await res.json();
    if (sheet && sheet.error) throw new Error(sheet.error);

    const existingNames = new Set(STATE.recipes.map(r => normTag(r.recipe_name)));
    const newRecipes = (sheet.recipes || [])
      .filter(r => r['Recipe Name'] && !existingNames.has(normTag(r['Recipe Name'])))
      .map(function(r) {
        const nutr = analyzeRecipeNutrition({
          full_ingredients: r['Full Ingredients & Quantities'] || '',
          key_ingredients: r['Key Ingredients'] || '',
          base_servings: Number(r['Base Servings']) || 4
        });
        return {
          household_id: HOUSEHOLD.id,
          author_id: USER.id,
          author_name: (PROFILE && PROFILE.display_name) || USER.email.split('@')[0],
          recipe_name: String(r['Recipe Name']).trim(),
          category: String(r['Category'] || 'Quick Weeknight Dinners').trim(),
          primary_occasion: inferOccasion(r['Category'] || '', r['Recipe Name'] || ''),
          prep_cook_time: String(r['Prep/Cook Time'] || '').trim(),
          base_servings: Number(r['Base Servings']) || 4,
          key_ingredients: String(r['Key Ingredients'] || '').trim(),
          full_ingredients: String(r['Full Ingredients & Quantities'] || '').trim(),
          method: String(r['Method'] || '').trim(),
          tools_equipment: String(r['Tools & Equipment'] || '').trim(),
          dietary_tags: String(r['Dietary Tags'] || '').trim(),
          veg_boost: String(r['Veg Boost / Side Ideas'] || '').trim(),
          storage: String(r['Storage (Fridge / Freezer)'] || '').trim(),
          plant_points: nutr.total_plant_points,
          plant_items: nutr.plant_entries,
          biome_boosts: nutr.biome_boosts,
          nutrition_per_serve: nutr
        };
      });

    for (let i = 0; i < newRecipes.length; i += 25) {
      const ins = await sb.from('recipes').insert(newRecipes.slice(i, i + 25));
      if (ins.error) throw ins.error;
    }

    await loadAll();
    showToast('Imported ' + newRecipes.length + ' recipes from Google Sheet ✓', 'accent');
  } catch (err) {
    showToast('Import Error: ' + err.message, 'error');
  } finally {
    stopLoading();
  }
}
