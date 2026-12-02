/* ============================================================
   myhome-kitchen — Botanical Kitchen Views, Health & Settings
   ============================================================ */

const DAYS_OF_WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const AISLE_ORDER = ['Produce', 'Fridge & Meat', 'Bakery', 'Pantry', 'Spices & Herbs', 'Groceries', 'Household'];

function renderApp() {
  const app = document.getElementById('app');
  if (!app) return;
  if (CURRENT_TAB === 'plan') renderPlanView(app);
  else if (CURRENT_TAB === 'recipes') renderRecipesView(app);
  else if (CURRENT_TAB === 'pantry') renderPantryView(app);
  else if (CURRENT_TAB === 'shop') renderShopView(app);
}

/* ==================== 1. RECIPES TAB ==================== */

function getFilteredRecipes() {
  const pool = UI.recipeScope === 'community' ? STATE.communityRecipes : STATE.recipes;
  const q = normTag(UI.recipeSearch);
  const smartObj = UI.smartFilterSlug ? STATE.filters.find(f => f.slug === UI.smartFilterSlug) : null;

  return pool.filter(function(r) {
    if (q) {
      const hay = normTag([r.recipe_name, r.key_ingredients, r.category, r.dietary_tags, (r.secondary_tags || []).join(' ')].join(' '));
      if (!hay.includes(q)) return false;
    }
    if (UI.tier1 !== 'all' && normTag(r.primary_occasion) !== normTag(UI.tier1)) return false;
    if (UI.tier2) {
      const tags = (r.secondary_tags || []).map(normTag);
      if (!tags.includes(normTag(UI.tier2))) return false;
    }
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
      if (rule.favorite_only && !r.is_favorite) return false;
    }
    return true;
  });
}

function setTier1Filter(slug) {
  UI.tier1 = slug;
  UI.tier2 = ''; // Auto-clear incompatible Tier 2 sub-filter
  if (slug !== 'all') UI.smartFilterSlug = '';
  renderApp();
}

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

  // Pinned "On the Menu This Week" Shelf
  const activeMenu = STATE.weeklyPlan.filter(p => p.selected_recipe && !p.is_leftovers);
  const shelfHtml = activeMenu.length > 0
    ? '<section class="space-y-2"><div class="flex items-center justify-between">'
      + '<h2 class="text-xs font-extrabold uppercase tracking-wider" style="color:var(--structure);">On the Menu This Week</h2>'
      + '<span class="text-[11px]" style="color:var(--ink-muted);">' + activeMenu.length + ' planned</span></div>'
      + '<div class="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">'
      + activeMenu.map(function(slot) {
        const rec = STATE.recipes.find(r => r.recipe_name === slot.selected_recipe);
        const recId = rec ? rec.id : '';
        const badge = slot.cooked_at ? '✓ Cooked' : (esc(slot.day) + ' · ' + esc(slot.meal_type || 'Dinner'));
        return '<div onclick="' + (recId ? 'openRecipeModal(\'' + recId + '\', false)' : '') + '" class="mh-card w-56 shrink-0 overflow-hidden cursor-pointer active:scale-[0.99] transition">'
          + (rec && rec.image_url
            ? '<img src="' + esc(rec.image_url) + '" alt="" class="mh-aspect-16-9" />'
            : '<div class="mh-aspect-16-9 flex items-center justify-center text-2xl" style="background:var(--structure-soft);">🍲</div>')
          + '<div class="p-2.5 space-y-1"><span class="mh-badge ' + (slot.cooked_at ? '' : 'mh-badge-accent') + '">' + badge + '</span>'
          + '<p class="text-xs font-bold line-clamp-1">' + esc(slot.selected_recipe) + '</p></div></div>';
      }).join('') + '</div></section>'
    : '';

  const filtered = getFilteredRecipes();
  const hasFilters = UI.recipeSearch || UI.tier1 !== 'all' || UI.tier2 || UI.smartFilterSlug;

  const cardsHtml = filtered.length === 0
    ? '<div class="mh-card p-6 text-center space-y-2"><p class="text-sm font-bold">No matching recipes</p>'
      + '<p class="text-xs" style="color:var(--ink-muted);">Try clearing filters or switching scope.</p>'
      + (hasFilters ? '<button onclick="UI.recipeSearch=\'\';UI.tier1=\'all\';UI.tier2=\'\';UI.smartFilterSlug=\'\';renderApp()" class="mh-btn-ghost px-4 py-2 text-xs">Clear All Filters</button>' : '')
      + '</div>'
    : '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">' + filtered.map(function(r) {
        const pts = Number(r.plant_points) || analyzeRecipeNutrition(r).total_plant_points;
        const match = getRecipePantryMatch(r);
        const pantryBadge = match.missing === 0 && match.total > 0
          ? '<span class="mh-badge">Ready · 0 missing</span>'
          : '<span class="mh-badge mh-badge-muted">Missing ' + match.missing + '</span>';
        const isComm = UI.recipeScope === 'community';

        return '<div onclick="openRecipeModal(\'' + r.id + '\',' + isComm + ')" class="mh-card overflow-hidden cursor-pointer active:scale-[0.99] transition flex flex-col">'
          + (r.image_url
            ? '<img src="' + esc(r.image_url) + '" alt="" class="mh-aspect-16-9" />'
            : '<div class="mh-aspect-16-9 flex items-center justify-center text-3xl" style="background:var(--structure-soft);">🥗</div>')
          + '<div class="p-3.5 space-y-2 flex-1 flex flex-col justify-between">'
          + '<div><div class="flex items-start justify-between gap-2">'
          + '<h3 class="font-bold text-sm leading-snug">' + esc(r.recipe_name) + '</h3>'
          + (r.is_favorite ? '<span class="text-xs shrink-0" style="color:var(--accent-cta);">★</span>' : '')
          + '</div>'
          + '<div class="flex flex-wrap gap-1.5 mt-2">'
          + (r.prep_cook_time ? '<span class="mh-badge mh-badge-muted">⏱ ' + esc(r.prep_cook_time) + '</span>' : '')
          + '<span class="mh-badge">🌱 ' + pts + ' pts</span>'
          + pantryBadge
          + '</div></div>'
          + (r.last_cooked ? '<p class="text-[11px] pt-1" style="color:var(--ink-muted);">Last cooked ' + esc(r.last_cooked) + '</p>' : '')
          + '</div></div>';
      }).join('') + '</div>';

  app.innerHTML = shelfHtml
    + '<div class="space-y-2.5">'
    + '<div class="flex items-center gap-2">'
    + '<div class="grid grid-cols-2 p-0.5 rounded-full border bg-white text-xs font-semibold shrink-0" style="border-color:var(--border-subtle);">'
    + '<button onclick="UI.recipeScope=\'mine\';renderApp()" class="px-3 py-1 rounded-full ' + (UI.recipeScope === 'mine' ? 'text-white' : '') + '" style="' + (UI.recipeScope === 'mine' ? 'background:var(--structure);' : 'color:var(--ink-muted);') + '">My Recipes</button>'
    + '<button onclick="UI.recipeScope=\'community\';renderApp()" class="px-3 py-1 rounded-full ' + (UI.recipeScope === 'community' ? 'text-white' : '') + '" style="' + (UI.recipeScope === 'community' ? 'background:var(--structure);' : 'color:var(--ink-muted);') + '">Community</button></div>'
    + '<input type="search" value="' + esc(UI.recipeSearch) + '" oninput="UI.recipeSearch=this.value;renderApp()" placeholder="Search recipes..." class="mh-input flex-1 px-3.5 py-2 text-xs" />'
    + '</div>'
    + '<div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">' + tier1Bar + '</div>'
    + (tier2Bar ? '<div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">' + tier2Bar + '</div>' : '')
    + (hasFilters ? '<div class="flex items-center justify-between text-[11px]" style="color:var(--ink-muted);"><span>Showing ' + filtered.length + ' recipes</span><button onclick="UI.recipeSearch=\'\';UI.tier1=\'all\';UI.tier2=\'\';UI.smartFilterSlug=\'\';renderApp()" class="font-bold underline" style="color:var(--structure);">Clear All Filters</button></div>' : '')
    + '</div>'
    + cardsHtml;
}

