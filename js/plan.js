/* ============================================================
   myhome-kitchen — Upgraded Meal Plan Tab + Plan Health Card
   Breakfast/Lunch/Dinner Day Cards, Plan-Driven Weekly Health,
   Smart Pantry-Match Slot Picker, Batch-Cook & List Generator
   ============================================================ */

const PLAN_SLOTS = ['Breakfast', 'Lunch', 'Dinner'];
const PLAN_DIETARY_PILLS = ['Vegetarian', 'Plant-Based', 'Dairy-Free', 'Gluten-Free', 'High-Protein', 'High-Fibre'];

let PLAN_PICKER = {
  day: 'Monday',
  mealType: 'Dinner',
  search: '',
  tier1: 'all',
  tier2: '',
  maxPrep: 0,
  dietary: [],
  sortBy: 'pantry'
};

/* ==================== PLAN HELPERS ==================== */

function getNextPlanDay(day) {
  const idx = DAYS_OF_WEEK.indexOf(day);
  if (idx === -1) return 'Tuesday';
  return DAYS_OF_WEEK[(idx + 1) % DAYS_OF_WEEK.length];
}

function getPrevPlanDay(day) {
  const idx = DAYS_OF_WEEK.indexOf(day);
  if (idx === -1) return 'Sunday';
  return DAYS_OF_WEEK[(idx + 6) % DAYS_OF_WEEK.length];
}

function getPlanSlot(day, mealType) {
  return STATE.weeklyPlan.find(function(p) {
    const mt = p.meal_type || 'Dinner';
    return p.day === day && mt === mealType;
  }) || null;
}

function getRecipeForSlot(slot) {
  if (!slot || !slot.selected_recipe) return null;
  if (slot.recipe_id) {
    const byId = STATE.recipes.find(r => r.id === slot.recipe_id);
    if (byId) return byId;
  }
  return STATE.recipes.find(r => r.recipe_name === slot.selected_recipe) || null;
}

function getDaysSinceCooked(recipe) {
  if (!recipe || !recipe.last_cooked_at) return null;
  const diff = Date.now() - new Date(recipe.last_cooked_at).getTime();
  return Math.max(0, Math.floor(diff / 86400000));
}

function getDayNutritionSummary(day) {
  const dedupPlants = {};
  let fibre = 0;
  let kcal = 0;
  let kj = 0;
  let biome = 0;
  let mealCount = 0;

  PLAN_SLOTS.forEach(function(mt) {
    const slot = getPlanSlot(day, mt);
    const rec = getRecipeForSlot(slot);
    if (!rec) return;
    mealCount++;
    const nutr = analyzeRecipeNutrition(rec);
    (nutr.plant_entries || []).forEach(function(p) {
      const k = normTag(p.name);
      if (!k) return;
      const pts = Number(p.awarded_points) || 0;
      if (!dedupPlants[k] || pts > dedupPlants[k]) dedupPlants[k] = pts;
    });
    fibre += Number(nutr.fibre_g) || 0;
    kcal += Number(nutr.energy_kcal) || 0;
    kj += Number(nutr.energy_kj) || 0;
    biome += Number(nutr.biome_boosts) || 0;
  });

  const plantPoints = Math.round(Object.values(dedupPlants).reduce((s, v) => s + v, 0) * 10) / 10;
  return {
    mealCount: mealCount,
    plantPoints: plantPoints,
    fibre: Math.round(fibre * 10) / 10,
    kcal: Math.round(kcal),
    kj: Math.round(kj),
    biome: biome
  };
}

function getWeekPlannedStats() {
  let filled = 0;
  let batchCount = 0;

  DAYS_OF_WEEK.forEach(function(day) {
    PLAN_SLOTS.forEach(function(mt) {
      const slot = getPlanSlot(day, mt);
      if (!slot || !slot.selected_recipe) return;
      filled++;
      if (slot.is_batch_cook) batchCount++;
    });
  });

  return { filled: filled, batchCount: batchCount };
}

/* ==================== PLAN-ONLY WEEKLY HEALTH CARD ==================== */

