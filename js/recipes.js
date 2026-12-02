/* ============================================================
   myhome-kitchen — Recipes Tab (Milestone 4A)
   On the Menu Shelf, 3-Tier Cascading & Custom Filters,
   Community Fridge Match & Ratings, Inline Editor & Cook Mode
   ============================================================ */

const ADV_PREP_OPTIONS = [
  { id: 'lte20', label: '≤ 20 mins' },
  { id: 'lte30', label: '≤ 30 mins' },
  { id: 'slow',  label: 'Slow Cook (60m+)' }
];
const ADV_METHOD_OPTIONS = ['One-Pan', 'Air Fryer', 'BBQ', 'No-Cook'];
const ADV_VIBE_OPTIONS = ['Comfort', 'Light & Fresh', 'Freezer-Friendly'];
const ADV_DIETARY_OPTIONS = ['Vegetarian', 'Plant-Based', 'Dairy-Free', 'Gluten-Free', 'High-Protein', 'High-Fibre'];

const RECIPE_UI = {
  advOpen: false,
  prepFilters: [],        // OR within dimension
  methodFilters: [],
  vibeFilters: [],
  dietaryFilters: [],
  communityFridgeMatch: false,
  communityMinRating: 0,
  cookScale: 1,
  cookRecipeId: null,
  wakeLock: null,
  draftPhoto: { image_url: '', original_image_url: '', image_style_preset: '' }
};

/* ==================== HELPERS ==================== */

function getBrisbaneDayName() {
  return new Intl.DateTimeFormat('en-AU', { weekday: 'long', timeZone: 'Australia/Brisbane' }).format(new Date());
}

function parsePrepMinutesClient(str) {
  const s = String(str || '');
  if (!s.trim()) return null;
  let mins = 0;
  const h = s.match(/(\d+)\s*h/i);
  const m = s.match(/(\d+)\s*m/i);
  if (h) mins += parseInt(h[1], 10) * 60;
  if (m) mins += parseInt(m[1], 10);
  if (mins === 0 && /^\d+$/.test(s.trim())) mins = parseInt(s.trim(), 10);
  return mins > 0 ? mins : null;
}

function scaleIngredientLine(line, factor) {
  if (!factor || factor === 1) return line;
  return String(line || '').replace(/(\d+\/\d+|\d+(?:\.\d+)?)/g, function(tok) {
    let val = 0;
    if (tok.includes('/')) {
      const p = tok.split('/');
      val = parseFloat(p[0]) / parseFloat(p[1]);
    } else {
      val = parseFloat(tok);
    }
    if (isNaN(val)) return tok;
    const scaled = val * factor;
    return Number.isInteger(scaled) ? String(scaled) : String(Math.round(scaled * 10) / 10);
  });
}

function countActiveAdvancedFilters() {
  return RECIPE_UI.prepFilters.length
    + RECIPE_UI.methodFilters.length
    + RECIPE_UI.vibeFilters.length
    + RECIPE_UI.dietaryFilters.length;
}

function toggleAdvToken(arrName, val) {
  const arr = RECIPE_UI[arrName];
  const norm = normTag(val);
  const idx = arr.indexOf(norm);
  if (idx >= 0) arr.splice(idx, 1);
  else arr.push(norm);
  renderApp();
}

function clearAllRecipeFilters() {
  UI.recipeSearch = '';
  UI.tier1 = 'all';
  UI.tier2 = '';
  UI.smartFilterSlug = '';
  RECIPE_UI.prepFilters = [];
  RECIPE_UI.methodFilters = [];
  RECIPE_UI.vibeFilters = [];
  RECIPE_UI.dietaryFilters = [];
  RECIPE_UI.communityFridgeMatch = false;
  RECIPE_UI.communityMinRating = 0;
  renderApp();
}

/* ==================== FILTER ENGINE (AND ACROSS, OR WITHIN) ==================== */

function getFilteredRecipes() {
  const pool = UI.recipeScope === 'community' ? STATE.communityRecipes : STATE.recipes;
  const q = normTag(UI.recipeSearch);
  const smartObj = UI.smartFilterSlug ? STATE.filters.find(f => f.slug === UI.smartFilterSlug) : null;

  let list = pool.filter(function(r) {
    // 1. Search query
    if (q) {
      const hay = normTag([
        r.recipe_name, r.key_ingredients, r.category, r.dietary_tags,
        r.author_name, (r.secondary_tags || []).join(' '),
        (r.method_tags || []).join(' '), (r.vibe_tags || []).join(' ')
      ].join(' '));
      if (!hay.includes(q)) return false;
    }

    // 2. Tier 1 Primary Occasion
    if (UI.tier1 !== 'all' && normTag(r.primary_occasion) !== normTag(UI.tier1)) return false;

    // 3. Tier 2 Secondary Food Type
    if (UI.tier2) {
      const sec = (r.secondary_tags || []).map(normTag);
      if (!sec.includes(normTag(UI.tier2))) return false;
    }

    // 4. Smart Rule-Based Filter (Pinned or Custom)
    if (smartObj && smartObj.rule_config) {
      const rule = smartObj.rule_config;
      if (rule.max_prep_minutes) {
        const mins = Number(r.prep_minutes);
        if (!mins || mins <= 0 || mins > Number(rule.max_prep_minutes)) return false;
      }
      if (rule.min_plant_points) {
        const pts = Number(r.plant_points) || analyzeRecipeNutrition(r).total_plant_points;
        if (pts < Number(rule.min_plant_points)) return false;
      }
      if (rule.min_pantry_match_pct) {
        if (getRecipePantryMatch(r).pct < Number(rule.min_pantry_match_pct)) return false;
      }
      if (rule.max_kcal) {
        const kcal = (r.nutrition_per_serve && r.nutrition_per_serve.energy_kcal) || analyzeRecipeNutrition(r).energy_kcal;
        if (!kcal || kcal > Number(rule.max_kcal)) return false;
      }
      if (rule.favorite_only && !r.is_favorite) return false;
    }

    // 5. Tier 3 — Prep Time (OR within dimension, safely excludes null/0 from <30m)
    if (RECIPE_UI.prepFilters.length > 0) {
      const mins = Number(r.prep_minutes);
      const textLow = normTag(r.category + ' ' + r.prep_cook_time + ' ' + (r.method_tags || []).join(' '));
      const matchedPrep = RECIPE_UI.prepFilters.some(function(pf) {
        if (pf === 'lte20') return mins > 0 && mins <= 20;
        if (pf === 'lte30') return mins > 0 && mins <= 30;
        if (pf === 'slow') return mins >= 60 || textLow.includes('slow') || textLow.includes('roast');
        return false;
      });
      if (!matchedPrep) return false;
    }

    // 6. Tier 3 — Method (OR within dimension)
    if (RECIPE_UI.methodFilters.length > 0) {
      const hay = normTag([(r.method_tags || []).join(' '), r.tools_equipment, r.recipe_name, r.method].join(' '));
      const matched = RECIPE_UI.methodFilters.some(m => hay.includes(m));
      if (!matched) return false;
    }

    // 7. Tier 3 — Vibe (OR within dimension)
    if (RECIPE_UI.vibeFilters.length > 0) {
      const hay = normTag([(r.vibe_tags || []).join(' '), r.dietary_tags, r.storage, r.category].join(' '));
      const matched = RECIPE_UI.vibeFilters.some(v => hay.includes(v));
      if (!matched) return false;
    }

    // 8. Tier 3 — Dietary Tags (OR within dimension)
    if (RECIPE_UI.dietaryFilters.length > 0) {
      const hay = normTag(r.dietary_tags + ' ' + r.category);
      const matched = RECIPE_UI.dietaryFilters.some(d => hay.includes(d));
      if (!matched) return false;
    }

    // 9. Community Min Star Rating
    if (UI.recipeScope === 'community' && RECIPE_UI.communityMinRating > 0) {
      if ((Number(r.rating) || 0) < RECIPE_UI.communityMinRating) return false;
    }

    return true;
  });

  // Community: Sort by What's Already in Your Fridge/Pantry when toggled
  if (UI.recipeScope === 'community' && RECIPE_UI.communityFridgeMatch) {
    list = list.slice().sort(function(a, b) {
      const ma = getRecipePantryMatch(a);
      const mb = getRecipePantryMatch(b);
      if (ma.missing !== mb.missing) return ma.missing - mb.missing;
      return mb.pct - ma.pct;
    });
  }

  return list;
}