function openRecipeModal(recipeId, isCommunity) {
  const pool = isCommunity ? STATE.communityRecipes : STATE.recipes;
  const r = pool.find(x => x.id === recipeId);
  if (!r) return;

  const nutr = analyzeRecipeNutrition(r);
  const ingList = String(r.full_ingredients || '').split(/\n|;/).map(s => s.replace(/^[-•]\s*/, '').trim()).filter(Boolean);
  const steps = String(r.method || '').split(/(?=\d+\.\s)/).map(s => s.trim()).filter(Boolean);
  const isOwner = HOUSEHOLD && r.household_id === HOUSEHOLD.id;

  const html = (r.image_url ? '<img src="' + esc(r.image_url) + '" alt="" class="mh-aspect-16-9 rounded-xl" />' : '')
    + '<div class="flex flex-wrap items-center gap-1.5">'
    + '<span class="mh-badge">🌱 ' + nutr.total_plant_points + ' Plant Points</span>'
    + (nutr.biome_boosts > 0 ? '<span class="mh-badge mh-badge-accent">🦠 +' + nutr.biome_boosts + ' Biome</span>' : '')
    + (r.prep_cook_time ? '<span class="mh-badge mh-badge-muted">⏱ ' + esc(r.prep_cook_time) + '</span>' : '')
    + '<span class="mh-badge mh-badge-muted">🍽 ' + (r.base_servings || 4) + ' serves</span></div>'
    + (isOwner
      ? '<div class="flex gap-2">'
        + '<button onclick="triggerCookedThis(\'' + r.id + '\')" class="mh-btn-cta flex-1 py-2.5 text-xs">✓ Cooked This (Log Health &amp; Deduct Pantry)</button>'
        + '<button onclick="toggleFavoriteRecipe(\'' + r.id + '\')" class="mh-btn-ghost px-3 py-2.5 text-xs">' + (r.is_favorite ? '★ Saved' : '☆ Fav') + '</button></div>'
      : '<button onclick="saveCommunityCopy(\'' + r.id + '\')" class="mh-btn-cta w-full py-2.5 text-xs">⬇️ Save Copy to My Cookbook</button>')
    + '<div><h4 class="text-xs font-extrabold uppercase tracking-wider mb-2" style="color:var(--ink-muted);">Ingredients</h4>'
    + '<div class="space-y-1.5">' + ingList.map(i => '<label class="flex items-start gap-2.5 p-2 rounded-xl border text-xs" style="background:var(--bg-canvas); border-color:var(--border-subtle);"><input type="checkbox" class="mt-0.5 accent-emerald-900" /><span>' + esc(i) + '</span></label>').join('') + '</div></div>'
    + '<div><h4 class="text-xs font-extrabold uppercase tracking-wider mb-2" style="color:var(--ink-muted);">Method</h4>'
    + '<div class="space-y-2 text-xs leading-relaxed">' + steps.map(s => '<p class="p-3 rounded-xl border" style="background:var(--bg-canvas); border-color:var(--border-subtle);">' + esc(s) + '</p>').join('') + '</div></div>';

  openModal(r.recipe_name, html);
}