function renderPlannedHealthSummaryCard() {
  if (typeof getPlannedWeeklyHealthStats !== 'function') return '';
  const h = getPlannedWeeklyHealthStats();
  const s = SETTINGS || {};
  const plantTarget = Number(s.target_plant_points) || 30;
  const biomeTarget = Number(s.target_biome_boosts) || 2;
  const fibreTarget = Number(s.target_fibre_g) || 30;
  const showCals = s.show_calorie_predictions !== false;

  const rainbowDots = (typeof RAINBOW_GROUPS !== 'undefined' ? RAINBOW_GROUPS : []).map(function(g) {
    const hit = h.rainbowColours.includes(g.name);
    return '<span title="' + esc(g.name) + '" class="w-3.5 h-3.5 rounded-full inline-block border" style="background:' + (hit ? g.hex : 'transparent') + '; border-color:' + g.hex + '; opacity:' + (hit ? '1' : '0.35') + ';"></span>';
  }).join('');

  return '<div onclick="openPlannedHealthDrawer()" class="mh-card p-4 space-y-3 cursor-pointer active:scale-[0.995] transition">'
    + '<div class="flex items-center justify-between gap-2">'
    + '<div>'
    + '<p class="text-xs font-extrabold uppercase tracking-wider" style="color:var(--structure);">Weekly Health &amp; Plant Points</p>'
    + '<p class="text-[11px]" style="color:var(--ink-muted);">Live forecast from your planned meals</p>'
    + '</div>'
    + '<span class="mh-pill px-2.5 py-1 text-[11px]" style="color:var(--structure);">Breakdown →</span>'
    + '</div>'

    + '<div class="grid grid-cols-2 gap-2.5">'
    + '<div class="p-2.5 rounded-xl flex items-center gap-2.5" style="background:var(--bg-canvas); border:1px solid var(--border-subtle);">'
    + '<div class="relative shrink-0 inline-flex items-center justify-center">'
    + buildRingSvg(h.weeklyPlants, plantTarget, '#1B4332', 48)
    + '<span class="absolute text-[11px] font-extrabold" style="color:var(--structure);">' + h.weeklyPlants + '</span></div>'
    + '<div class="min-w-0">'
    + '<p class="text-xs font-extrabold leading-tight">Plant Points</p>'
    + '<p class="text-[11px]" style="color:var(--ink-muted);">' + h.weeklyPlants + ' / ' + plantTarget + ' target</p>'
    + '</div></div>'

    + '<div class="p-2.5 rounded-xl flex items-center gap-2.5" style="background:var(--bg-canvas); border:1px solid var(--border-subtle);">'
    + '<div class="relative shrink-0 inline-flex items-center justify-center">'
    + buildRingSvg(h.avgDailyBiome, biomeTarget, '#E07A5F', 48)
    + '<span class="absolute text-[11px] font-extrabold" style="color:var(--accent-cta);">' + h.avgDailyBiome + '</span></div>'
    + '<div class="min-w-0">'
    + '<p class="text-xs font-extrabold leading-tight">Biome Boosts</p>'
    + '<p class="text-[11px]" style="color:var(--ink-muted);">' + h.avgDailyBiome + ' / ' + biomeTarget + ' per day</p>'
    + '</div></div></div>'

    + '<div class="flex items-center justify-between gap-2 flex-wrap pt-2 border-t text-[11px]" style="border-color:var(--border-subtle); color:var(--ink-muted);">'
    + '<div class="flex items-center gap-1.5">'
    + '<span>Rainbow ' + h.rainbowColours.length + '/5</span>'
    + '<span class="flex items-center gap-1">' + rainbowDots + '</span>'
    + '</div>'
    + '<div class="flex items-center gap-2 font-semibold">'
    + '<span>Fibre ' + h.dailyAvgFibre + '/' + fibreTarget + 'g</span>'
    + (showCals && h.plannedDayCount > 0 ? '<span>· ~' + h.dailyAvgKcal + ' kcal/d</span>' : '')
    + '</div></div></div>';
}

/* ==================== MAIN PLAN VIEW ==================== */