/* ==================== MAIN RECIPES VIEW ==================== */

function renderRecipesView(app) {
  const primaries = STATE.filters.filter(f => f.filter_type === 'primary');
  const tier1Bar = '<button onclick="setTier1Filter(\'all\')" class="mh-pill px-3.5 py-1.5 text-xs ' + (UI.tier1 === 'all' ? 'is-active' : '') + '">All</button>'
    + primaries.map(function(f) {
      const act = UI.tier1 === f.slug ? 'is-active' : '';
      return '<button onclick="setTier1Filter(\'' + esc(f.slug) + '\')" class="mh-pill px-3.5 py-1.5 text-xs ' + act + '">' + esc(f.filter_label) + '</button>';
    }).join('');

  // Tier 2: Cascading sub-filters or Pinned Quick Filters under "All"
  let tier2Bar = '';
  if (UI.tier1 === 'all') {
    const pinned = STATE.filters.filter(f => f.filter_type === 'smart' && f.is_pinned);
    tier2Bar = pinned.map(function(f) {
      const act = UI.smartFilterSlug === f.slug ? 'is-accent' : '';
      return '<button onclick="UI.smartFilterSlug=(UI.smartFilterSlug===\'' + esc(f.slug) + '\'?\'\':\'' + esc(f.slug) + '\');renderApp()" class="mh-pill px-3 py-1 text-[11px] ' + act + '">' + esc(f.filter_label) + '</button>';
    }).join('');
  } else {
    const subs = STATE.filters.filter(f => f.filter_type === 'secondary' && normTag(f.parent_category) === normTag(UI.tier1));
    tier2Bar = subs.map(function(f) {
      const act = UI.tier2 === f.slug ? 'is-accent' : '';
      return '<button onclick="UI.tier2=(UI.tier2===\'' + esc(f.slug) + '\'?\'\':\'' + esc(f.slug) + '\');renderApp()" class="mh-pill px-3 py-1 text-[11px] ' + act + '">' + esc(f.filter_label) + '</button>';
    }).join('');
  }

  // Pinned "On the Menu This Week" Top Shelf — sorted chronologically starting from Tonight
  const todayName = getBrisbaneDayName();
  const todayIdx = Math.max(0, DAYS_OF_WEEK.indexOf(todayName));
  const mealRank = { Breakfast: 0, Lunch: 1, Dinner: 2 };

  const activeMenu = STATE.weeklyPlan
    .filter(p => p.selected_recipe && !p.is_leftovers)
    .slice()
    .sort(function(a, b) {
      const ia = DAYS_OF_WEEK.indexOf(a.day);
      const ib = DAYS_OF_WEEK.indexOf(b.day);
      const da = ia >= 0 ? (ia - todayIdx + 7) % 7 : 99;
      const db = ib >= 0 ? (ib - todayIdx + 7) % 7 : 99;
      if (da !== db) return da - db;
      return (mealRank[a.meal_type] ?? 2) - (mealRank[b.meal_type] ?? 2);
    });

  const shelfHtml = activeMenu.length > 0
    ? '<section class="space-y-2"><div class="flex items-center justify-between">'
      + '<h2 class="text-xs font-extrabold uppercase tracking-wider" style="color:var(--structure);">On the Menu This Week</h2>'
      + '<span class="text-[11px]" style="color:var(--ink-muted);">Starting from Tonight</span></div>'
      + '<div class="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">'
      + activeMenu.map(function(slot) {
        const rec = STATE.recipes.find(r => r.recipe_name === slot.selected_recipe);
        const recId = rec ? rec.id : '';
        const isToday = slot.day === todayName;
        const mealLbl = slot.meal_type || 'Dinner';
        const dayBadge = slot.cooked_at
          ? '✓ Cooked'
          : ((isToday ? (mealLbl === 'Dinner' ? 'Tonight' : 'Today') : slot.day) + ' · ' + mealLbl);
        const badgeCls = slot.cooked_at ? 'mh-badge' : (isToday ? 'mh-badge mh-badge-solid-accent' : 'mh-badge mh-badge-accent');

        return '<div onclick="' + (recId ? 'openRecipeModal(\'' + recId + '\', false, \'' + slot.id + '\')' : '') + '" class="mh-card w-56 shrink-0 overflow-hidden cursor-pointer active:scale-[0.99] transition">'
          + (rec && rec.image_url
            ? '<img src="' + esc(rec.image_url) + '" alt="" class="mh-aspect-16-9" />'
            : '<div class="mh-aspect-16-9 flex items-center justify-center text-2xl" style="background:var(--structure-soft);">🍲</div>')
          + '<div class="p-2.5 space-y-1"><span class="' + badgeCls + '">' + esc(dayBadge) + '</span>'
          + '<p class="text-xs font-bold line-clamp-1">' + esc(slot.selected_recipe) + '</p></div></div>';
      }).join('') + '</div></section>'
    : '';

  const filtered = getFilteredRecipes();
  const advCount = countActiveAdvancedFilters();
  const hasFilters = Boolean(UI.recipeSearch || UI.tier1 !== 'all' || UI.tier2 || UI.smartFilterSlug || advCount > 0 || RECIPE_UI.communityFridgeMatch || RECIPE_UI.communityMinRating > 0);

  // Community-specific toolbar (Fridge Match & Min Rating)
  const communityBar = UI.recipeScope === 'community'
    ? '<div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">'
      + '<button onclick="RECIPE_UI.communityFridgeMatch=!RECIPE_UI.communityFridgeMatch;renderApp()" class="mh-pill px-3 py-1 text-[11px] ' + (RECIPE_UI.communityFridgeMatch ? 'is-accent' : '') + '">🌿 Match My Fridge</button>'
      + [0, 4, 5].map(function(stars) {
        const act = RECIPE_UI.communityMinRating === stars ? 'is-active' : '';
        return '<button onclick="RECIPE_UI.communityMinRating=' + stars + ';renderApp()" class="mh-pill px-3 py-1 text-[11px] ' + act + '">' + (stars === 0 ? 'Any Rating' : stars + '★+') + '</button>';
      }).join('') + '</div>'
    : '';

  // Tier 3 Slide-Down Advanced Filter Drawer
  const advDrawer = RECIPE_UI.advOpen
    ? '<div class="mh-card p-4 space-y-3.5 text-xs">'
      + '<div class="flex items-center justify-between">'
      + '<span class="font-extrabold uppercase tracking-wider" style="color:var(--structure);">Advanced &amp; Custom Filters</span>'
      + '<button onclick="openCustomFilterBuilder()" class="font-bold underline" style="color:var(--accent-cta);">+ Custom Filter</button></div>'

      + '<div class="space-y-1.5"><p class="font-bold" style="color:var(--ink-muted);">Prep Time</p>'
      + '<div class="flex flex-wrap gap-1.5">' + ADV_PREP_OPTIONS.map(o =>
        '<button onclick="toggleAdvToken(\'prepFilters\',\'' + o.id + '\')" class="mh-pill px-3 py-1 text-[11px] ' + (RECIPE_UI.prepFilters.includes(o.id) ? 'is-active' : '') + '">' + o.label + '</button>'
      ).join('') + '</div></div>'

      + '<div class="space-y-1.5"><p class="font-bold" style="color:var(--ink-muted);">Method</p>'
      + '<div class="flex flex-wrap gap-1.5">' + ADV_METHOD_OPTIONS.map(m =>
        '<button onclick="toggleAdvToken(\'methodFilters\',\'' + esc(m) + '\')" class="mh-pill px-3 py-1 text-[11px] ' + (RECIPE_UI.methodFilters.includes(normTag(m)) ? 'is-active' : '') + '">' + m + '</button>'
      ).join('') + '</div></div>'

      + '<div class="space-y-1.5"><p class="font-bold" style="color:var(--ink-muted);">Vibe</p>'
      + '<div class="flex flex-wrap gap-1.5">' + ADV_VIBE_OPTIONS.map(v =>
        '<button onclick="toggleAdvToken(\'vibeFilters\',\'' + esc(v) + '\')" class="mh-pill px-3 py-1 text-[11px] ' + (RECIPE_UI.vibeFilters.includes(normTag(v)) ? 'is-active' : '') + '">' + v + '</button>'
      ).join('') + '</div></div>'

      + '<div class="space-y-1.5"><p class="font-bold" style="color:var(--ink-muted);">Dietary Tags</p>'
      + '<div class="flex flex-wrap gap-1.5">' + ADV_DIETARY_OPTIONS.map(d =>
        '<button onclick="toggleAdvToken(\'dietaryFilters\',\'' + esc(d) + '\')" class="mh-pill px-3 py-1 text-[11px] ' + (RECIPE_UI.dietaryFilters.includes(normTag(d)) ? 'is-active' : '') + '">' + d + '</button>'
      ).join('') + '</div></div>'

      + '<div class="flex gap-2 pt-1 border-t" style="border-color:var(--border-subtle);">'
      + '<button onclick="clearAllRecipeFilters()" class="mh-btn-ghost w-1/3 py-2 text-xs">Reset</button>'
      + '<button onclick="RECIPE_UI.advOpen=false;renderApp()" class="mh-btn-cta w-2/3 py-2 text-xs">Show ' + filtered.length + ' Recipes</button></div></div>'
    : '';

  // Recipe Grid Cards (16:9 standard)
  const myNames = new Set(STATE.recipes.map(r => normTag(r.recipe_name)));
  const cardsHtml = filtered.length === 0
    ? '<div class="mh-card p-6 text-center space-y-2"><p class="text-sm font-bold">No matching recipes</p>'
      + '<p class="text-xs" style="color:var(--ink-muted);">Adjust your filters or add a new recipe.</p>'
      + (hasFilters ? '<button onclick="clearAllRecipeFilters()" class="mh-btn-ghost px-4 py-2 text-xs">Clear All Filters</button>' : '')
      + '</div>'
    : '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">' + filtered.map(function(r) {
        const pts = Number(r.plant_points) || analyzeRecipeNutrition(r).total_plant_points;
        const match = getRecipePantryMatch(r);
        const pantryBadge = match.missing === 0 && match.total > 0
          ? '<span class="mh-badge">Ready · 0 missing</span>'
          : '<span class="mh-badge mh-badge-muted">Missing ' + match.missing + '</span>';
        const isComm = UI.recipeScope === 'community';
        const isMine = HOUSEHOLD && r.household_id === HOUSEHOLD.id;
        const alreadySaved = myNames.has(normTag(r.recipe_name));
        const ratingBadge = r.rating ? '<span class="mh-badge mh-badge-accent">★ ' + r.rating + '</span>' : '';

        return '<div onclick="openRecipeModal(\'' + r.id + '\',' + isComm + ')" class="mh-card overflow-hidden cursor-pointer active:scale-[0.99] transition flex flex-col">'
          + '<div class="relative">'
          + (r.image_url
            ? '<img src="' + esc(r.image_url) + '" alt="" class="mh-aspect-16-9" />'
            : '<div class="mh-aspect-16-9 flex items-center justify-center text-3xl" style="background:var(--structure-soft);">🥗</div>')
          + (match.usesExpiring ? '<span class="absolute top-2 left-2 mh-badge mh-badge-solid-accent">Uses Expiring</span>' : '')
          + (isComm && !isMine && !alreadySaved
            ? '<button onclick="event.stopPropagation();saveCommunityCopy(\'' + r.id + '\')" class="absolute bottom-2 right-2 mh-btn-cta px-2.5 py-1 text-[11px] shadow">⬇️ Save</button>'
            : '')
          + '</div>'
          + '<div class="p-3.5 space-y-2 flex-1 flex flex-col justify-between">'
          + '<div><div class="flex items-start justify-between gap-2">'
          + '<h3 class="font-bold text-sm leading-snug">' + esc(r.recipe_name) + '</h3>'
          + (r.is_favorite ? '<span class="text-sm shrink-0" style="color:var(--accent-cta);">★</span>' : '')
          + '</div>'
          + '<div class="flex flex-wrap gap-1.5 mt-2">'
          + (r.prep_cook_time ? '<span class="mh-badge mh-badge-muted">⏱ ' + esc(r.prep_cook_time) + '</span>' : '')
          + '<span class="mh-badge">🌱 ' + pts + ' pts</span>'
          + pantryBadge
          + ratingBadge
          + '</div></div>'
          + '<div class="flex items-center justify-between text-[11px] pt-1" style="color:var(--ink-muted);">'
          + '<span>' + (isComm ? ('👨‍🍳 ' + esc(r.author_name || 'Member')) : (r.last_cooked ? 'Cooked ' + esc(r.last_cooked) : esc(r.primary_occasion || 'dinner'))) + '</span>'
          + (isComm ? '<span>⬇️ ' + (r.downloads_count || 0) + '</span>' : '')
          + '</div></div></div>';
      }).join('') + '</div>';

 const communityBarProminent = UI.recipeScope === 'community'
    ? '<div class="p-2.5 rounded-xl border flex items-center gap-1.5 overflow-x-auto no-scrollbar" style="background:var(--structure-soft); border-color:#C8DDD1;">'
      + '<button onclick="RECIPE_UI.communityFridgeMatch=!RECIPE_UI.communityFridgeMatch;renderApp()" class="mh-pill px-3 py-1 text-[11px] ' + (RECIPE_UI.communityFridgeMatch ? 'is-accent' : '') + '">🌿 Match My Fridge</button>'
      + [0, 4, 5].map(function(stars) {
        const act = RECIPE_UI.communityMinRating === stars ? 'is-active' : '';
        return '<button onclick="RECIPE_UI.communityMinRating=' + stars + ';renderApp()" class="mh-pill px-3 py-1 text-[11px] ' + act + '">' + (stars === 0 ? 'Any Rating' : stars + '★+') + '</button>';
      }).join('') + '</div>'
    : '';

  app.innerHTML = shelfHtml
    + '<div class="space-y-2.5">'
    + '<div class="flex items-center justify-between gap-2">'
    + '<div class="grid grid-cols-2 p-0.5 rounded-full border bg-white text-xs font-semibold shrink-0" style="border-color:var(--border-subtle);">'
    + '<button onclick="UI.recipeScope=\'mine\';renderApp()" class="px-3 py-1 rounded-full ' + (UI.recipeScope === 'mine' ? 'text-white' : '') + '" style="' + (UI.recipeScope === 'mine' ? 'background:var(--structure);' : 'color:var(--ink-muted);') + '">My Recipes</button>'
    + '<button onclick="UI.recipeScope=\'community\';renderApp()" class="px-3 py-1 rounded-full ' + (UI.recipeScope === 'community' ? 'text-white' : '') + '" style="' + (UI.recipeScope === 'community' ? 'background:var(--structure);' : 'color:var(--ink-muted);') + '">Community</button></div>'
    + '<div class="flex items-center gap-1.5 shrink-0">'
    + '<button onclick="RECIPE_UI.advOpen=!RECIPE_UI.advOpen;renderApp()" class="mh-pill px-3 py-1.5 text-xs ' + (RECIPE_UI.advOpen || advCount > 0 ? 'is-accent' : '') + '">⚙️ Filters' + (advCount > 0 ? ' (' + advCount + ')' : '') + '</button>'
    + '<button onclick="openAddRecipeModal()" class="mh-btn-cta px-3 py-1.5 text-xs">+ Add</button>'
    + '</div></div>'
    + '<input type="search" value="' + esc(UI.recipeSearch) + '" oninput="UI.recipeSearch=this.value;renderApp()" placeholder="Search recipes or ingredients..." class="mh-input w-full px-3.5 py-2 text-xs" />'
    + communityBarProminent
    + '<div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">' + tier1Bar + '</div>'
    + (tier2Bar ? '<div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">' + tier2Bar + '</div>' : '')
    + advDrawer
    + (hasFilters ? '<div class="flex items-center justify-between text-[11px]" style="color:var(--ink-muted);"><span>Showing ' + filtered.length + ' recipes</span><button onclick="clearAllRecipeFilters()" class="font-bold underline" style="color:var(--structure);">Clear All Filters</button></div>' : '')
    + '</div>'
    + cardsHtml;
}