async function toggleFavoriteRecipe(recipeId) {
  const r = STATE.recipes.find(x => x.id === recipeId);
  if (!r) return;
  const next = !r.is_favorite;
  const { error } = await sb.from('recipes').update({ is_favorite: next }).eq('id', recipeId);
  if (error) { showToast(error.message, 'error'); return; }
  r.is_favorite = next;
  openRecipeModal(recipeId, false);
  renderApp();
}

async function saveCommunityCopy(recipeId) {
  const src = STATE.communityRecipes.find(x => x.id === recipeId);
  if (!src) return;
  const { error } = await sb.from('recipes').insert({
    household_id: HOUSEHOLD.id,
    author_id: USER.id,
    author_name: src.author_name || 'Community',
    recipe_name: src.recipe_name,
    category: src.category,
    primary_occasion: src.primary_occasion || 'dinner',
    secondary_tags: src.secondary_tags || [],
    prep_cook_time: src.prep_cook_time,
    prep_minutes: src.prep_minutes,
    base_servings: src.base_servings || 4,
    key_ingredients: src.key_ingredients,
    full_ingredients: src.full_ingredients,
    method: src.method,
    tools_equipment: src.tools_equipment,
    dietary_tags: src.dietary_tags,
    veg_boost: src.veg_boost,
    storage: src.storage,
    image_url: src.image_url || '',
    plant_points: src.plant_points || 0,
    plant_items: src.plant_items || [],
    biome_boosts: src.biome_boosts || 0
  });
  if (error) { showToast(error.message, 'error'); return; }
  closeModal();
  await loadAll();
  showToast('Saved "' + src.recipe_name + '" to your Recipes ✓', 'accent');
}

async function triggerCookedThis(recipeId) {
  const r = STATE.recipes.find(x => x.id === recipeId);
  if (!r) return;
  startLoading('Logging meal, plant points & pantry deductions...', 45, true);
  try {
    const nutr = analyzeRecipeNutrition(r);
    const deductions = String(r.full_ingredients || '').split(/\n|;/)
      .map(s => s.replace(/^[-•]\s*/, '').replace(/^\d+(?:\.\d+)?\s*(g|kg|ml|l|tbsp|tsp|cup|cups)?\s+/i, '').trim())
      .filter(s => s.length > 2)
      .slice(0, 12)
      .map(name => ({ item_name: name.split(',')[0].trim(), deduct_qty: 1 }));

    const { data, error } = await sb.rpc('log_cooked_recipe', {
      p_recipe_id: r.id,
      p_servings: Number(r.base_servings) || 4,
      p_plan_id: null,
      p_deductions: deductions,
      p_health_payload: nutr
    });
    if (error) throw error;

    closeModal();
    await loadAll();
    showToast('Cooked! +' + data.meal_plant_points + ' Plant Points · Weekly total: ' + data.weekly_plant_points + ' pts 🌱', 'accent');
  } catch (err) {
    showToast('Log Error: ' + err.message, 'error');
  } finally {
    stopLoading();
  }
}

/* ==================== 2. PLAN TAB ==================== */