function renderPlanView(app) {
  const defServes = Number(SETTINGS && SETTINGS.default_servings) || 4;
  const showCals = !SETTINGS || SETTINGS.show_calorie_predictions !== false;
  const todayName = typeof getBrisbaneDayName === 'function' ? getBrisbaneDayName() : '';
  const stats = getWeekPlannedStats();

  const dayCards = DAYS_OF_WEEK.map(function(day) {
    const isToday = day === todayName;
    const dayNutr = getDayNutritionSummary(day);

    const dayHeaderMeta = dayNutr.mealCount > 0
      ? '<div class="flex flex-wrap items-center gap-1.5">'
        + '<span class="mh-badge">🌱 ' + dayNutr.plantPoints + ' pts</span>'
        + '<span class="mh-badge mh-badge-muted">' + dayNutr.fibre + 'g fibre</span>'
        + (showCals ? '<span class="mh-badge mh-badge-muted">' + dayNutr.kcal + ' kcal · ' + (dayNutr.kj / 1000).toFixed(1) + ' MJ</span>' : '')
        + '</div>'
      : '<span class="text-[11px]" style="color:var(--ink-muted);">No meals planned</span>';

    const slotsHtml = PLAN_SLOTS.map(function(mealType) {
      const slot = getPlanSlot(day, mealType);
      const hasMeal = Boolean(slot && slot.selected_recipe);
      const rec = hasMeal ? getRecipeForSlot(slot) : null;
      const serves = (slot && Number(slot.servings_needed)) || defServes;
      const nextDayShort = getNextPlanDay(day).slice(0, 3);
      const prevDayShort = getPrevPlanDay(day).slice(0, 3);

      if (!hasMeal) {
        return '<div class="flex items-center justify-between gap-2 py-2 border-t" style="border-color:var(--border-subtle);">'
          + '<span class="text-[11px] font-bold uppercase tracking-wider w-20 shrink-0" style="color:var(--ink-muted);">' + mealType + '</span>'
          + '<button onclick="openSlotPicker(\'' + day + '\',\'' + mealType + '\')" class="mh-pill px-3 py-1 text-[11px] ml-auto">+ Add ' + mealType + '</button>'
          + '</div>';
      }

      if (slot.is_leftovers) {
        return '<div class="mt-2 p-2.5 rounded-xl border space-y-1.5" style="background:var(--accent-soft); border-color:#F5CFC3; border-left:3px solid var(--accent-cta);">'
          + '<div class="flex items-center justify-between gap-2">'
          + '<div class="min-w-0">'
          + '<div class="flex items-center gap-1.5 flex-wrap">'
          + '<span class="text-[10px] font-extrabold uppercase tracking-wider" style="color:#B44D32;">' + mealType + '</span>'
          + '<span class="mh-badge mh-badge-accent">↪ Leftovers from ' + prevDayShort + ' Dinner</span>'
          + '</div>'
          + '<button onclick="' + (rec ? 'openRecipeModal(\'' + rec.id + '\',false,\'' + slot.id + '\')' : '') + '" class="text-left text-xs font-bold mt-0.5 hover:underline line-clamp-1" style="color:var(--ink-primary);">' + esc(slot.selected_recipe) + '</button>'
          + '</div>'
          + '<button onclick="clearPlanSlot(\'' + day + '\',\'' + mealType + '\')" class="text-[11px] font-semibold px-2 py-1 rounded-lg bg-white/80 shrink-0" style="color:var(--ink-muted);" title="Remove linked leftovers">✕</button>'
          + '</div></div>';
      }

      const isDinner = mealType === 'Dinner';
      const batchActive = Boolean(slot.is_batch_cook);
      const match = rec ? getRecipePantryMatch(rec) : null;

      return '<div class="py-2.5 border-t space-y-2" style="border-color:var(--border-subtle);">'
        + '<div class="flex items-start justify-between gap-2">'
        + '<div class="min-w-0 flex-1">'
        + '<div class="flex items-center gap-1.5 flex-wrap">'
        + '<span class="text-[10px] font-extrabold uppercase tracking-wider" style="color:var(--structure);">' + mealType + '</span>'
        + (slot.cooked_at ? '<span class="mh-badge">✓ Cooked</span>' : '')
        + (match && match.missing === 0 && match.total > 0 ? '<span class="mh-badge">Pantry Ready</span>' : '')
        + '</div>'
        + '<button onclick="' + (rec ? 'openRecipeModal(\'' + rec.id + '\',false,\'' + slot.id + '\')' : 'openSlotPicker(\'' + day + '\',\'' + mealType + '\')') + '" class="text-left text-sm font-bold leading-snug mt-0.5 hover:underline block">' + esc(slot.selected_recipe) + '</button>'
        + '</div>'
        + '<div class="flex items-center gap-1 shrink-0 pt-1">'
        + '<button onclick="stepSlotServings(\'' + day + '\',\'' + mealType + '\',-1)" class="w-7 h-7 rounded-full border bg-white font-bold text-xs flex items-center justify-center" style="border-color:var(--border-subtle);">−</button>'
        + '<span class="w-7 text-center text-xs font-extrabold" title="Servings">' + serves + '</span>'
        + '<button onclick="stepSlotServings(\'' + day + '\',\'' + mealType + '\',1)" class="w-7 h-7 rounded-full border bg-white font-bold text-xs flex items-center justify-center" style="border-color:var(--border-subtle);">+</button>'
        + '</div></div>'
        + '<div class="flex items-center justify-between gap-1.5 flex-wrap">'
        + '<div class="flex items-center gap-1.5 flex-wrap">'
        + '<button onclick="openSlotPicker(\'' + day + '\',\'' + mealType + '\')" class="mh-pill px-2.5 py-0.5 text-[11px]">Swap</button>'
        + (isDinner
          ? '<button onclick="toggleBatchCook(\'' + day + '\')" class="mh-pill px-2.5 py-0.5 text-[11px] ' + (batchActive ? 'is-accent' : '') + '">'
            + (batchActive ? '🔁 Batch ×2 → ' + nextDayShort + ' Lunch' : '🔁 Cook Once, Eat Twice')
            + '</button>'
          : '')
        + '</div>'
        + '<button onclick="clearPlanSlot(\'' + day + '\',\'' + mealType + '\')" class="text-[11px] px-2 py-0.5 rounded-lg" style="color:var(--ink-muted);" title="Clear meal">✕</button>'
        + '</div></div>';
    }).join('');

    return '<div class="mh-card p-4 space-y-2">'
      + '<div class="flex items-start justify-between gap-2 flex-wrap">'
      + '<div class="flex items-center gap-2">'
      + '<h3 class="text-sm font-extrabold" style="color:var(--structure);">' + day + '</h3>'
      + (isToday ? '<span class="mh-badge mh-badge-solid-accent">Today</span>' : '')
      + '</div>'
      + dayHeaderMeta
      + '</div>'
      + '<div>' + slotsHtml + '</div>'
      + '</div>';
  }).join('');

  app.innerHTML = renderPlannedHealthSummaryCard()
    + '<div class="mh-card p-3.5 flex items-center justify-between gap-2">'
    + '<div>'
    + '<h2 class="text-sm font-extrabold">Weekly Meal Plan</h2>'
    + '<p class="text-[11px]" style="color:var(--ink-muted);">' + stats.filled + ' meals · 14-day repeat guardrail' + (stats.batchCount > 0 ? ' · ' + stats.batchCount + ' batch cook' + (stats.batchCount > 1 ? 's' : '') : '') + '</p>'
    + '</div>'
    + '<div class="flex items-center gap-1.5 shrink-0">'
    + (stats.filled > 0 ? '<button onclick="clearEntireWeekPlan()" class="mh-btn-ghost px-2.5 py-2 text-xs">Clear</button>' : '')
    + '<button onclick="autoFillPlan()" class="mh-btn-primary px-3 py-2 text-xs">✨ Auto-Fill</button>'
    + '</div></div>'
    + '<div class="space-y-3">' + dayCards + '</div>'
    + '<button onclick="generateListFromPlan()" class="mh-btn-cta w-full py-3.5 text-sm shadow-sm">🛒 Generate List</button>';
}