/* ==================== RECIPE MODAL, COOK MODE & INLINE EDIT ==================== */

function openRecipeModal(recipeId, isCommunity, planSlotId) {
  const pool = isCommunity ? STATE.communityRecipes : STATE.recipes;
  const r = pool.find(x => x.id === recipeId) || STATE.recipes.find(x => x.id === recipeId);
  if (!r) return;

  RECIPE_UI.cookRecipeId = r.id;
  RECIPE_UI.cookScale = 1;
  const nutr = analyzeRecipeNutrition(r);
  const ingList = String(r.full_ingredients || '').split(/\n|;/).map(s => s.replace(/^[-•]\s*/, '').trim()).filter(Boolean);
  const steps = String(r.method || '').split(/(?=\d+\.\s)/).map(s => s.trim()).filter(Boolean);
  const isOwner = HOUSEHOLD && r.household_id === HOUSEHOLD.id;

  const starButtons = isOwner
    ? '<div class="flex items-center gap-1">' + [1, 2, 3, 4, 5].map(n =>
        '<button type="button" onclick="rateRecipe(\'' + r.id + '\',' + n + ')" class="text-base leading-none" style="color:' + ((r.rating || 0) >= n ? 'var(--accent-cta)' : '#CBD5E1') + ';">★</button>'
      ).join('') + '</div>'
    : (r.rating ? '<span class="mh-badge mh-badge-accent">★ ' + r.rating + '/5</span>' : '');

  const photoHeader = r.image_url
    ? '<div class="relative rounded-2xl overflow-hidden">'
      + '<img src="' + esc(r.image_url) + '" alt="" class="mh-aspect-16-9" />'
      + (isOwner
        ? '<div class="absolute bottom-2 right-2 flex gap-1.5">'
          + (r.original_image_url && r.image_style_preset !== 'original'
            ? '<button onclick="revertRecipeToOriginalPhoto(\'' + r.id + '\')" class="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-black/65 text-white">Revert Orig</button>'
            : '')
          + '<button onclick="launchStudioPlateForRecipe(\'' + r.id + '\')" class="px-2.5 py-1 rounded-lg text-[11px] font-bold text-white" style="background:var(--accent-cta);">✨ Studio Plate</button></div>'
        : '')
      + '</div>'
    : (isOwner
      ? '<button onclick="launchStudioPlateForRecipe(\'' + r.id + '\')" class="w-full py-4 rounded-2xl border border-dashed text-xs font-bold flex items-center justify-center gap-2" style="background:var(--bg-canvas); border-color:var(--border-subtle); color:var(--structure);">📸 Add Photo with Studio Plate</button>'
      : '');

  const html = photoHeader
    + '<div class="flex items-center justify-between gap-2 flex-wrap">'
    + '<div class="flex flex-wrap items-center gap-1.5">'
    + '<span class="mh-badge">🌱 ' + nutr.total_plant_points + ' pts</span>'
    + (nutr.biome_boosts > 0 ? '<span class="mh-badge mh-badge-accent">🦠 +' + nutr.biome_boosts + ' Biome</span>' : '')
    + (r.prep_cook_time ? '<span class="mh-badge mh-badge-muted">⏱ ' + esc(r.prep_cook_time) + '</span>' : '')
    + '</div>'
    + starButtons + '</div>'

    + (isOwner
      ? '<div class="grid grid-cols-2 gap-2">'
        + '<button onclick="triggerCookedThis(\'' + r.id + '\',\'' + esc(planSlotId || '') + '\')" class="mh-btn-cta py-2.5 text-xs">✓ Cooked This</button>'
        + '<button onclick="openCookMode(\'' + r.id + '\',\'' + esc(planSlotId || '') + '\')" class="mh-btn-primary py-2.5 text-xs">👨‍🍳 Cook Mode</button></div>'
        + '<div class="flex flex-wrap gap-1.5 text-xs">'
        + '<button onclick="openEditRecipeModal(\'' + r.id + '\')" class="mh-btn-ghost px-3 py-1.5 text-xs">✏️ Edit</button>'
        + '<button onclick="toggleFavoriteRecipe(\'' + r.id + '\')" class="mh-btn-ghost px-3 py-1.5 text-xs">' + (r.is_favorite ? '★ Favorited' : '☆ Favorite') + '</button>'
        + '<button onclick="toggleRecipeCommunity(\'' + r.id + '\')" class="mh-btn-ghost px-3 py-1.5 text-xs">' + (r.is_community || r.is_public ? '🌍 Shared' : '🔒 Private') + '</button>'
        + '<button onclick="deleteRecipeById(\'' + r.id + '\')" class="ml-auto px-3 py-1.5 rounded-xl text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200">🗑️</button></div>'
      : '<div class="grid grid-cols-2 gap-2">'
        + '<button onclick="saveCommunityCopy(\'' + r.id + '\')" class="mh-btn-cta py-2.5 text-xs">⬇️ Save to Cookbook</button>'
        + '<button onclick="openCookMode(\'' + r.id + '\')" class="mh-btn-primary py-2.5 text-xs">👨‍🍳 Cook Mode</button></div>')

    + '<div class="flex items-center justify-between px-3 py-2 rounded-xl border text-xs" style="background:var(--bg-canvas); border-color:var(--border-subtle);">'
    + '<span class="font-bold">Portion Scale (' + Math.round((r.base_servings || 4) * RECIPE_UI.cookScale) + ' serves)</span>'
    + '<div class="flex gap-1">' + [1, 2, 4].map(f =>
      '<button onclick="setInlineScale(\'' + r.id + '\',' + f + ')" id="scaleBtn-' + f + '" class="mh-pill px-2.5 py-0.5 text-[11px] ' + (f === 1 ? 'is-active' : '') + '">' + f + '×</button>'
    ).join('') + '</div></div>'

    + '<div><h4 class="text-xs font-extrabold uppercase tracking-wider mb-2" style="color:var(--ink-muted);">Ingredients</h4>'
    + '<div id="modalIngList" class="space-y-1.5">' + ingList.map(i =>
      '<label class="flex items-start gap-2.5 p-2 rounded-xl border text-xs" style="background:var(--bg-canvas); border-color:var(--border-subtle);"><input type="checkbox" class="mt-0.5 accent-emerald-900" /><span>' + esc(i) + '</span></label>'
    ).join('') + '</div></div>'

    + '<div><h4 class="text-xs font-extrabold uppercase tracking-wider mb-2" style="color:var(--ink-muted);">Method</h4>'
    + '<div class="space-y-2 text-xs leading-relaxed">' + steps.map(s =>
      '<p class="p-3 rounded-xl border" style="background:var(--bg-canvas); border-color:var(--border-subtle);">' + esc(s) + '</p>'
    ).join('') + '</div></div>'

    + ((r.veg_boost || r.storage || r.tools_equipment)
      ? '<div class="p-3 rounded-xl border text-xs space-y-1" style="background:var(--bg-canvas); border-color:var(--border-subtle); color:var(--ink-muted);">'
        + (r.tools_equipment ? '<p><strong>🧰 Tools:</strong> ' + esc(r.tools_equipment) + '</p>' : '')
        + (r.veg_boost ? '<p><strong>🌱 Veg Boost:</strong> ' + esc(r.veg_boost) + '</p>' : '')
        + (r.storage ? '<p><strong>❄️ Storage:</strong> ' + esc(r.storage) + '</p>' : '')
        + '</div>'
      : '');

  openModal(r.recipe_name, html);
}