function renderPlanView(app) {
  const defServes = Number(SETTINGS && SETTINGS.default_servings) || 4;
  const dinnerOpts = '<option value="">— Pick Recipe —</option>' + STATE.recipes.map(r =>
    '<option value="' + esc(r.recipe_name) + '">' + esc(r.recipe_name) + '</option>'
  ).join('');

  const dayCards = DAYS_OF_WEEK.map(function(day) {
    const slot = STATE.weeklyPlan.find(p => p.day === day && (!p.meal_type || p.meal_type === 'Dinner'));
    const selName = slot ? slot.selected_recipe : '';
    const serves = slot ? (slot.servings_needed || defServes) : defServes;
    const rec = selName ? STATE.recipes.find(r => r.recipe_name === selName) : null;
    const nutr = rec ? analyzeRecipeNutrition(rec) : null;

    const opts = '<option value="">— Select Dinner —</option>' + STATE.recipes.map(r =>
      '<option value="' + esc(r.recipe_name) + '"' + (r.recipe_name === selName ? ' selected' : '') + '>' + esc(r.recipe_name) + '</option>'
    ).join('');

    return '<div class="mh-card p-4 space-y-2.5">'
      + '<div class="flex items-center justify-between gap-2">'
      + '<div><h3 class="text-sm font-extrabold" style="color:var(--structure);">' + day + '</h3>'
      + (nutr ? '<p class="text-[11px]" style="color:var(--ink-muted);">🌱 ' + nutr.total_plant_points + ' pts · ' + nutr.fibre_g + 'g fibre' + (SETTINGS.show_calorie_predictions !== false ? ' · ~' + nutr.energy_kcal + ' kcal' : '') + '</p>' : '')
      + '</div>'
      + '<div class="flex items-center gap-1.5 text-xs">'
      + '<button onclick="stepDayServings(\'' + day + '\',-1)" class="w-7 h-7 rounded-full border font-bold" style="border-color:var(--border-subtle);">−</button>'
      + '<span class="w-7 text-center font-bold">' + serves + '</span>'
      + '<button onclick="stepDayServings(\'' + day + '\',1)" class="w-7 h-7 rounded-full border font-bold" style="border-color:var(--border-subtle);">+</button>'
      + '</div></div>'
      + '<select onchange="setDayDinner(\'' + day + '\', this.value)" class="mh-input w-full px-3 py-2 text-xs font-medium">' + opts + '</select>'
      + '</div>';
  }).join('');

  app.innerHTML = '<div class="flex items-center justify-between gap-2">'
    + '<div><h2 class="text-base font-extrabold">Weekly Meal Plan</h2><p class="text-xs" style="color:var(--ink-muted);">14-day rotation &amp; pantry-aware planning</p></div>'
    + '<button onclick="autoFillPlan()" class="mh-btn-primary px-3.5 py-2 text-xs">✨ Auto-Fill</button></div>'
    + '<div class="space-y-3">' + dayCards + '</div>'
    + '<button onclick="generateListFromPlan()" class="mh-btn-cta w-full py-3.5 text-sm shadow-sm">🛒 Generate Shopping List</button>';
}

async function setDayDinner(day, recipeName) {
  const existing = STATE.weeklyPlan.find(p => p.day === day && (!p.meal_type || p.meal_type === 'Dinner'));
  const rec = STATE.recipes.find(r => r.recipe_name === recipeName);
  if (existing) {
    existing.selected_recipe = recipeName;
    existing.recipe_id = rec ? rec.id : null;
    await sb.from('weekly_plan').update({ selected_recipe: recipeName, recipe_id: existing.recipe_id }).eq('id', existing.id);
  } else {
    const { data } = await sb.from('weekly_plan').insert({
      household_id: HOUSEHOLD.id,
      day: day,
      meal_type: 'Dinner',
      selected_recipe: recipeName,
      recipe_id: rec ? rec.id : null,
      servings_needed: Number(SETTINGS && SETTINGS.default_servings) || 4,
      sort_order: DAYS_OF_WEEK.indexOf(day)
    }).select().single();
    if (data) STATE.weeklyPlan.push(data);
  }
  renderApp();
}

async function stepDayServings(day, delta) {
  const existing = STATE.weeklyPlan.find(p => p.day === day && (!p.meal_type || p.meal_type === 'Dinner'));
  if (!existing) return;
  existing.servings_needed = Math.max(1, Math.min(16, (Number(existing.servings_needed) || 4) + delta));
  await sb.from('weekly_plan').update({ servings_needed: existing.servings_needed }).eq('id', existing.id);
  renderApp();
}

async function autoFillPlan() {
  const cutoff = Date.now() - 14 * 86400000;
  const candidates = STATE.recipes
    .filter(r => !r.last_cooked_at || new Date(r.last_cooked_at).getTime() < cutoff)
    .map(r => ({ r: r, m: getRecipePantryMatch(r) }))
    .sort((a, b) => (b.m.usesExpiring ? 50 : 0) + b.m.pct - ((a.m.usesExpiring ? 50 : 0) + a.m.pct));

  let idx = 0;
  for (let i = 0; i < DAYS_OF_WEEK.length; i++) {
    const day = DAYS_OF_WEEK[i];
    const existing = STATE.weeklyPlan.find(p => p.day === day && (!p.meal_type || p.meal_type === 'Dinner'));
    if ((!existing || !existing.selected_recipe) && candidates[idx]) {
      await setDayDinner(day, candidates[idx].r.recipe_name);
      idx++;
    }
  }
  showToast('Auto-filled empty slots (skipping last 14 days) ✓');
}