/* ==================== SMARTER SLOT PICKER MODAL ==================== */

function openSlotPicker(day, mealType) {
  const hasBreakfast = STATE.recipes.some(r => normTag(r.primary_occasion) === 'breakfast');
  const hasDinner = STATE.recipes.some(r => normTag(r.primary_occasion) === 'dinner');
  let defaultTier1 = 'all';
  if (mealType === 'Breakfast' && hasBreakfast) defaultTier1 = 'breakfast';
  else if (mealType === 'Dinner' && hasDinner) defaultTier1 = 'dinner';

  PLAN_PICKER = {
    day: day,
    mealType: mealType,
    search: '',
    tier1: defaultTier1,
    tier2: '',
    maxPrep: 0,
    dietary: [],
    sortBy: 'pantry'
  };
  renderSlotPickerModal();
}

function setPickerTier1(slug) {
  PLAN_PICKER.tier1 = slug;
  PLAN_PICKER.tier2 = '';
  renderSlotPickerModal();
}

function togglePickerDietary(tag) {
  const norm = normTag(tag);
  const idx = PLAN_PICKER.dietary.indexOf(norm);
  if (idx >= 0) PLAN_PICKER.dietary.splice(idx, 1);
  else PLAN_PICKER.dietary.push(norm);
  renderSlotPickerModal();
}

function getSlotPickerCandidates() {
  const q = normTag(PLAN_PICKER.search);

  const filtered = STATE.recipes.filter(function(r) {
    if (q) {
      const hay = normTag([r.recipe_name, r.key_ingredients, r.category, r.dietary_tags, (r.secondary_tags || []).join(' ')].join(' '));
      if (!hay.includes(q)) return false;
    }
    if (PLAN_PICKER.tier1 !== 'all' && normTag(r.primary_occasion) !== normTag(PLAN_PICKER.tier1)) return false;
    if (PLAN_PICKER.tier2) {
      const secs = (r.secondary_tags || []).map(normTag);
      if (!secs.includes(normTag(PLAN_PICKER.tier2))) return false;
    }
    if (PLAN_PICKER.maxPrep > 0) {
      const mins = Number(r.prep_minutes);
      if (!mins || mins <= 0 || mins > PLAN_PICKER.maxPrep) return false;
    }
    if (PLAN_PICKER.dietary.length > 0) {
      const hay = normTag(r.dietary_tags + ' ' + r.category);
      if (!PLAN_PICKER.dietary.some(d => hay.includes(d))) return false;
    }
    return true;
  });

  return filtered.map(function(r) {
    return {
      recipe: r,
      match: getRecipePantryMatch(r),
      plants: Number(r.plant_points) || analyzeRecipeNutrition(r).total_plant_points,
      daysAgo: getDaysSinceCooked(r)
    };
  }).sort(function(a, b) {
    if (PLAN_PICKER.sortBy === 'pantry') {
      if (a.match.usesExpiring !== b.match.usesExpiring) return a.match.usesExpiring ? -1 : 1;
      if (b.match.pct !== a.match.pct) return b.match.pct - a.match.pct;
      if (a.match.missing !== b.match.missing) return a.match.missing - b.match.missing;
      return b.plants - a.plants;
    }
    if (PLAN_PICKER.sortBy === 'plants') return b.plants - a.plants;
    return String(a.recipe.recipe_name || '').localeCompare(String(b.recipe.recipe_name || ''));
  });
}