function setInlineScale(recipeId, factor) {
  const r = STATE.recipes.find(x => x.id === recipeId) || STATE.communityRecipes.find(x => x.id === recipeId);
  if (!r) return;
  RECIPE_UI.cookScale = factor;
  [1, 2, 4].forEach(f => {
    const b = document.getElementById('scaleBtn-' + f);
    if (b) b.classList.toggle('is-active', f === factor);
  });
  const ingList = String(r.full_ingredients || '').split(/\n|;/).map(s => s.replace(/^[-•]\s*/, '').trim()).filter(Boolean);
  const el = document.getElementById('modalIngList');
  if (el) {
    el.innerHTML = ingList.map(i =>
      '<label class="flex items-start gap-2.5 p-2 rounded-xl border text-xs" style="background:var(--bg-canvas); border-color:var(--border-subtle);"><input type="checkbox" class="mt-0.5 accent-emerald-900" /><span>' + esc(scaleIngredientLine(i, factor)) + '</span></label>'
    ).join('');
  }
}

async function rateRecipe(recipeId, stars) {
  const r = STATE.recipes.find(x => x.id === recipeId);
  if (!r) return;
  const { error } = await sb.from('recipes').update({ rating: stars }).eq('id', recipeId);
  if (error) { showToast(error.message, 'error'); return; }
  r.rating = stars;
  openRecipeModal(recipeId, false);
  renderApp();
}