async function generateListFromPlan() {
  const planned = STATE.weeklyPlan.filter(p => p.selected_recipe);
  if (planned.length === 0) { showToast('Pick at least one meal first.', 'error'); return; }
  startLoading('Consolidating ingredients...', 45, true);
  try {
    const inStock = STATE.inventory.filter(i => i.status !== 'Low / Out').map(i => normTag(i.item));
    const added = [];
    const seen = new Set(STATE.shoppingList.map(s => normTag(s.item)));

    planned.forEach(function(slot) {
      const rec = STATE.recipes.find(r => r.recipe_name === slot.selected_recipe);
      if (!rec) return;
      String(rec.full_ingredients || '').split(/\n|;/).map(s => s.trim()).filter(Boolean).forEach(function(line) {
        const low = line.toLowerCase();
        if (/^(salt|pepper|water)\b/.test(low)) return;
        if (inStock.some(st => st.length > 2 && low.includes(st))) return;
        if (seen.has(low)) return;
        seen.add(low);
        added.push({
          household_id: HOUSEHOLD.id,
          aisle: 'Groceries',
          item: line,
          quantity_needed: slot.day,
          checked: false,
          item_type: 'food',
          source: 'kitchen'
        });
      });
    });

    if (added.length > 0) {
      const { error } = await sb.from('shopping_list').insert(added);
      if (error) throw error;
    }
    await loadAll();
    setTab('shop');
    showToast('Added ' + added.length + ' items to Shopping List ✓', 'accent');
  } catch (err) {
    showToast('List Error: ' + err.message, 'error');
  } finally {
    stopLoading();
  }
}

/* ==================== 3. PANTRY TAB ==================== */

function renderPantryView(app) {
  const urgent = STATE.inventory.filter(i => {
    const d = daysUntilExpiry(i.expiry_date);
    return i.status !== 'Low / Out' && d !== null && d <= 3;
  });

  const banner = urgent.length > 0
    ? '<div class="rounded-2xl p-3.5 flex items-center justify-between gap-3" style="background:var(--accent-soft); border:1px solid #F5CFC3;">'
      + '<div><p class="text-xs font-extrabold" style="color:#B44D32;">Eat Me First (' + urgent.length + ' expiring within 3 days)</p>'
      + '<p class="text-[11px] mt-0.5" style="color:var(--ink-muted);">' + esc(urgent.slice(0, 4).map(i => i.item).join(', ')) + '</p></div>'
      + '<button onclick="setTab(\'recipes\')" class="mh-pill is-accent px-3 py-1.5 text-[11px]">Cook Now</button></div>'
    : '';

  const groups = ['Fridge (Use First)', 'Pantry Staples', 'Spices & Herbs', 'Freezer Stash', 'Garden Harvest'];
  const accordions = groups.map(function(loc) {
    const items = STATE.inventory.filter(i => (i.location || 'Pantry Staples') === loc);
    if (items.length === 0) return '';
    return '<details open class="mh-card overflow-hidden">'
      + '<summary class="px-4 py-3 text-xs font-extrabold uppercase tracking-wider cursor-pointer flex items-center justify-between" style="color:var(--structure); background:var(--bg-canvas);">'
      + '<span>' + esc(loc) + '</span><span class="mh-badge">' + items.length + '</span></summary>'
      + '<div class="divide-y" style="border-color:var(--border-subtle);">'
      + items.map(function(it) {
        const d = daysUntilExpiry(it.expiry_date);
        const expBadge = d !== null && d <= 3 ? '<span class="mh-badge mh-badge-solid-accent">' + (d <= 0 ? 'Expired' : d + 'd left') + '</span>' : '';
        return '<div class="px-4 py-2.5 flex items-center justify-between gap-2">'
          + '<div class="min-w-0"><p class="text-xs font-semibold truncate">' + esc(it.item) + '</p>'
          + '<div class="flex gap-1.5 mt-0.5">' + expBadge + (it.notes ? '<span class="text-[11px]" style="color:var(--ink-muted);">' + esc(it.notes) + '</span>' : '') + '</div></div>'
          + '<button onclick="deletePantryItem(\'' + it.id + '\')" class="text-xs px-2 py-1 rounded-lg" style="color:var(--ink-muted);">🗑️</button></div>';
      }).join('') + '</div></details>';
  }).join('');

  app.innerHTML = banner
    + '<div class="mh-card p-3 space-y-2">'
    + '<div class="flex gap-2"><input id="quickPantryName" placeholder="Add pantry or fridge item..." onkeydown="if(event.key===\'Enter\') addQuickPantry()" class="mh-input flex-1 px-3 py-2 text-xs" />'
    + '<button onclick="addQuickPantry()" class="mh-btn-primary px-4 text-xs">+ Add</button></div>'
    + '<div class="flex gap-2"><select id="quickPantryLoc" class="mh-input flex-1 px-2.5 py-1.5 text-xs">'
    + '<option>Fridge (Use First)</option><option>Pantry Staples</option><option>Spices &amp; Herbs</option><option>Freezer Stash</option><option>Garden Harvest</option></select>'
    + '<input id="quickPantryExp" type="date" class="mh-input px-2.5 py-1.5 text-xs" /></div></div>'
    + (accordions || '<div class="mh-card p-6 text-center text-xs" style="color:var(--ink-muted);">Your pantry is empty. Add items above to unlock Pantry-Ready recipe matching.</div>');
}