function renderSlotPickerModal() {
  const primaries = STATE.filters.filter(f => f.filter_type === 'primary');
  const tier1Pills = '<button onclick="setPickerTier1(\'all\')" class="mh-pill px-3 py-1 text-[11px] ' + (PLAN_PICKER.tier1 === 'all' ? 'is-active' : '') + '">All</button>'
    + primaries.map(f =>
      '<button onclick="setPickerTier1(\'' + esc(f.slug) + '\')" class="mh-pill px-3 py-1 text-[11px] ' + (PLAN_PICKER.tier1 === f.slug ? 'is-active' : '') + '">' + esc(f.filter_label) + '</button>'
    ).join('');

  const tier2Subs = PLAN_PICKER.tier1 !== 'all'
    ? STATE.filters.filter(f => f.filter_type === 'secondary' && normTag(f.parent_category) === normTag(PLAN_PICKER.tier1))
    : [];
  const tier2Pills = tier2Subs.map(f =>
    '<button onclick="PLAN_PICKER.tier2=(PLAN_PICKER.tier2===\'' + esc(f.slug) + '\'?\'\':\'' + esc(f.slug) + '\');renderSlotPickerModal()" class="mh-pill px-2.5 py-0.5 text-[11px] ' + (PLAN_PICKER.tier2 === f.slug ? 'is-accent' : '') + '">' + esc(f.filter_label) + '</button>'
  ).join('');

  const timePills = [
    { val: 0, lbl: 'Any Time' },
    { val: 20, lbl: '≤ 20m' },
    { val: 30, lbl: '≤ 30m' }
  ].map(t =>
    '<button onclick="PLAN_PICKER.maxPrep=' + t.val + ';renderSlotPickerModal()" class="mh-pill px-2.5 py-0.5 text-[11px] ' + (PLAN_PICKER.maxPrep === t.val ? 'is-active' : '') + '">' + t.lbl + '</button>'
  ).join('');

  const dietPills = PLAN_DIETARY_PILLS.map(d =>
    '<button onclick="togglePickerDietary(\'' + esc(d) + '\')" class="mh-pill px-2.5 py-0.5 text-[11px] ' + (PLAN_PICKER.dietary.includes(normTag(d)) ? 'is-accent' : '') + '">' + d + '</button>'
  ).join('');

  const candidates = getSlotPickerCandidates();

  const listHtml = candidates.length === 0
    ? '<div class="p-6 text-center text-xs space-y-2 rounded-2xl border" style="background:var(--bg-canvas); border-color:var(--border-subtle); color:var(--ink-muted);">'
      + '<p class="font-bold" style="color:var(--ink-primary);">No recipes match these filters</p>'
      + '<button onclick="PLAN_PICKER.search=\'\';PLAN_PICKER.tier1=\'all\';PLAN_PICKER.tier2=\'\';PLAN_PICKER.maxPrep=0;PLAN_PICKER.dietary=[];renderSlotPickerModal()" class="mh-btn-ghost px-3 py-1.5 text-xs">Clear Picker Filters</button></div>'
    : '<div class="space-y-2 max-h-[48vh] overflow-y-auto pr-0.5">' + candidates.map(function(c) {
        const r = c.recipe;
        const m = c.match;
        const missingBadge = m.missing === 0 && m.total > 0
          ? '<span class="mh-badge">Ready · 0 missing</span>'
          : '<span class="mh-badge mh-badge-muted">Missing ' + m.missing + ' ' + (m.missing === 1 ? 'item' : 'items') + '</span>';
        const recentBadge = (c.daysAgo !== null && c.daysAgo < 14)
          ? '<span class="mh-badge mh-badge-accent">Cooked ' + c.daysAgo + 'd ago</span>'
          : '';

        return '<button type="button" onclick="pickRecipeForSlot(\'' + r.id + '\')" class="w-full text-left p-3 rounded-xl border bg-white hover:border-emerald-900 active:scale-[0.99] transition flex items-start gap-3" style="border-color:var(--border-subtle);">'
          + (r.image_url
            ? '<img src="' + esc(r.image_url) + '" alt="" class="w-16 h-12 rounded-lg object-cover shrink-0" />'
            : '<div class="w-16 h-12 rounded-lg flex items-center justify-center text-lg shrink-0" style="background:var(--structure-soft);">🥗</div>')
          + '<div class="min-w-0 flex-1 space-y-1">'
          + '<p class="text-xs font-extrabold leading-snug line-clamp-1" style="color:var(--ink-primary);">' + esc(r.recipe_name) + '</p>'
          + '<div class="flex flex-wrap gap-1">'
          + (m.usesExpiring ? '<span class="mh-badge mh-badge-solid-accent">Uses Expiring</span>' : '')
          + missingBadge
          + '<span class="mh-badge">🌱 ' + c.plants + ' pts</span>'
          + (r.prep_cook_time ? '<span class="mh-badge mh-badge-muted">⏱ ' + esc(r.prep_cook_time) + '</span>' : '')
          + recentBadge
          + '</div></div></button>';
      }).join('') + '</div>';

  const html = '<div class="space-y-3">'
    + '<input type="search" value="' + esc(PLAN_PICKER.search) + '" oninput="PLAN_PICKER.search=this.value;renderSlotPickerModal()" placeholder="Search recipes or ingredients..." class="mh-input w-full px-3 py-2 text-xs" />'
    + '<div class="flex items-center justify-between gap-2 text-[11px]">'
    + '<span class="font-bold" style="color:var(--ink-muted);">' + candidates.length + ' recipes</span>'
    + '<div class="flex items-center gap-1">'
    + '<span style="color:var(--ink-muted);">Sort:</span>'
    + '<select onchange="PLAN_PICKER.sortBy=this.value;renderSlotPickerModal()" class="mh-input px-2 py-1 text-[11px] font-semibold">'
    + '<option value="pantry"' + (PLAN_PICKER.sortBy === 'pantry' ? ' selected' : '') + '>Most Pantry Matched</option>'
    + '<option value="plants"' + (PLAN_PICKER.sortBy === 'plants' ? ' selected' : '') + '>Most Plant Points</option>'
    + '<option value="az"' + (PLAN_PICKER.sortBy === 'az' ? ' selected' : '') + '>A–Z</option>'
    + '</select></div></div>'
    + '<div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">' + tier1Pills + '</div>'
    + (tier2Pills ? '<div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">' + tier2Pills + '</div>' : '')
    + '<div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">' + timePills + '<span class="opacity-30">|</span>' + dietPills + '</div>'
    + listHtml
    + '</div>';

  openModal('Pick ' + PLAN_PICKER.day + ' · ' + PLAN_PICKER.mealType, html);
}