async function toggleRecipeCommunity(recipeId) {
  const r = STATE.recipes.find(x => x.id === recipeId);
  if (!r) return;
  const next = !(r.is_community || r.is_public);
  const { error } = await sb.from('recipes').update({ is_public: next, is_community: next }).eq('id', recipeId);
  if (error) { showToast(error.message, 'error'); return; }
  r.is_public = next;
  r.is_community = next;
  await loadAll();
  openRecipeModal(recipeId, false);
  showToast(next ? 'Shared in Community 🌍' : 'Set to Private 🔒');
}

async function deleteRecipeById(recipeId) {
  const r = STATE.recipes.find(x => x.id === recipeId);
  if (!r || !confirm('Delete "' + r.recipe_name + '"?')) return;
  const { error } = await sb.from('recipes').delete().eq('id', recipeId);
  if (error) { showToast(error.message, 'error'); return; }
  closeModal();
  await loadAll();
  showToast('Recipe deleted ✓');
}

function launchStudioPlateForRecipe(recipeId) {
  const r = STATE.recipes.find(x => x.id === recipeId);
  if (!r) return;
  openStudioPlateModal({
    recipeId: r.id,
    recipeTitle: r.recipe_name,
    ingredients: r.full_ingredients || r.key_ingredients || '',
    preset: r.image_style_preset && r.image_style_preset !== 'original' ? r.image_style_preset : 'botanical_daylight',
    onSaved: function() {
      renderApp();
      openRecipeModal(r.id, false);
    }
  });
}

/* ==================== DISTRACTION-FREE COOK MODE (WAKE LOCK) ==================== */

async function requestCookWakeLock() {
  try {
    if ('wakeLock' in navigator && !RECIPE_UI.wakeLock) {
      RECIPE_UI.wakeLock = await navigator.wakeLock.request('screen');
    }
  } catch (e) {}
}

function releaseCookWakeLock() {
  if (RECIPE_UI.wakeLock) {
    try { RECIPE_UI.wakeLock.release(); } catch (e) {}
    RECIPE_UI.wakeLock = null;
  }
}

function openCookMode(recipeId, planSlotId) {
  const r = STATE.recipes.find(x => x.id === recipeId) || STATE.communityRecipes.find(x => x.id === recipeId);
  if (!r) return;
  requestCookWakeLock();

  const scale = RECIPE_UI.cookScale || 1;
  const serves = Math.round((Number(r.base_servings) || 4) * scale);
  const ingList = String(r.full_ingredients || '').split(/\n|;/).map(s => s.replace(/^[-•]\s*/, '').trim()).filter(Boolean);
  const steps = String(r.method || '').split(/(?=\d+\.\s)/).map(s => s.trim()).filter(Boolean);
  const isOwner = HOUSEHOLD && r.household_id === HOUSEHOLD.id;

  let overlay = document.getElementById('cookModeOverlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'cookModeOverlay';
    overlay.className = 'fixed inset-0 z-50 overflow-y-auto';
    overlay.style.background = 'var(--bg-canvas)';
    document.body.appendChild(overlay);
  }
  overlay.classList.remove('hidden');

  overlay.innerHTML = '<div class="sticky top-0 z-10 h-14 px-4 flex items-center justify-between text-white shadow-xs" style="background:var(--structure);">'
    + '<div class="min-w-0"><p class="text-[10px] uppercase tracking-wider opacity-80">Cook Mode · Screen Awake</p>'
    + '<h2 class="text-sm font-extrabold truncate">' + esc(r.recipe_name) + '</h2></div>'
    + '<button onclick="closeCookMode()" class="px-3 py-1.5 rounded-full text-xs font-bold bg-white/15">Exit ✕</button></div>'
    + '<div class="max-w-2xl mx-auto p-4 pb-24 space-y-5">'
    + '<div class="mh-card p-3 flex items-center justify-between">'
    + '<span class="text-xs font-bold">Scaling · ' + serves + ' serves</span>'
    + '<div class="flex gap-1.5">' + [1, 2, 4].map(f =>
      '<button onclick="RECIPE_UI.cookScale=' + f + ';openCookMode(\'' + r.id + '\',\'' + esc(planSlotId || '') + '\')" class="mh-pill px-3 py-1 text-xs ' + (scale === f ? 'is-active' : '') + '">' + f + '×</button>'
    ).join('') + '</div></div>'
    + '<section class="space-y-2"><h3 class="text-xs font-extrabold uppercase tracking-wider" style="color:var(--structure);">Ingredients (Tap to Check)</h3>'
    + '<div class="space-y-2">' + ingList.map(i =>
      '<label class="mh-card p-3 flex items-start gap-3 text-sm cursor-pointer"><input type="checkbox" class="w-4 h-4 mt-0.5 accent-emerald-900 shrink-0" onchange="this.nextElementSibling.classList.toggle(\'line-through\',this.checked);this.nextElementSibling.classList.toggle(\'opacity-45\',this.checked)" /><span>' + esc(scaleIngredientLine(i, scale)) + '</span></label>'
    ).join('') + '</div></section>'
    + '<section class="space-y-2"><h3 class="text-xs font-extrabold uppercase tracking-wider" style="color:var(--structure);">Method Steps</h3>'
    + '<div class="space-y-2.5">' + steps.map(s =>
      '<label class="mh-card p-4 flex items-start gap-3 text-sm leading-relaxed cursor-pointer"><input type="checkbox" class="w-4 h-4 mt-1 accent-emerald-900 shrink-0" onchange="this.nextElementSibling.classList.toggle(\'opacity-40\',this.checked)" /><span>' + esc(s) + '</span></label>'
    ).join('') + '</div></section>'
    + (isOwner
      ? '<button onclick="closeCookMode();triggerCookedThis(\'' + r.id + '\',\'' + esc(planSlotId || '') + '\')" class="mh-btn-cta w-full py-3.5 text-sm shadow">✓ Cooked This — Log Health &amp; Deduct Pantry</button>'
      : '')
    + '</div>';
}