async function addQuickPantry() {
  const item = document.getElementById('quickPantryName').value.trim();
  const loc = document.getElementById('quickPantryLoc').value;
  const exp = document.getElementById('quickPantryExp').value;
  if (!item) return;
  const { error } = await sb.from('inventory').insert({
    household_id: HOUSEHOLD.id,
    location: loc,
    item: item,
    status: loc === 'Fridge (Use First)' ? 'Use This Week' : 'In Stock',
    expiry_date: exp || '',
    item_type: 'food',
    source: 'kitchen'
  });
  if (error) { showToast(error.message, 'error'); return; }
  await loadAll();
  showToast('Added "' + item + '" to Pantry ✓');
}

async function deletePantryItem(id) {
  await sb.from('inventory').delete().eq('id', id);
  STATE.inventory = STATE.inventory.filter(i => i.id !== id);
  renderApp();
}

/* ==================== 4. SHOP TAB ==================== */

function renderShopView(app) {
  const essentialsPills = STATE.essentials.map(function(e) {
    return '<button onclick="quickAddEssential(\'' + esc(e.item) + '\',\'' + esc(e.aisle) + '\',\'' + esc(e.item_type) + '\')" class="mh-pill px-3 py-1 text-[11px]">+ ' + esc(e.item) + '</button>';
  }).join('');

  const byAisle = {};
  STATE.shoppingList.forEach(function(item) {
    const a = item.aisle || (item.item_type === 'household' ? 'Household' : 'Groceries');
    if (!byAisle[a]) byAisle[a] = [];
    byAisle[a].push(item);
  });

  const sortedAisles = Object.keys(byAisle).sort((a, b) => {
    const ia = AISLE_ORDER.indexOf(a);
    const ib = AISLE_ORDER.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  const aisleCards = sortedAisles.map(function(aisle) {
    return '<div class="mh-card overflow-hidden">'
      + '<div class="px-4 py-2.5 border-b flex items-center justify-between" style="background:var(--bg-canvas); border-color:var(--border-subtle);">'
      + '<span class="text-xs font-extrabold uppercase tracking-wider" style="color:var(--structure);">' + esc(aisle) + '</span>'
      + '<span class="mh-badge">' + byAisle[aisle].length + '</span></div>'
      + '<div class="divide-y" style="border-color:var(--border-subtle);">'
      + byAisle[aisle].map(function(it) {
        return '<div class="px-4 py-2.5 flex items-center gap-3">'
          + '<input type="checkbox" ' + (it.checked ? 'checked' : '') + ' onchange="toggleShopCheck(\'' + it.id + '\',' + !it.checked + ')" class="w-4 h-4 accent-emerald-900 shrink-0" />'
          + '<div class="flex-1 min-w-0 ' + (it.checked ? 'line-through opacity-50' : '') + '">'
          + '<p class="text-xs font-semibold truncate">' + esc(it.item) + '</p>'
          + '<div class="flex gap-1.5 mt-0.5">'
          + '<span class="mh-badge mh-badge-muted">' + (it.item_type === 'household' ? 'Household' : 'Food') + '</span>'
          + (it.quantity_needed ? '<span class="text-[11px]" style="color:var(--ink-muted);">' + esc(it.quantity_needed) + '</span>' : '')
          + '</div></div>'
          + '<button onclick="deleteShopRow(\'' + it.id + '\')" class="text-xs px-1.5" style="color:var(--ink-muted);">🗑️</button></div>';
      }).join('') + '</div></div>';
  }).join('');

  app.innerHTML = '<div class="space-y-2">'
    + '<div class="flex items-center justify-between"><h2 class="text-base font-extrabold">Shopping List</h2>'
    + '<button onclick="finishShopRestock()" class="mh-btn-cta px-3.5 py-2 text-xs">✓ Finish Shop &amp; Restock</button></div>'
    + (essentialsPills ? '<div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">' + essentialsPills + '</div>' : '')
    + '<div class="mh-card p-2.5 flex gap-2">'
    + '<input id="newShopText" placeholder="Add food or household item..." onkeydown="if(event.key===\'Enter\') addManualShopItem()" class="mh-input flex-1 px-3 py-2 text-xs" />'
    + '<select id="newShopType" class="mh-input px-2 py-2 text-xs"><option value="food">Food</option><option value="household">Household</option></select>'
    + '<button onclick="addManualShopItem()" class="mh-btn-primary px-3.5 text-xs">+</button></div></div>'
    + (aisleCards || '<div class="mh-card p-6 text-center text-xs" style="color:var(--ink-muted);">Your list is empty. Generate from Plan or tap a Quick-Add essential above.</div>');
}

async function quickAddEssential(item, aisle, itemType) {
  await sb.from('shopping_list').insert({
    household_id: HOUSEHOLD.id,
    aisle: aisle || 'Household',
    item: item,
    quantity_needed: 'Essential',
    checked: false,
    item_type: itemType || 'household',
    source: 'kitchen'
  });
  await loadAll();
  showToast('Added "' + item + '" ✓');
}

async function addManualShopItem() {
  const val = document.getElementById('newShopText').value.trim();
  const type = document.getElementById('newShopType').value;
  if (!val) return;
  await sb.from('shopping_list').insert({
    household_id: HOUSEHOLD.id,
    aisle: type === 'household' ? 'Household' : 'Groceries',
    item: val,
    quantity_needed: type === 'household' ? 'Household' : 'Extra',
    checked: false,
    item_type: type,
    source: 'kitchen'
  });
  await loadAll();
}

async function toggleShopCheck(id, nextVal) {
  const row = STATE.shoppingList.find(s => s.id === id);
  if (row) row.checked = nextVal;
  renderApp();
  await sb.from('shopping_list').update({ checked: nextVal }).eq('id', id);
}

async function deleteShopRow(id) {
  await sb.from('shopping_list').delete().eq('id', id);
  STATE.shoppingList = STATE.shoppingList.filter(s => s.id !== id);
  renderApp();
}

async function finishShopRestock() {
  const checked = STATE.shoppingList.filter(s => s.checked);
  if (checked.length === 0) { showToast('Tick purchased items first.', 'error'); return; }
  const foodItems = checked.filter(s => s.item_type !== 'household');
  if (foodItems.length > 0) {
    const invRows = foodItems.map(f => ({
      household_id: HOUSEHOLD.id,
      location: f.aisle === 'Spices & Herbs' ? 'Spices & Herbs' : 'Fridge (Use First)',
      item: f.item,
      status: 'In Stock',
      notes: 'Restocked from Shop',
      item_type: 'food',
      source: 'kitchen'
    }));
    await sb.from('inventory').insert(invRows);
  }
  await sb.from('shopping_list').delete().in('id', checked.map(c => c.id));
  await loadAll();
  showToast('Restocked ' + foodItems.length + ' food items & cleared ' + checked.length + ' checked ✓', 'accent');
}

/* ==================== 5. HEALTH DRAWER ==================== */

function openHealthDrawer() {
  const h = getRollingHealthSummary();
  const s = SETTINGS || {};
  const plantTarget = Number(s.target_plant_points) || 30;
  const biomeTarget = Number(s.target_biome_boosts) || 2;
  const rainbowAll = ['Red', 'Orange/Yellow', 'Green', 'Blue/Purple', 'White/Brown'];

  const html = '<div class="grid grid-cols-2 gap-3">'
    + '<div class="mh-card p-4 text-center space-y-1"><p class="text-[11px] font-bold uppercase" style="color:var(--ink-muted);">Weekly Plant Points</p>'
    + '<p class="text-2xl font-extrabold" style="color:var(--structure);">' + h.weeklyPlants + ' <span class="text-xs font-semibold">/ ' + plantTarget + '</span></p></div>'
    + '<div class="mh-card p-4 text-center space-y-1"><p class="text-[11px] font-bold uppercase" style="color:var(--ink-muted);">Today\'s Biome Boosts</p>'
    + '<p class="text-2xl font-extrabold" style="color:var(--accent-cta);">' + h.todayBiome + ' <span class="text-xs font-semibold">/ ' + biomeTarget + '</span></p></div></div>'
    + '<div class="mh-card p-4 space-y-2"><p class="text-xs font-extrabold uppercase tracking-wider" style="color:var(--structure);">Rainbow Coverage (7 Days)</p>'
    + '<div class="flex flex-wrap gap-1.5">' + rainbowAll.map(c => '<span class="mh-badge ' + (h.rainbowColours.includes(c) ? '' : 'mh-badge-muted opacity-50') + '">' + (h.rainbowColours.includes(c) ? '✓ ' : '') + c + '</span>').join('') + '</div></div>'
    + '<div class="mh-card p-4 space-y-2 text-xs"><p class="text-xs font-extrabold uppercase tracking-wider" style="color:var(--structure);">NHMRC Australian Averages (' + h.mealCount + ' logged)</p>'
    + '<div class="grid grid-cols-2 gap-2">'
    + '<div class="p-2.5 rounded-xl" style="background:var(--bg-canvas);"><p style="color:var(--ink-muted);">Daily Fibre</p><p class="font-bold text-sm">' + h.dailyAvgFibre + 'g / ' + (s.target_fibre_g || 30) + 'g</p></div>'
    + '<div class="p-2.5 rounded-xl" style="background:var(--bg-canvas);"><p style="color:var(--ink-muted);">Daily Protein</p><p class="font-bold text-sm">' + h.dailyAvgProtein + 'g / ' + (s.target_protein_g || 64) + 'g</p></div>'
    + (s.show_calorie_predictions !== false
      ? '<div class="p-2.5 rounded-xl col-span-2" style="background:var(--bg-canvas);"><p style="color:var(--ink-muted);">Predicted Energy</p><p class="font-bold text-sm">' + h.dailyAvgKj + ' kJ (' + h.dailyAvgKcal + ' kcal) / ' + (s.target_energy_kj || 8700) + ' kJ</p></div>'
      : '')
    + '</div></div>'
    + '<div class="mh-card p-4 space-y-2"><p class="text-xs font-extrabold uppercase tracking-wider" style="color:var(--structure);">Rolling 7-Day Plant Cloud</p>'
    + (h.plantList.length > 0
      ? '<div class="flex flex-wrap gap-1.5">' + h.plantList.map(p => '<span class="mh-badge">' + esc(p.name) + ' · ' + p.points + '</span>').join('') + '</div>'
      : '<p class="text-xs" style="color:var(--ink-muted);">Tap "Cooked This" on any recipe to start filling your weekly plant cloud.</p>')
    + '</div>';

  openDrawer('Weekly Health & Plant Points', html);
}

/* ==================== 6. SETTINGS DRAWER ==================== */

function openSettingsDrawer() {
  const s = SETTINGS || {};
  const html = '<div class="mh-card p-4 space-y-1 text-xs">'
    + '<p class="font-bold text-sm">' + esc(PROFILE ? PROFILE.display_name : '') + '</p>'
    + '<p style="color:var(--ink-muted);">' + esc(USER ? USER.email : '') + '</p></div>'

    + '<div class="mh-card p-4 space-y-3 text-xs">'
    + '<p class="font-extrabold uppercase tracking-wider" style="color:var(--structure);">Household &amp; Sharing</p>'
    + '<div class="flex gap-2"><input id="setHhName" value="' + esc(HOUSEHOLD ? HOUSEHOLD.name : '') + '" class="mh-input flex-1 px-3 py-2 text-xs font-semibold" />'
    + '<button onclick="saveHouseholdName()" class="mh-btn-primary px-3.5 text-xs">Save</button></div>'
    + '<div class="p-3 rounded-xl flex items-center justify-between" style="background:var(--structure-soft);">'
    + '<div><p class="text-[11px]" style="color:var(--ink-muted);">Household Invite Code</p>'
    + '<p class="font-mono font-extrabold text-base tracking-widest" style="color:var(--structure);">' + esc(HOUSEHOLD ? HOUSEHOLD.invite_code : '------') + '</p></div>'
    + '<button onclick="copyInvite()" class="mh-btn-primary px-3 py-1.5 text-xs">Copy</button></div>'
    + '<div class="flex gap-2"><input id="joinHhCode" maxlength="6" placeholder="Join via 6-char code" class="mh-input flex-1 px-3 py-2 text-xs uppercase font-mono" />'
    + '<button onclick="joinHouseholdFromSettings()" class="mh-btn-ghost px-3.5 text-xs">Join</button></div></div>'

    + '<div class="mh-card p-4 space-y-2.5 text-xs">'
    + '<p class="font-extrabold uppercase tracking-wider" style="color:var(--structure);">Kitchen Preferences &amp; Tutorial</p>'
    + '<p style="color:var(--ink-muted);">Default servings: <strong>' + (s.default_servings || 4) + '</strong> · Plant target: <strong>' + (s.target_plant_points || 30) + '</strong> · Preset: <strong>' + esc(s.health_preset || 'Australian Average Adult') + '</strong></p>'
    + '<button onclick="openOnboardingWizard(true)" class="mh-btn-cta w-full py-2.5 text-xs">✨ Replay Tutorial &amp; Setup Wizard</button>'
    + '<button onclick="closeDrawer();migrateFromGoogleSheet()" class="mh-btn-ghost w-full py-2.5 text-xs">📥 Import Recipes from Google Sheet</button>'
    + '</div>'

    + '<button onclick="signOut()" class="w-full py-2.5 rounded-xl text-xs font-bold border text-rose-700 bg-rose-50 border-rose-200">Sign Out</button>';

  openDrawer('Settings & Preferences', html);
}

async function saveHouseholdName() {
  const val = document.getElementById('setHhName').value.trim();
  if (!val || !HOUSEHOLD) return;
  const { error } = await sb.from('households').update({ name: val }).eq('id', HOUSEHOLD.id);
  if (error) { showToast(error.message, 'error'); return; }
  HOUSEHOLD.name = val;
  showToast('Household name updated ✓');
}

function copyInvite() {
  if (!HOUSEHOLD || !HOUSEHOLD.invite_code) return;
  if (navigator.clipboard) navigator.clipboard.writeText(HOUSEHOLD.invite_code);
  showToast('Invite code ' + HOUSEHOLD.invite_code + ' copied ✓');
}

async function joinHouseholdFromSettings() {
  const code = document.getElementById('joinHhCode').value.trim().toUpperCase();
  if (!code) return;
  const { error } = await sb.rpc('join_household', { p_invite_code: code });
  if (error) { showToast(error.message, 'error'); return; }
  closeDrawer();
  await loadKitchenBootstrap();
  await loadAll();
  showToast('Joined household ✓', 'accent');
}

bootAuth();