/* ==================== SLOT MUTATIONS & BATCH-COOK LINKING ==================== */

async function upsertPlanSlotRecord(day, mealType, fields) {
  const defServes = Number(SETTINGS && SETTINGS.default_servings) || 4;
  const existing = getPlanSlot(day, mealType);
  const sortOrder = DAYS_OF_WEEK.indexOf(day) * 10 + Math.max(0, PLAN_SLOTS.indexOf(mealType));

  if (existing && existing.id) {
    const { data, error } = await sb.from('weekly_plan').update(fields).eq('id', existing.id).select().single();
    if (error) throw error;
    Object.assign(existing, data);
    return existing;
  } else {
    const insertRow = Object.assign({
      household_id: HOUSEHOLD.id,
      day: day,
      meal_type: mealType,
      selected_recipe: '',
      servings_needed: defServes,
      notes: '',
      sort_order: sortOrder,
      is_batch_cook: false,
      is_leftovers: false,
      linked_from_plan_id: null
    }, fields);
    const { data, error } = await sb.from('weekly_plan').insert(insertRow).select().single();
    if (error) throw error;
    STATE.weeklyPlan.push(data);
    return data;
  }
}

async function pickRecipeForSlot(recipeId) {
  const rec = STATE.recipes.find(r => r.id === recipeId);
  if (!rec) return;
  const day = PLAN_PICKER.day;
  const mealType = PLAN_PICKER.mealType;
  const existing = getPlanSlot(day, mealType);
  const defServes = Number(SETTINGS && SETTINGS.default_servings) || 4;

  try {
    const saved = await upsertPlanSlotRecord(day, mealType, {
      selected_recipe: rec.recipe_name,
      recipe_id: rec.id,
      servings_needed: (existing && Number(existing.servings_needed)) || defServes,
      is_leftovers: false,
      linked_from_plan_id: null,
      cooked_at: null
    });

    if (mealType === 'Dinner' && saved.is_batch_cook) {
      await syncLinkedLeftoversLunch(saved);
    }

    closeModal();
    renderApp();
    showToast('Planned ' + rec.recipe_name + ' for ' + day + ' ' + mealType + ' ✓');
  } catch (err) {
    showToast('Plan Error: ' + err.message, 'error');
  }
}

async function syncLinkedLeftoversLunch(dinnerSlot) {
  const nextDay = getNextPlanDay(dinnerSlot.day);
  await upsertPlanSlotRecord(nextDay, 'Lunch', {
    selected_recipe: dinnerSlot.selected_recipe,
    recipe_id: dinnerSlot.recipe_id || null,
    servings_needed: Number(dinnerSlot.servings_needed) || 4,
    is_batch_cook: false,
    is_leftovers: true,
    linked_from_plan_id: dinnerSlot.id,
    cooked_at: null
  });
}

async function toggleBatchCook(day) {
  const dinner = getPlanSlot(day, 'Dinner');
  if (!dinner || !dinner.selected_recipe) return;

  const nextVal = !dinner.is_batch_cook;
  try {
    await upsertPlanSlotRecord(day, 'Dinner', { is_batch_cook: nextVal });

    if (nextVal) {
      await syncLinkedLeftoversLunch(dinner);
      showToast('Batch Cook ON — doubled for Shop & linked to ' + getNextPlanDay(day) + ' Lunch 🔁', 'accent');
    } else {
      const linked = STATE.weeklyPlan.find(p => p.linked_from_plan_id === dinner.id);
      if (linked) {
        await sb.from('weekly_plan').delete().eq('id', linked.id);
        STATE.weeklyPlan = STATE.weeklyPlan.filter(p => p.id !== linked.id);
      }
      showToast('Batch Cook turned off');
    }
    renderApp();
  } catch (err) {
    showToast('Batch Toggle Error: ' + err.message, 'error');
  }
}

async function stepSlotServings(day, mealType, delta) {
  const slot = getPlanSlot(day, mealType);
  if (!slot) return;
  const next = Math.max(1, Math.min(16, (Number(slot.servings_needed) || 4) + delta));
  try {
    const saved = await upsertPlanSlotRecord(day, mealType, { servings_needed: next });
    if (mealType === 'Dinner' && saved.is_batch_cook) {
      await syncLinkedLeftoversLunch(saved);
    }
    renderApp();
  } catch (err) {
    showToast('Serving Update Error: ' + err.message, 'error');
  }
}