function closeCookMode() {
  releaseCookWakeLock();
  const overlay = document.getElementById('cookModeOverlay');
  if (overlay) overlay.classList.add('hidden');
}

/* ==================== COOKED THIS -> SNAP YOUR PLATE PROMPT ==================== */

async function triggerCookedThis(recipeId, planSlotId) {
  const r = STATE.recipes.find(x => x.id === recipeId);
  if (!r) return;
  startLoading('Logging meal, plant points & pantry deductions...', 45, true);
  try {
    const scale = RECIPE_UI.cookScale || 1;
    const servings = Math.round((Number(r.base_servings) || 4) * scale);
    const nutr = analyzeRecipeNutrition(r);
    const deductions = String(r.full_ingredients || '').split(/\n|;/)
      .map(s => s.replace(/^[-•]\s*/, '').replace(/^\d+(?:\.\d+)?\s*(g|kg|ml|l|tbsp|tsp|cup|cups)?\s+/i, '').trim())
      .filter(s => s.length > 2)
      .slice(0, 14)
      .map(name => ({ item_name: name.split(',')[0].trim(), deduct_qty: scale }));

    const { data, error } = await sb.rpc('log_cooked_recipe', {
      p_recipe_id: r.id,
      p_servings: servings,
      p_plan_id: planSlotId || null,
      p_deductions: deductions,
      p_health_payload: nutr
    });
    if (error) throw error;

    closeModal();
    await loadAll();
    showToast('Cooked! +' + data.meal_plant_points + ' Plant Points · Weekly: ' + data.weekly_plant_points + ' pts 🌱', 'accent');

    // Peak-End Rule: prompt "Snap Your Plate" if the recipe has no photo yet
    if (data && data.needs_photo) {
      openModal('📸 Snap Your Plate!', '<div class="space-y-4 text-center">'
        + '<div class="text-3xl">🍽️</div>'
        + '<p class="text-sm font-extrabold">' + esc(r.recipe_name) + ' logged!</p>'
        + '<p class="text-xs" style="color:var(--ink-muted);">+' + data.meal_plant_points + ' Plant Points added (' + data.weekly_plant_points + ' weekly). This recipe doesn\'t have a photo yet — snap your plate and optionally enhance it with Studio Plate!</p>'
        + '<div class="grid grid-cols-2 gap-2">'
        + '<button onclick="closeModal()" class="mh-btn-ghost py-2.5 text-xs">Skip for Now</button>'
        + '<button onclick="launchStudioPlateForRecipe(\'' + r.id + '\')" class="mh-btn-cta py-2.5 text-xs">✨ Snap Your Plate</button>'
        + '</div></div>');
    }
  } catch (err) {
    showToast('Log Error: ' + err.message, 'error');
  } finally {
    stopLoading();
  }
}

/* ==================== ADD / IMPORT / INLINE EDIT RECIPE MODAL ==================== */

function openAddRecipeModal() {
  RECIPE_UI.draftPhoto = { image_url: '', original_image_url: '', image_style_preset: '' };
  renderRecipeEditorModal(null, 'url');
}

function openEditRecipeModal(recipeId) {
  const r = STATE.recipes.find(x => x.id === recipeId);
  if (!r) return;
  RECIPE_UI.draftPhoto = {
    image_url: r.image_url || '',
    original_image_url: r.original_image_url || '',
    image_style_preset: r.image_style_preset || ''
  };
  renderRecipeEditorModal(r, 'manual');
}

function renderRecipeEditorModal(existing, startTab) {
  const isEdit = Boolean(existing);
  const primaries = STATE.filters.filter(f => f.filter_type === 'primary');
  const occ = (existing && existing.primary_occasion) || 'dinner';
  const secStr = existing && Array.isArray(existing.secondary_tags) ? existing.secondary_tags.join(', ') : '';
  const methodStr = existing && Array.isArray(existing.method_tags) ? existing.method_tags.join(', ') : '';
  const vibeStr = existing && Array.isArray(existing.vibe_tags) ? existing.vibe_tags.join(', ') : '';

  const tabsHtml = isEdit ? '' : '<div class="grid grid-cols-3 gap-1.5 p-1 rounded-xl text-xs font-semibold" style="background:var(--bg-canvas); border:1px solid var(--border-subtle);">'
    + '<button type="button" id="edTab-url" onclick="switchEdTab(\'url\')" class="py-1.5 rounded-lg ' + (startTab === 'url' ? 'bg-white shadow-2xs' : '') + '">🌐 Website</button>'
    + '<button type="button" id="edTab-photo" onclick="switchEdTab(\'photo\')" class="py-1.5 rounded-lg ' + (startTab === 'photo' ? 'bg-white shadow-2xs' : '') + '">📷 Scan Page</button>'
    + '<button type="button" id="edTab-manual" onclick="switchEdTab(\'manual\')" class="py-1.5 rounded-lg ' + (startTab === 'manual' ? 'bg-white shadow-2xs' : '') + '">✍️ Details</button></div>';

  const urlPanel = isEdit ? '' : '<div id="edPanel-url" class="' + (startTab === 'url' ? '' : 'hidden') + ' space-y-2.5 text-xs">'
    + '<p style="color:var(--ink-muted);">Paste any recipe URL. Gemini extracts it in Australian metric and fills the form below.</p>'
    + '<input id="edUrlInput" type="url" placeholder="https://www.recipetineats.com/..." class="mh-input w-full px-3 py-2.5 text-sm" />'
    + '<button type="button" onclick="runEditorUrlImport()" class="mh-btn-cta w-full py-2.5 text-xs">Extract Recipe from URL</button></div>';

  const scanPanel = isEdit ? '' : '<div id="edPanel-photo" class="' + (startTab === 'photo' ? '' : 'hidden') + ' space-y-2.5 text-xs">'
    + '<p style="color:var(--ink-muted);">Snap a photo of a cookbook page to transcribe it into metric.</p>'
    + '<label class="mh-btn-cta block w-full text-center py-3 text-xs cursor-pointer">📷 Choose Cookbook Page Photo'
    + '<input type="file" accept="image/*" onchange="runEditorPageScan(event)" class="hidden" /></label></div>';

  const photoPreview = RECIPE_UI.draftPhoto.image_url
    ? '<div class="relative rounded-xl overflow-hidden"><img src="' + esc(RECIPE_UI.draftPhoto.image_url) + '" class="mh-aspect-16-9" />'
      + '<button type="button" onclick="openStudioFromEditor(\'' + esc(existing ? existing.id : '') + '\')" class="absolute bottom-2 right-2 px-2.5 py-1 rounded-lg text-[11px] font-bold text-white" style="background:var(--accent-cta);">✨ Change / Replate</button></div>'
    : '<button type="button" onclick="openStudioFromEditor(\'' + esc(existing ? existing.id : '') + '\')" class="w-full py-3 rounded-xl border border-dashed text-xs font-bold" style="background:var(--bg-canvas); border-color:var(--border-subtle); color:var(--structure);">📸 Upload Recipe Photo (with Studio Plate)</button>';

  const formHtml = '<div id="edPanel-manual" class="' + (startTab === 'manual' ? '' : 'hidden') + ' space-y-3 text-xs">'
    + photoPreview
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Recipe Name *</label>'
    + '<input id="edName" value="' + esc(existing ? existing.recipe_name : '') + '" placeholder="e.g. Lemon Herb Chicken Traybake" class="mh-input w-full px-3 py-2 text-sm font-semibold" /></div>'
    + '<div class="grid grid-cols-3 gap-2">'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Occasion</label>'
    + '<select id="edOccasion" class="mh-input w-full px-2 py-2 text-xs">' + primaries.map(p =>
      '<option value="' + esc(p.slug) + '"' + (normTag(occ) === p.slug ? ' selected' : '') + '>' + esc(p.filter_label) + '</option>'
    ).join('') + '</select></div>'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Time</label>'
    + '<input id="edTime" value="' + esc(existing ? existing.prep_cook_time : '') + '" placeholder="30 mins" class="mh-input w-full px-2.5 py-2 text-xs" /></div>'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Serves</label>'
    + '<input id="edServes" type="number" min="1" value="' + (existing ? (existing.base_servings || 4) : (SETTINGS.default_servings || 4)) + '" class="mh-input w-full px-2.5 py-2 text-xs" /></div></div>'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Dish Type Tags (comma-separated, e.g. pasta &amp; noodles, curries &amp; stews)</label>'
    + '<input id="edSecTags" value="' + esc(secStr) + '" class="mh-input w-full px-3 py-1.5 text-xs" /></div>'
    + '<div class="grid grid-cols-2 gap-2">'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Method Tags</label><input id="edMethodTags" value="' + esc(methodStr) + '" placeholder="One-Pan, Air Fryer" class="mh-input w-full px-2.5 py-1.5 text-xs" /></div>'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Vibe Tags</label><input id="edVibeTags" value="' + esc(vibeStr) + '" placeholder="Comfort, Freezer-Friendly" class="mh-input w-full px-2.5 py-1.5 text-xs" /></div></div>'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Dietary Tags</label><input id="edDietary" value="' + esc(existing ? existing.dietary_tags : '') + '" placeholder="Dairy-Free, High-Protein" class="mh-input w-full px-3 py-1.5 text-xs" /></div>'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Full Ingredients (semicolon or newline separated) *</label>'
    + '<textarea id="edFullIng" rows="4" class="mh-input w-full px-3 py-2 text-xs">' + esc(existing ? existing.full_ingredients : '') + '</textarea></div>'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Method *</label>'
    + '<textarea id="edMethod" rows="4" class="mh-input w-full px-3 py-2 text-xs">' + esc(existing ? existing.method : '') + '</textarea></div>'
    + '<div class="grid grid-cols-2 gap-2">'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Tools</label><input id="edTools" value="' + esc(existing ? existing.tools_equipment : '') + '" class="mh-input w-full px-2.5 py-1.5 text-xs" /></div>'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Storage</label><input id="edStorage" value="' + esc(existing ? existing.storage : '') + '" class="mh-input w-full px-2.5 py-1.5 text-xs" /></div></div>'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Veg Boost / Side Ideas</label><input id="edVeg" value="' + esc(existing ? existing.veg_boost : '') + '" class="mh-input w-full px-3 py-1.5 text-xs" /></div>'
    + '<label class="flex items-center gap-2 p-2.5 rounded-xl border cursor-pointer" style="background:var(--structure-soft); border-color:#C8DDD1;">'
    + '<input id="edCommunity" type="checkbox" ' + (existing && (existing.is_community || existing.is_public) ? 'checked' : '') + ' class="accent-emerald-900" />'
    + '<span class="font-semibold">🌍 Share publicly in Community Recipes</span></label>'
    + '<button type="button" onclick="saveRecipeFromEditor(\'' + esc(existing ? existing.id : '') + '\')" class="mh-btn-cta w-full py-3 text-sm">' + (isEdit ? 'Save Changes' : 'Save Recipe to Cookbook') + '</button></div>';

  openModal(isEdit ? '✏️ Edit Recipe' : '➕ Add Recipe', '<div class="space-y-4">' + tabsHtml + urlPanel + scanPanel + formHtml + '</div>');
}

function switchEdTab(tab) {
  ['url', 'photo', 'manual'].forEach(t => {
    const p = document.getElementById('edPanel-' + t);
    const b = document.getElementById('edTab-' + t);
    if (p) p.classList.toggle('hidden', t !== tab);
    if (b) b.className = 'py-1.5 rounded-lg ' + (t === tab ? 'bg-white shadow-2xs' : '');
  });
}

function openStudioFromEditor(recipeId) {
  const curName = (document.getElementById('edName') && document.getElementById('edName').value.trim()) || '';
  const curIng = (document.getElementById('edFullIng') && document.getElementById('edFullIng').value.trim()) || '';
  const snapshot = collectEditorSnapshot(recipeId);
  openStudioPlateModal({
    recipeId: recipeId || null,
    recipeTitle: curName,
    ingredients: curIng,
    onSaved: function(photoObj) {
      RECIPE_UI.draftPhoto = photoObj;
      renderRecipeEditorModal(snapshot, 'manual');
    }
  });
}

function collectEditorSnapshot(recipeId) {
  const val = id => (document.getElementById(id) ? document.getElementById(id).value : '');
  const splitArr = s => String(s || '').split(',').map(normTag).filter(Boolean);
  return {
    id: recipeId || null,
    recipe_name: val('edName'),
    primary_occasion: val('edOccasion') || 'dinner',
    prep_cook_time: val('edTime'),
    base_servings: Number(val('edServes')) || 4,
    secondary_tags: splitArr(val('edSecTags')),
    method_tags: splitArr(val('edMethodTags')),
    vibe_tags: splitArr(val('edVibeTags')),
    dietary_tags: val('edDietary'),
    full_ingredients: val('edFullIng'),
    method: val('edMethod'),
    tools_equipment: val('edTools'),
    storage: val('edStorage'),
    veg_boost: val('edVeg'),
    is_community: document.getElementById('edCommunity') ? document.getElementById('edCommunity').checked : false
  };
}

async function runEditorUrlImport() {
  const url = document.getElementById('edUrlInput').value.trim();
  if (!url) return;
  startLoading('Extracting recipe from URL...', 40, true);
  try {
    const r = await workerPost('importRecipeFromUrl', { url: url });
    renderRecipeEditorModal({
      recipe_name: r['Recipe Name'] || '',
      primary_occasion: inferOccasion(r['Category'] || '', r['Recipe Name'] || ''),
      prep_cook_time: r['Prep/Cook Time'] || '',
      base_servings: Number(r['Base Servings']) || 4,
      full_ingredients: r['Full Ingredients & Quantities'] || '',
      method: r['Method'] || '',
      tools_equipment: r['Tools & Equipment'] || '',
      dietary_tags: r['Dietary Tags'] || '',
      veg_boost: r['Veg Boost / Side Ideas'] || '',
      storage: r['Storage (Fridge / Freezer)'] || ''
    }, 'manual');
    showToast('Recipe extracted — review & save ✓');
  } catch (err) {
    showToast('Import Error: ' + err.message, 'error');
  } finally {
    stopLoading();
  }
}

function runEditorPageScan(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  startLoading('Scanning cookbook page...', 40, true);
  const reader = new FileReader();
  reader.onload = async function() {
    try {
      const r = await workerPost('importRecipeFromPhoto', { base64: reader.result.split(',')[1], mimeType: file.type });
      renderRecipeEditorModal({
        recipe_name: r['Recipe Name'] || '',
        primary_occasion: inferOccasion(r['Category'] || '', r['Recipe Name'] || ''),
        prep_cook_time: r['Prep/Cook Time'] || '',
        base_servings: Number(r['Base Servings']) || 4,
        full_ingredients: r['Full Ingredients & Quantities'] || '',
        method: r['Method'] || '',
        tools_equipment: r['Tools & Equipment'] || '',
        dietary_tags: r['Dietary Tags'] || '',
        veg_boost: r['Veg Boost / Side Ideas'] || '',
        storage: r['Storage (Fridge / Freezer)'] || ''
      }, 'manual');
      showToast('Cookbook page read — review & save ✓');
    } catch (err) {
      showToast('Scan Error: ' + err.message, 'error');
    } finally {
      stopLoading();
    }
  };
  reader.readAsDataURL(file);
}