async function clearPlanSlot(day, mealType) {
  const slot = getPlanSlot(day, mealType);
  if (!slot) return;
  try {
    if (slot.is_leftovers && slot.linked_from_plan_id) {
      const parent = STATE.weeklyPlan.find(p => p.id === slot.linked_from_plan_id);
      if (parent) {
        await sb.from('weekly_plan').update({ is_batch_cook: false }).eq('id', parent.id);
        parent.is_batch_cook = false;
      }
    }

    if (slot.is_batch_cook) {
      const child = STATE.weeklyPlan.find(p => p.linked_from_plan_id === slot.id);
      if (child) {
        await sb.from('weekly_plan').delete().eq('id', child.id);
        STATE.weeklyPlan = STATE.weeklyPlan.filter(p => p.id !== child.id);
      }
    }

    await sb.from('weekly_plan').delete().eq('id', slot.id);
    STATE.weeklyPlan = STATE.weeklyPlan.filter(p => p.id !== slot.id);
    renderApp();
  } catch (err) {
    showToast('Clear Error: ' + err.message, 'error');
  }
}

async function clearEntireWeekPlan() {
  if (!confirm('Clear all meals from this week\'s plan?')) return;
  await sb.from('weekly_plan').delete().eq('household_id', HOUSEHOLD.id);
  STATE.weeklyPlan = [];
  renderApp();
  showToast('Weekly plan cleared ✓');
}

/* ==================== 1-CLICK AUTO-FILL (14-DAY GUARDRAIL) ==================== */

async function autoFillPlan() {
  const cutoff = Date.now() - 14 * 86400000;
  const alreadyPlanned = new Set(STATE.weeklyPlan.map(p => normTag(p.selected_recipe)).filter(Boolean));
  const defServes = Number(SETTINGS && SETTINGS.default_servings) || 4;

  let pool = STATE.recipes.filter(function(r) {
    const occ = normTag(r.primary_occasion || 'dinner');
    const isMain = occ === 'dinner' || occ === 'lunch' || occ === '';
    const notRecent = !r.last_cooked_at || new Date(r.last_cooked_at).getTime() < cutoff;
    return isMain && notRecent && !alreadyPlanned.has(normTag(r.recipe_name));
  });

  if (pool.length === 0) {
    pool = STATE.recipes.filter(r => !alreadyPlanned.has(normTag(r.recipe_name)));
  }

  const scored = pool.map(function(r) {
    const m = getRecipePantryMatch(r);
    const pts = Number(r.plant_points) || analyzeRecipeNutrition(r).total_plant_points;
    return {
      recipe: r,
      score: (m.usesExpiring ? 50 : 0) + m.pct + (pts * 2)
    };
  }).sort((a, b) => b.score - a.score);

  let idx = 0;
  let filledCount = 0;
  startLoading('Auto-filling empty dinners (14-day rotation)...', 40, true);
  try {
    for (let i = 0; i < DAYS_OF_WEEK.length; i++) {
      const day = DAYS_OF_WEEK[i];
      const existing = getPlanSlot(day, 'Dinner');
      if ((!existing || !existing.selected_recipe) && scored[idx]) {
        const rec = scored[idx].recipe;
        await upsertPlanSlotRecord(day, 'Dinner', {
          selected_recipe: rec.recipe_name,
          recipe_id: rec.id,
          servings_needed: defServes,
          is_batch_cook: false,
          is_leftovers: false,
          linked_from_plan_id: null,
          cooked_at: null
        });
        idx++;
        filledCount++;
      }
    }
    renderApp();
    showToast(filledCount > 0 ? ('Auto-filled ' + filledCount + ' dinners (skipping last 14 days) ✓') : 'All dinner slots are already filled!', 'accent');
  } catch (err) {
    showToast('Auto-Fill Error: ' + err.message, 'error');
  } finally {
    stopLoading();
  }
}

/* ==================== CONSOLIDATED SHOPPING LIST GENERATOR ==================== */

function guessGroceryAisle(name) {
  const low = normTag(name);
  if (/(apple|banana|berry|tomato|capsicum|onion|garlic|ginger|carrot|broccoli|broccolini|spinach|kale|rocket|lettuce|zucchini|eggplant|pumpkin|potato|mushroom|celery|leek|avocado|lemon|lime|herb|basil|coriander|parsley|mint|chilli|cucumber|cabbage|bok choy|corn|bean|pea|pear|mango|orange)/.test(low) && !/(tin|can|paste|powder|dried|flake|sauce)/.test(low)) {
    return 'Produce';
  }
  if (/(chicken|beef|pork|lamb|mince|steak|salmon|fish|prawn|bacon|sausage|egg|milk|cream|yoghurt|yogurt|butter|cheese|halloumi|parmesan|mozzarella|feta|tofu|tempeh|kefir|kimchi|sauerkraut|miso)/.test(low)) {
    return 'Fridge & Meat';
  }
  if (/(bread|sourdough|bagel|wrap|tortilla|pita|bun|roll|naan|flatbread|croissant)/.test(low)) {
    return 'Bakery';
  }
  if (/(cumin|paprika|turmeric|garam masala|curry powder|cinnamon|nutmeg|oregano|thyme|rosemary|cayenne|cardamom|clove|sumac|zaatar|chilli flake|peppercorn|bay leaf|dried)/.test(low)) {
    return 'Spices & Herbs';
  }
  return 'Pantry';
}