async function saveRecipeFromEditor(recipeId) {
  const snap = collectEditorSnapshot(recipeId);
  if (!snap.recipe_name.trim() || !snap.full_ingredients.trim() || !snap.method.trim()) {
    showToast('Recipe Name, Ingredients & Method are required.', 'error');
    return;
  }

  startLoading('Saving recipe...', 55, true);
  try {
    const nutr = analyzeRecipeNutrition(snap);
    const payload = {
      recipe_name: snap.recipe_name.trim(),
      primary_occasion: normTag(snap.primary_occasion) || 'dinner',
      secondary_tags: snap.secondary_tags,
      method_tags: snap.method_tags,
      vibe_tags: snap.vibe_tags,
      prep_cook_time: snap.prep_cook_time.trim(),
      prep_minutes: parsePrepMinutesClient(snap.prep_cook_time),
      base_servings: snap.base_servings,
      full_ingredients: snap.full_ingredients.trim(),
      method: snap.method.trim(),
      tools_equipment: snap.tools_equipment.trim(),
      dietary_tags: snap.dietary_tags.trim(),
      veg_boost: snap.veg_boost.trim(),
      storage: snap.storage.trim(),
      is_public: snap.is_community,
      is_community: snap.is_community,
      image_url: RECIPE_UI.draftPhoto.image_url || '',
      original_image_url: RECIPE_UI.draftPhoto.original_image_url || '',
      image_style_preset: RECIPE_UI.draftPhoto.image_style_preset || '',
      plant_points: nutr.total_plant_points,
      plant_items: nutr.plant_entries,
      biome_boosts: nutr.biome_boosts,
      nutrition_per_serve: nutr
    };

    if (recipeId) {
      const { error } = await sb.from('recipes').update(payload).eq('id', recipeId);
      if (error) throw error;
      closeModal();
      await loadAll();
      openRecipeModal(recipeId, false);
      showToast('Recipe updated ✓');
    } else {
      const insertRow = Object.assign({}, payload, {
        household_id: HOUSEHOLD.id,
        author_id: USER.id,
        author_name: (PROFILE && PROFILE.display_name) || USER.email.split('@')[0],
        category: snap.primary_occasion,
        key_ingredients: snap.full_ingredients.split(/\n|;/).slice(0, 6).join(', ')
      });
      const { error } = await sb.from('recipes').insert(insertRow);
      if (error) throw error;
      closeModal();
      await loadAll();
      showToast('Added "' + snap.recipe_name.trim() + '" ✓', 'accent');
    }
  } catch (err) {
    showToast('Save Error: ' + err.message, 'error');
  } finally {
    stopLoading();
  }
}

/* ==================== USER-DEFINED CUSTOM FILTER BUILDER ==================== */

function openCustomFilterBuilder() {
  const primaries = STATE.filters.filter(f => f.filter_type === 'primary');
  const existingCustom = STATE.filters.filter(f => f.filter_type === 'secondary' || f.filter_type === 'smart');

  const html = '<div class="space-y-4 text-xs">'
    + '<div class="p-3.5 rounded-2xl border space-y-2.5" style="background:var(--bg-canvas); border-color:var(--border-subtle);">'
    + '<p class="font-extrabold uppercase tracking-wider" style="color:var(--structure);">Create New Custom Filter</p>'
    + '<div class="grid grid-cols-2 gap-2">'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Filter Type</label>'
    + '<select id="cfType" onchange="toggleCfRuleFields()" class="mh-input w-full px-2.5 py-2 text-xs">'
    + '<option value="secondary">Dish-Type Tag (Tier 2)</option>'
    + '<option value="smart">Smart Rule Filter (Pinned)</option></select></div>'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Filter Label *</label>'
    + '<input id="cfLabel" placeholder="e.g. Woodfired Pizza" class="mh-input w-full px-2.5 py-2 text-xs" /></div></div>'

    + '<div id="cfParentWrap"><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Show Under Occasion</label>'
    + '<select id="cfParent" class="mh-input w-full px-2.5 py-2 text-xs">' + primaries.map(p =>
      '<option value="' + esc(p.slug) + '">' + esc(p.filter_label) + '</option>'
    ).join('') + '</select></div>'

    + '<div id="cfSmartWrap" class="hidden grid grid-cols-3 gap-2">'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Min Plants</label><input id="cfMinPlants" type="number" placeholder="8" class="mh-input w-full px-2 py-1.5 text-xs" /></div>'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Min Pantry %</label><input id="cfMinPantry" type="number" placeholder="80" class="mh-input w-full px-2 py-1.5 text-xs" /></div>'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Max kcal</label><input id="cfMaxKcal" type="number" placeholder="600" class="mh-input w-full px-2 py-1.5 text-xs" /></div></div>'
    + '<button onclick="saveCustomFilter()" class="mh-btn-cta w-full py-2.5 text-xs">+ Add Custom Filter</button></div>'

    + '<div class="space-y-1.5"><p class="font-extrabold uppercase tracking-wider" style="color:var(--ink-muted);">Active Filters (' + existingCustom.length + ')</p>'
    + '<div class="max-h-60 overflow-y-auto space-y-1.5 pr-1">' + existingCustom.map(f =>
      '<div class="flex items-center justify-between px-3 py-2 rounded-xl border bg-white" style="border-color:var(--border-subtle);">'
      + '<div><span class="font-bold">' + esc(f.filter_label) + '</span> '
      + '<span class="mh-badge mh-badge-muted ml-1">' + esc(f.filter_type === 'smart' ? 'Smart' : f.parent_category) + '</span></div>'
      + '<div class="flex items-center gap-1.5">'
      + (f.filter_type === 'smart'
        ? '<button onclick="togglePinFilter(\'' + f.id + '\',' + !f.is_pinned + ')" class="text-[11px] font-bold px-2 py-0.5 rounded-md" style="background:var(--structure-soft); color:var(--structure);">' + (f.is_pinned ? 'Pinned' : 'Pin') + '</button>'
        : '')
      + '<button onclick="deleteCustomFilter(\'' + f.id + '\')" class="text-xs px-1.5" style="color:var(--ink-muted);">🗑️</button></div></div>'
    ).join('') + '</div></div></div>';

  openModal('🎛️ Custom Recipe Filters', html);
}

function toggleCfRuleFields() {
  const t = document.getElementById('cfType').value;
  document.getElementById('cfParentWrap').classList.toggle('hidden', t !== 'secondary');
  document.getElementById('cfSmartWrap').classList.toggle('hidden', t !== 'smart');
}

async function saveCustomFilter() {
  const type = document.getElementById('cfType').value;
  const label = document.getElementById('cfLabel').value.trim();
  if (!label) { showToast('Enter a filter label.', 'error'); return; }

  const slug = type === 'smart' ? normTag(label).replace(/[^a-z0-9]+/g, '-') : normTag(label);
  const rule = {};
  if (type === 'smart') {
    const mp = Number(document.getElementById('cfMinPlants').value);
    const mpan = Number(document.getElementById('cfMinPantry').value);
    const mk = Number(document.getElementById('cfMaxKcal').value);
    if (mp > 0) rule.min_plant_points = mp;
    if (mpan > 0) rule.min_pantry_match_pct = mpan;
    if (mk > 0) rule.max_kcal = mk;
  }

  const { error } = await sb.from('recipe_filters').insert({
    household_id: HOUSEHOLD.id,
    parent_category: type === 'smart' ? 'all' : document.getElementById('cfParent').value,
    filter_type: type,
    filter_label: label,
    slug: slug,
    rule_config: rule,
    is_pinned: type === 'smart',
    sort_order: STATE.filters.length + 1
  });
  if (error) { showToast(error.message, 'error'); return; }
  await loadAll();
  openCustomFilterBuilder();
  showToast('Added filter "' + label + '" ✓', 'accent');
}

async function togglePinFilter(id, nextVal) {
  await sb.from('recipe_filters').update({ is_pinned: nextVal }).eq('id', id);
  await loadAll();
  openCustomFilterBuilder();
}

async function deleteCustomFilter(id) {
  await sb.from('recipe_filters').delete().eq('id', id);
  await loadAll();
  openCustomFilterBuilder();
}