function parsePlanIngredientLine(line) {
  const clean = String(line || '').replace(/^[-•]\s*/, '').replace(/\([^)]*\)/g, '').trim();
  const m = clean.match(/^(\d+(?:\.\d+)?)\s*(g|kg|ml|l|tbsp|tsp|cup|cups|clove|cloves|can|cans|tin|tins|bunch|bunches|pack|packs|slice|slices|jar|jars)?\b\s*(.*)$/i);
  if (!m) {
    const nm = clean.split(',')[0].trim();
    return { qty: null, unit: '', name: nm, keyName: normTag(nm) };
  }
  let qty = parseFloat(m[1]);
  let unit = (m[2] || '').toLowerCase();
  const nm = (m[3] || '').split(',')[0].trim();

  if (unit === 'kg') { qty *= 1000; unit = 'g'; }
  else if (unit === 'l') { qty *= 1000; unit = 'ml'; }
  else if (unit.endsWith('es') && unit !== 'slices') unit = unit.slice(0, -2);
  else if (unit.endsWith('s')) unit = unit.slice(0, -1);

  return { qty: qty, unit: unit, name: nm, keyName: normTag(nm).replace(/s$/, '') };
}

async function generateListFromPlan() {
  const activeSlots = STATE.weeklyPlan.filter(p => p.selected_recipe && !p.is_leftovers);
  if (activeSlots.length === 0) {
    showToast('Add at least one meal to your Plan first.', 'error');
    return;
  }

  startLoading('Consolidating meals & subtracting Pantry stock...', 45, true);
  try {
    const defServes = Number(SETTINGS && SETTINGS.default_servings) || 4;
    const inStock = STATE.inventory
      .filter(i => i.status !== 'Low / Out')
      .map(i => normTag(i.item))
      .filter(s => s.length > 2);

    const merged = {};
    const order = [];

    activeSlots.forEach(function(slot) {
      const rec = getRecipeForSlot(slot);
      if (!rec) return;

      const baseServes = Math.max(1, Number(rec.base_servings) || 4);
      const batchMult = slot.is_batch_cook ? 2 : 1;
      const neededServes = (Number(slot.servings_needed) || defServes) * batchMult;
      const ratio = neededServes / baseServes;
      const dayLabel = slot.day.slice(0, 3) + (slot.is_batch_cook ? ' (×2)' : '');

      String(rec.full_ingredients || '').split(/\n|;/).map(s => s.trim()).filter(Boolean).forEach(function(rawLine) {
        const low = rawLine.toLowerCase();
        if (/^(salt|pepper|salt & pepper|salt and pepper|water|ice)\b/.test(low)) return;

        const scaled = typeof scaleIngredientLine === 'function' ? scaleIngredientLine(rawLine, ratio) : rawLine;
        const parsed = parsePlanIngredientLine(scaled);
        if (!parsed.keyName) return;

        const haveInPantry = inStock.some(st => parsed.keyName === st || parsed.keyName.includes(st) || st.includes(parsed.keyName));
        if (haveInPantry) return;

        const key = parsed.keyName + '|' + parsed.unit;
        if (!merged[key]) {
          merged[key] = {
            qty: parsed.qty,
            unit: parsed.unit,
            name: parsed.name || parsed.keyName,
            aisle: guessGroceryAisle(parsed.name || parsed.keyName),
            days: [dayLabel]
          };
          order.push(key);
        } else {
          if (merged[key].qty !== null && parsed.qty !== null) merged[key].qty += parsed.qty;
          if (!merged[key].days.includes(dayLabel)) merged[key].days.push(dayLabel);
        }
      });
    });

    const oldPlanIds = STATE.shoppingList
      .filter(s => s.item_type !== 'household' && s.quantity_needed !== 'Extra' && s.quantity_needed !== 'Essential')
      .map(s => s.id);
    if (oldPlanIds.length > 0) {
      await sb.from('shopping_list').delete().in('id', oldPlanIds);
    }

    const rowsToInsert = order.map(function(key) {
      const e = merged[key];
      let qtyVal = e.qty !== null ? Math.ceil(e.qty) : null;
      let unitOut = e.unit;
      let label = e.name;

      if (qtyVal !== null) {
        if (unitOut === 'g' && qtyVal >= 1000) {
          label = (Math.round((qtyVal / 1000) * 10) / 10) + ' kg ' + e.name;
        } else if (unitOut === 'ml' && qtyVal >= 1000) {
          label = (Math.round((qtyVal / 1000) * 10) / 10) + ' L ' + e.name;
        } else if (unitOut) {
          label = qtyVal + ' ' + unitOut + ' ' + e.name;
        } else {
          label = qtyVal + ' ' + e.name;
        }
      }

      return {
        household_id: HOUSEHOLD.id,
        aisle: e.aisle,
        item: label,
        quantity_needed: e.days.join(', '),
        quantity_value: qtyVal,
        quantity_unit: unitOut,
        checked: false,
        item_type: 'food',
        source: 'kitchen'
      };
    });

    if (rowsToInsert.length > 0) {
      const { error } = await sb.from('shopping_list').insert(rowsToInsert);
      if (error) throw error;
    }

    await loadAll();
    setTab('shop');
    showToast('Generated ' + rowsToInsert.length + ' items (Pantry stock subtracted) ✓', 'accent');
  } catch (err) {
    showToast('List Error: ' + err.message, 'error');
  } finally {
    stopLoading();
  }
}
