/* ============================================================
   myhome-kitchen — Plan-Driven Weekly Health & Settings Drawer
   ============================================================ */

const RAINBOW_GROUPS = [
  { name: 'Red',           hex: '#DC2626' },
  { name: 'Orange/Yellow', hex: '#D97706' },
  { name: 'Green',         hex: '#16A34A' },
  { name: 'Blue/Purple',   hex: '#7C3AED' },
  { name: 'White/Brown',   hex: '#8C6239' }
];

const OVERRIDE_CATEGORIES = [
  { key: 'eggs',    label: 'Eggs' },
  { key: 'meat',    label: 'Meat & Poultry' },
  { key: 'dairy',   label: 'Dairy & Cheese' },
  { key: 'produce', label: 'Fruit & Veg' },
  { key: 'pantry',  label: 'Oils & Pantry' }
];

function hsEscJs(str) {
  return String(str || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');
}

/* ==================== PLAN-DRIVEN WEEKLY HEALTH ANALYTICS ==================== */

function getPlannedWeeklyHealthStats() {
  const dedupPlants = {};
  const rainbowSet = new Set();
  const activeDays = new Set();
  const slotsOrder = ['Breakfast', 'Lunch', 'Dinner'];

  let totalBiome = 0;
  let totalKcal = 0, totalKj = 0, totalFibre = 0, totalProtein = 0, totalOmega3 = 0, wholeSum = 0;
  let mealCount = 0;
  const proteinCounts = { plant: 0, poultry_seafood: 0, red_meat: 0 };
  const dayBreakdown = [];

  DAYS_OF_WEEK.forEach(function(day) {
    const dayPlants = {};
    let dayMeals = 0;
    let dayBiome = 0;
    let dayFibre = 0;

    slotsOrder.forEach(function(mt) {
      const slot = STATE.weeklyPlan.find(function(p) {
        return p.day === day && (p.meal_type || 'Dinner') === mt;
      });
      if (!slot || !slot.selected_recipe) return;

      const rec = (slot.recipe_id ? STATE.recipes.find(r => r.id === slot.recipe_id) : null)
        || STATE.recipes.find(r => r.recipe_name === slot.selected_recipe);
      if (!rec) return;

      activeDays.add(day);
      mealCount++;
      dayMeals++;

      const nutr = analyzeRecipeNutrition(rec);

      (nutr.plant_entries || []).forEach(function(p) {
        const k = normTag(p.name);
        if (!k) return;
        const pts = Number(p.awarded_points) || 0;
        const grams = Number(p.grams_per_serve) || 0;
        const upgraded = Number(p.base_points) === 0.25 && pts >= 1;

        if (!dedupPlants[k] || pts > dedupPlants[k].points) {
          dedupPlants[k] = { name: p.name, points: pts, grams: grams, upgraded: upgraded };
        }
        if (!dayPlants[k] || pts > dayPlants[k]) {
          dayPlants[k] = pts;
        }
      });

      const b = Number(nutr.biome_boosts) || 0;
      const f = Number(nutr.fibre_g) || 0;
      totalBiome += b;
      dayBiome += b;
      totalFibre += f;
      dayFibre += f;
      totalKcal += Number(nutr.energy_kcal) || 0;
      totalKj += Number(nutr.energy_kj) || 0;
      totalProtein += Number(nutr.protein_g) || 0;
      totalOmega3 += Number(nutr.omega3_hits) || 0;
      wholeSum += Number(nutr.whole_food_pct) || 100;
      (nutr.rainbow_colours || []).forEach(c => rainbowSet.add(c));

      if (proteinCounts[nutr.protein_source] !== undefined) {
        proteinCounts[nutr.protein_source] += 1;
      }
    });

    const dayPlantPts = Math.round(Object.values(dayPlants).reduce((s, v) => s + v, 0) * 10) / 10;
    dayBreakdown.push({
      day: day,
      meals: dayMeals,
      plantPoints: dayPlantPts,
      biome: Math.round(dayBiome * 10) / 10,
      fibre: Math.round(dayFibre * 10) / 10
    });
  });

  const plantList = Object.values(dedupPlants).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
  const weeklyPlants = Math.round(plantList.reduce((s, p) => s + p.points, 0) * 10) / 10;
  const plannedDayCount = activeDays.size;
  const dayDiv = Math.max(1, plannedDayCount);

  return {
    weeklyPlants: weeklyPlants,
    plantList: plantList,
    totalBiome: Math.round(totalBiome * 10) / 10,
    avgDailyBiome: plannedDayCount ? Math.round((totalBiome / dayDiv) * 10) / 10 : 0,
    rainbowColours: Array.from(rainbowSet),
    avgWholeFoodPct: mealCount ? Math.round(wholeSum / mealCount) : 0,
    totalOmega3: Math.round(totalOmega3 * 10) / 10,
    proteinCounts: proteinCounts,
    mealCount: mealCount,
    plannedDayCount: plannedDayCount,
    dailyAvgKcal: plannedDayCount ? Math.round(totalKcal / dayDiv) : 0,
    dailyAvgKj: plannedDayCount ? Math.round(totalKj / dayDiv) : 0,
    dailyAvgFibre: plannedDayCount ? Math.round((totalFibre / dayDiv) * 10) / 10 : 0,
    dailyAvgProtein: plannedDayCount ? Math.round(totalProtein / dayDiv) : 0,
    dayBreakdown: dayBreakdown
  };
}

function buildRingSvg(value, target, colourHex, size) {
  const s = size || 64;
  const r = 26;
  const circ = 2 * Math.PI * r;
  const pct = Math.min(1, Math.max(0, value / Math.max(1, target)));
  const offset = (circ * (1 - pct)).toFixed(2);
  return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 64 64" class="-rotate-90 mx-auto">'
    + '<circle cx="32" cy="32" r="' + r + '" stroke="#E2E8E4" stroke-width="6" fill="none" />'
    + '<circle cx="32" cy="32" r="' + r + '" stroke="' + colourHex + '" stroke-width="6" fill="none" stroke-linecap="round" stroke-dasharray="' + circ.toFixed(2) + '" stroke-dashoffset="' + offset + '" />'
    + '</svg>';
}

function buildBarHtml(label, value, target, unit, colourHex) {
  const pct = Math.min(100, Math.round((value / Math.max(1, target)) * 100));
  return '<div class="space-y-1">'
    + '<div class="flex items-center justify-between text-[11px]">'
    + '<span class="font-semibold" style="color:var(--ink-primary);">' + esc(label) + '</span>'
    + '<span class="font-bold" style="color:var(--ink-muted);">' + value + unit + ' / ' + target + unit + '</span></div>'
    + '<div class="w-full h-2 rounded-full overflow-hidden" style="background:var(--bg-canvas); border:1px solid var(--border-subtle);">'
    + '<div class="h-full rounded-full transition-all" style="width:' + pct + '%; background:' + colourHex + ';"></div></div></div>';
}

/* ==================== 1. PLANNED WEEKLY HEALTH DRAWER (OPENED FROM PLAN TAB) ==================== */

function openPlannedHealthDrawer() {
  const h = getPlannedWeeklyHealthStats();
  const s = SETTINGS || {};
  const plantTarget = Number(s.target_plant_points) || 30;
  const biomeTarget = Number(s.target_biome_boosts) || 2;
  const fibreTarget = Number(s.target_fibre_g) || 30;
  const proteinTarget = Number(s.target_protein_g) || 64;
  const energyKjTarget = Number(s.target_energy_kj) || 8700;
  const energyKcalTarget = Number(s.target_energy_kcal) || 2080;
  const wholeTarget = Number(s.target_whole_food_pct) || 80;
  const showCals = s.show_calorie_predictions !== false;

  // 1. Goal-Gradient Circular Rings
  const ringsCard = '<div class="grid grid-cols-2 gap-3">'
    + '<div class="mh-card p-3.5 text-center space-y-1.5">'
    + '<div class="relative inline-flex items-center justify-center">'
    + buildRingSvg(h.weeklyPlants, plantTarget, '#1B4332', 74)
    + '<span class="absolute text-sm font-extrabold" style="color:var(--structure);">' + h.weeklyPlants + '</span></div>'
    + '<p class="text-xs font-extrabold">Planned Plant Points</p>'
    + '<p class="text-[11px]" style="color:var(--ink-muted);">Target: ' + plantTarget + '+ unique/week</p></div>'

    + '<div class="mh-card p-3.5 text-center space-y-1.5">'
    + '<div class="relative inline-flex items-center justify-center">'
    + buildRingSvg(h.avgDailyBiome, biomeTarget, '#E07A5F', 74)
    + '<span class="absolute text-sm font-extrabold" style="color:var(--accent-cta);">' + h.avgDailyBiome + '</span></div>'
    + '<p class="text-xs font-extrabold">Avg Daily Biome Boosts</p>'
    + '<p class="text-[11px]" style="color:var(--ink-muted);">' + h.totalBiome + ' total planned · ' + biomeTarget + '/day goal</p></div></div>';

  // 2. NHMRC Australian Baselines (Based on Planned Days)
  const nhmrcCard = '<div class="mh-card p-4 space-y-3">'
    + '<div class="flex items-center justify-between">'
    + '<p class="text-xs font-extrabold uppercase tracking-wider" style="color:var(--structure);">Planned Daily Averages (NHMRC)</p>'
    + '<span class="mh-badge mh-badge-muted">' + esc(s.health_preset || 'Australian Adult') + '</span></div>'
    + buildBarHtml('Daily Fibre Floor', h.dailyAvgFibre, fibreTarget, 'g', '#1B4332')
    + buildBarHtml('Daily Protein Floor', h.dailyAvgProtein, proteinTarget, 'g', '#2D6A4F')
    + (showCals
      ? buildBarHtml('Predicted Energy (kJ)', h.dailyAvgKj, energyKjTarget, ' kJ', '#E07A5F')
        + '<p class="text-[11px]" style="color:var(--ink-muted);">≈ ' + h.dailyAvgKcal + ' kcal / ' + energyKcalTarget + ' kcal across ' + h.plannedDayCount + ' planned ' + (h.plannedDayCount === 1 ? 'day' : 'days') + ' (' + h.mealCount + ' meals)</p>'
      : '<p class="text-[11px]" style="color:var(--ink-muted);">Calorie/kJ predictions hidden (toggle in Settings).</p>')
    + '</div>';

  // 3. NOVA Whole vs. Processed Ratio + Omega-3
  const wholePct = h.mealCount ? h.avgWholeFoodPct : 0;
  const procPct = h.mealCount ? Math.max(0, 100 - wholePct) : 0;
  const novaCard = '<div class="mh-card p-4 space-y-3">'
    + '<div class="flex items-center justify-between">'
    + '<p class="text-xs font-extrabold uppercase tracking-wider" style="color:var(--structure);">Whole vs. Processed (NOVA)</p>'
    + '<span class="mh-badge">' + (h.mealCount ? wholePct + '% Whole' : 'Plan meals first') + '</span></div>'
    + '<div class="w-full h-3 rounded-full overflow-hidden flex" style="background:var(--bg-canvas); border:1px solid var(--border-subtle);">'
    + '<div style="width:' + wholePct + '%; background:var(--structure);"></div>'
    + '<div style="width:' + procPct + '%; background:var(--accent-cta);"></div></div>'
    + '<div class="flex items-center justify-between text-[11px]" style="color:var(--ink-muted);">'
    + '<span>NOVA 1–3 Whole: <strong>' + wholePct + '%</strong> (target ' + wholeTarget + '%)</span>'
    + '<span>NOVA 4: <strong>' + procPct + '%</strong></span></div>'
    + '<div class="pt-2 border-t flex items-center justify-between text-xs" style="border-color:var(--border-subtle);">'
    + '<span class="font-bold">🐟 Planned Omega-3 Hits (Week)</span>'
    + '<span class="mh-badge mh-badge-accent">' + h.totalOmega3 + ' servings</span></div></div>';

  // 4. Rainbow Coverage Wheel
  const rainbowCard = '<div class="mh-card p-4 space-y-3">'
    + '<div class="flex items-center justify-between">'
    + '<p class="text-xs font-extrabold uppercase tracking-wider" style="color:var(--structure);">Planned Rainbow Coverage</p>'
    + '<span class="mh-badge">' + h.rainbowColours.length + ' / 5 colours</span></div>'
    + '<div class="grid grid-cols-5 gap-1.5 text-center">'
    + RAINBOW_GROUPS.map(function(g) {
      const hit = h.rainbowColours.includes(g.name);
      return '<div class="p-2 rounded-xl border space-y-1 ' + (hit ? 'bg-white' : 'opacity-45') + '" style="border-color:' + (hit ? g.hex : 'var(--border-subtle)') + ';">'
        + '<div class="w-5 h-5 rounded-full mx-auto flex items-center justify-center text-[10px] text-white font-bold" style="background:' + g.hex + ';">' + (hit ? '✓' : '') + '</div>'
        + '<p class="text-[9px] font-bold leading-tight">' + esc(g.name.replace('/', ' / ')) + '</p></div>';
    }).join('') + '</div></div>';

  // 5. Protein Source Split
  const pTot = h.proteinCounts.plant + h.proteinCounts.poultry_seafood + h.proteinCounts.red_meat;
  const pPlantPct = pTot ? Math.round((h.proteinCounts.plant / pTot) * 100) : 0;
  const pPoulPct = pTot ? Math.round((h.proteinCounts.poultry_seafood / pTot) * 100) : 0;
  const pRedPct = pTot ? Math.max(0, 100 - pPlantPct - pPoulPct) : 0;

  const proteinCard = '<div class="mh-card p-4 space-y-2.5">'
    + '<div class="flex items-center justify-between">'
    + '<p class="text-xs font-extrabold uppercase tracking-wider" style="color:var(--structure);">Planned Protein Split</p>'
    + '<span class="text-[11px]" style="color:var(--ink-muted);">' + pTot + ' meals</span></div>'
    + (pTot > 0
      ? '<div class="w-full h-3 rounded-full overflow-hidden flex" style="background:var(--bg-canvas);">'
        + '<div style="width:' + pPlantPct + '%; background:#1B4332;"></div>'
        + '<div style="width:' + pPoulPct + '%; background:#2A9D8F;"></div>'
        + '<div style="width:' + pRedPct + '%; background:#E07A5F;"></div></div>'
        + '<div class="flex justify-between text-[11px]" style="color:var(--ink-muted);">'
        + '<span>🌱 Plant ' + pPlantPct + '%</span>'
        + '<span>🐟 Poultry/Fish ' + pPoulPct + '%</span>'
        + '<span>🥩 Red Meat ' + pRedPct + '%</span></div>'
      : '<p class="text-xs" style="color:var(--ink-muted);">Add meals to your Weekly Plan to see your protein mix.</p>')
    + '</div>';

  // 6. Deduplicated Planned Plant Cloud
  const cloudCard = '<div class="mh-card p-4 space-y-2.5">'
    + '<div class="flex items-center justify-between">'
    + '<p class="text-xs font-extrabold uppercase tracking-wider" style="color:var(--structure);">Planned Plant Cloud (' + h.plantList.length + ' unique)</p>'
    + '<span class="text-[10px]" style="color:var(--ink-muted);">0.25 → 1.0 at ≥10g</span></div>'
    + (h.plantList.length > 0
      ? '<div class="flex flex-wrap gap-1.5">' + h.plantList.map(function(p) {
        const cls = p.points >= 1 ? 'mh-badge' : 'mh-badge mh-badge-muted';
        return '<span class="' + cls + '">' + esc(p.name) + ' · ' + p.points + (p.upgraded ? ' ↑' : '') + '</span>';
      }).join('') + '</div>'
      : '<p class="text-xs" style="color:var(--ink-muted);">Add recipes to your Weekly Plan to build your weekly plant cloud.</p>')
    + '</div>';

  // 7. Day-by-Day Planned Summary
  const dayTable = '<div class="mh-card p-4 space-y-2">'
    + '<p class="text-xs font-extrabold uppercase tracking-wider" style="color:var(--structure);">Day-by-Day Plan Balance</p>'
    + '<div class="divide-y" style="border-color:var(--border-subtle);">'
    + h.dayBreakdown.map(function(d) {
      return '<div class="py-1.5 flex items-center justify-between text-xs">'
        + '<span class="font-bold w-24">' + d.day + '</span>'
        + (d.meals > 0
          ? '<div class="flex items-center gap-1.5">'
            + '<span class="mh-badge">🌱 ' + d.plantPoints + ' pts</span>'
            + '<span class="mh-badge mh-badge-muted">' + d.fibre + 'g fibre</span>'
            + (d.biome > 0 ? '<span class="mh-badge mh-badge-accent">🦠 ' + d.biome + '</span>' : '')
            + '</div>'
          : '<span class="text-[11px]" style="color:var(--ink-muted);">Unplanned</span>')
        + '</div>';
    }).join('') + '</div></div>';

  openDrawer('Planned Weekly Health', ringsCard + nhmrcCard + novaCard + rainbowCard + proteinCard + cloudCard + dayTable);
}

// Keep alias safe if referenced anywhere
function openHealthDrawer() {
  openPlannedHealthDrawer();
}

/* ==================== 2. FULL SETTINGS & PREFERENCES DRAWER ==================== */

function openSettingsDrawer() {
  const s = SETTINGS || {};
  const priorities = Array.isArray(s.sourcing_priorities) && s.sourcing_priorities.length
    ? s.sourcing_priorities
    : ['Free-Range / Pasture-Raised', 'Australian Grown', 'Organic', 'Lowest Unit Price'];
  const overrides = s.category_overrides || {};
  const whitelist = Array.isArray(s.brand_whitelist) ? s.brand_whitelist : [];
  const blacklist = Array.isArray(s.brand_blacklist) ? s.brand_blacklist : [];
  const defServes = Number(s.default_servings) || 4;
  const primaries = STATE.filters.filter(f => f.filter_type === 'primary');

  const html = ''
    + '<div class="mh-card p-4 space-y-3 text-xs">'
    + '<div class="flex items-center justify-between">'
    + '<div><p class="font-extrabold text-sm">' + esc(PROFILE ? PROFILE.display_name : '') + '</p>'
    + '<p style="color:var(--ink-muted);">' + esc(USER ? USER.email : '') + '</p></div>'
    + '<div class="flex items-center gap-1.5">'
    + '<span style="color:var(--ink-muted);">Serves:</span>'
    + '<button onclick="stepDefaultServings(-1)" class="w-7 h-7 rounded-full border font-bold" style="border-color:var(--border-subtle);">−</button>'
    + '<span class="w-5 text-center font-extrabold">' + defServes + '</span>'
    + '<button onclick="stepDefaultServings(1)" class="w-7 h-7 rounded-full border font-bold" style="border-color:var(--border-subtle);">+</button>'
    + '</div></div>'
    + '<div class="flex gap-2"><input id="setHhName" value="' + esc(HOUSEHOLD ? HOUSEHOLD.name : '') + '" class="mh-input flex-1 px-3 py-2 text-xs font-semibold" />'
    + '<button onclick="saveHouseholdName()" class="mh-btn-primary px-3.5 text-xs">Save</button></div>'
    + '<div class="p-3 rounded-xl flex items-center justify-between" style="background:var(--structure-soft);">'
    + '<div><p class="text-[11px]" style="color:var(--ink-muted);">Household Invite Code</p>'
    + '<p class="font-mono font-extrabold text-base tracking-widest" style="color:var(--structure);">' + esc(HOUSEHOLD ? HOUSEHOLD.invite_code : '------') + '</p></div>'
    + '<button onclick="copyInvite()" class="mh-btn-primary px-3 py-1.5 text-xs">Copy</button></div>'
    + '<div class="flex gap-2"><input id="joinHhCode" maxlength="6" placeholder="Join via 6-char code" class="mh-input flex-1 px-3 py-2 text-xs uppercase font-mono" />'
    + '<button onclick="joinHouseholdFromSettings()" class="mh-btn-ghost px-3.5 text-xs">Join</button></div></div>'

    + '<div class="mh-card p-4 space-y-2.5 text-xs">'
    + '<p class="font-extrabold uppercase tracking-wider" style="color:var(--structure);">Sourcing Priority Ranker</p>'
    + '<p class="text-[11px]" style="color:var(--ink-muted);">Order your shopping priorities — used to badge items on your Shopping List.</p>'
    + '<div class="space-y-1.5">' + priorities.map(function(p, idx) {
      return '<div class="flex items-center justify-between px-3 py-2 rounded-xl border bg-white" style="border-color:var(--border-subtle);">'
        + '<div class="flex items-center gap-2"><span class="w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center text-white" style="background:var(--structure);">' + (idx + 1) + '</span>'
        + '<span class="font-semibold">' + esc(p) + '</span></div>'
        + '<div class="flex gap-1">'
        + '<button onclick="moveSourcingPriority(' + idx + ',-1)" class="px-2 py-0.5 rounded-lg border" style="border-color:var(--border-subtle);">↑</button>'
        + '<button onclick="moveSourcingPriority(' + idx + ',1)" class="px-2 py-0.5 rounded-lg border" style="border-color:var(--border-subtle);">↓</button>'
        + '</div></div>';
    }).join('') + '</div></div>'

    + '<div class="mh-card p-4 space-y-3 text-xs">'
    + '<p class="font-extrabold uppercase tracking-wider" style="color:var(--structure);">Category Overrides &amp; Brand Rules</p>'
    + '<div class="space-y-1.5">' + OVERRIDE_CATEGORIES.map(function(cat) {
      const val = overrides[cat.key] || '';
      return '<div class="flex items-center justify-between gap-2">'
        + '<span class="font-semibold w-28 shrink-0">' + cat.label + '</span>'
        + '<select onchange="saveCategoryOverride(\'' + cat.key + '\', this.value)" class="mh-input flex-1 px-2.5 py-1.5 text-xs">'
        + '<option value="">Default Priority</option>'
        + ['Free-Range', 'Pasture-Raised', 'Australian Grown', 'Organic', 'Lowest Unit Price'].map(opt =>
          '<option value="' + opt + '"' + (val === opt ? ' selected' : '') + '>' + opt + '</option>'
        ).join('') + '</select></div>';
    }).join('') + '</div>'

    + '<div class="pt-2 border-t space-y-2" style="border-color:var(--border-subtle);">'
    + '<p class="font-bold" style="color:var(--ink-muted);">Preferred Brand Whitelist</p>'
    + '<div class="flex flex-wrap gap-1.5">'
    + (whitelist.length ? whitelist.map(b => '<button onclick="removeBrandRule(\'brand_whitelist\',\'' + hsEscJs(b) + '\')" class="mh-pill is-active px-2.5 py-0.5 text-[11px]">' + esc(b) + ' ✕</button>').join('') : '<span class="text-[11px]" style="color:var(--ink-muted);">None added</span>')
    + '</div>'
    + '<div class="flex gap-1.5"><input id="addWhitelistInput" placeholder="e.g. Cobram Estate, Mainland" class="mh-input flex-1 px-2.5 py-1.5 text-xs" />'
    + '<button onclick="addBrandRule(\'brand_whitelist\',\'addWhitelistInput\')" class="mh-btn-primary px-3 text-xs">+ Add</button></div></div>'

    + '<div class="pt-2 border-t space-y-2" style="border-color:var(--border-subtle);">'
    + '<p class="font-bold" style="color:var(--ink-muted);">Brand Blacklist (Avoid)</p>'
    + '<div class="flex flex-wrap gap-1.5">'
    + (blacklist.length ? blacklist.map(b => '<button onclick="removeBrandRule(\'brand_blacklist\',\'' + hsEscJs(b) + '\')" class="mh-pill is-accent px-2.5 py-0.5 text-[11px]">' + esc(b) + ' ✕</button>').join('') : '<span class="text-[11px]" style="color:var(--ink-muted);">None added</span>')
    + '</div>'
    + '<div class="flex gap-1.5"><input id="addBlacklistInput" placeholder="Brand to avoid..." class="mh-input flex-1 px-2.5 py-1.5 text-xs" />'
    + '<button onclick="addBrandRule(\'brand_blacklist\',\'addBlacklistInput\')" class="mh-btn-ghost px-3 text-xs">+ Add</button></div></div></div>'

    + '<div class="mh-card p-4 space-y-3 text-xs">'
    + '<p class="font-extrabold uppercase tracking-wider" style="color:var(--structure);">Cascading Recipe Filters</p>'
    + '<div class="flex flex-wrap gap-1.5">' + primaries.map(p =>
      '<span class="mh-badge">' + esc(p.filter_label)
      + (primaries.length > 1 ? ' <button onclick="deletePrimaryFilter(\'' + p.id + '\')" class="ml-1 opacity-60 hover:opacity-100">✕</button>' : '')
      + '</span>'
    ).join('') + '</div>'
    + '<div class="flex gap-1.5"><input id="newPrimaryOccasion" placeholder="Add custom primary occasion (e.g. Meal Prep)" class="mh-input flex-1 px-2.5 py-1.5 text-xs" />'
    + '<button onclick="addPrimaryFilter()" class="mh-btn-primary px-3 text-xs">+ Add</button></div>'
    + '<button onclick="closeDrawer();openCustomFilterBuilder()" class="mh-btn-ghost w-full py-2 text-xs">🎛️ Manage Secondary &amp; Smart Rule Filters</button></div>'

    + '<div class="mh-card p-4 space-y-3 text-xs">'
    + '<p class="font-extrabold uppercase tracking-wider" style="color:var(--structure);">Health Targets &amp; NHMRC Baselines</p>'
    + '<div class="flex flex-wrap gap-1.5">' + Object.keys(NHMRC_PRESETS).map(name =>
      '<button onclick="applyHealthPresetFromSettings(\'' + hsEscJs(name) + '\')" class="mh-pill px-2.5 py-1 text-[11px] ' + (s.health_preset === name ? 'is-active' : '') + '">' + esc(name) + '</button>'
    ).join('') + '</div>'
    + '<div class="grid grid-cols-2 gap-2">'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Weekly Plant Points</label><input id="stPlantPts" type="number" value="' + (s.target_plant_points || 30) + '" class="mh-input w-full px-2.5 py-1.5 text-xs font-bold" /></div>'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Daily Biome Boosts</label><input id="stBiome" type="number" value="' + (s.target_biome_boosts || 2) + '" class="mh-input w-full px-2.5 py-1.5 text-xs font-bold" /></div>'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Daily Energy (kJ)</label><input id="stEnergyKj" type="number" step="100" value="' + (s.target_energy_kj || 8700) + '" oninput="document.getElementById(\'stEnergyKcal\').value=Math.round((Number(this.value)||0)/4.184)" class="mh-input w-full px-2.5 py-1.5 text-xs font-bold" /></div>'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Daily Energy (kcal)</label><input id="stEnergyKcal" type="number" step="50" value="' + (s.target_energy_kcal || 2080) + '" oninput="document.getElementById(\'stEnergyKj\').value=Math.round((Number(this.value)||0)*4.184)" class="mh-input w-full px-2.5 py-1.5 text-xs font-bold" /></div>'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Daily Fibre (g)</label><input id="stFibre" type="number" value="' + (s.target_fibre_g || 30) + '" class="mh-input w-full px-2.5 py-1.5 text-xs font-bold" /></div>'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Daily Protein (g)</label><input id="stProtein" type="number" value="' + (s.target_protein_g || 64) + '" class="mh-input w-full px-2.5 py-1.5 text-xs font-bold" /></div>'
    + '<div class="col-span-2"><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Whole-Food Target (%)</label><input id="stWholePct" type="number" min="10" max="100" value="' + (s.target_whole_food_pct || 80) + '" class="mh-input w-full px-2.5 py-1.5 text-xs font-bold" /></div></div>'
    + '<label class="flex items-center justify-between p-2.5 rounded-xl border cursor-pointer" style="background:var(--bg-canvas); border-color:var(--border-subtle);">'
    + '<span class="font-semibold">Show Energy (kcal / kJ) Predictions</span>'
    + '<input id="stShowCal" type="checkbox" ' + (s.show_calorie_predictions !== false ? 'checked' : '') + ' class="w-4 h-4 accent-emerald-900" /></label>'
    + '<button onclick="saveHealthTargetsFromSettings()" class="mh-btn-cta w-full py-2.5 text-xs">Save Health Targets</button></div>'

    + '<div class="mh-card p-4 space-y-2 text-xs">'
    + '<p class="font-extrabold uppercase tracking-wider" style="color:var(--structure);">Tutorial &amp; Account</p>'
    + '<button onclick="openOnboardingWizard(true)" class="mh-btn-primary w-full py-2.5 text-xs">✨ Replay Tutorial &amp; Setup Wizard</button>'
    + '<button onclick="closeDrawer();migrateFromGoogleSheet()" class="mh-btn-ghost w-full py-2.5 text-xs">📥 Import Recipes from Google Sheet</button>'
    + '<button onclick="signOut()" class="w-full py-2.5 rounded-xl text-xs font-bold border text-rose-700 bg-rose-50 border-rose-200">Sign Out</button></div>';

  openDrawer('Settings & Preferences', html);
}

async function patchHouseholdSettings(patch) {
  const payload = Object.assign({ household_id: HOUSEHOLD.id, updated_at: new Date().toISOString() }, patch);
  const { error } = await sb.from('household_settings').upsert(payload, { onConflict: 'household_id' });
  if (error) { showToast(error.message, 'error'); return false; }
  SETTINGS = Object.assign({}, SETTINGS || {}, patch);
  renderApp();
  return true;
}

async function stepDefaultServings(delta) {
  const cur = Number(SETTINGS && SETTINGS.default_servings) || 4;
  const next = Math.max(1, Math.min(12, cur + delta));
  if (await patchHouseholdSettings({ default_servings: next })) {
    openSettingsDrawer();
    showToast('Default servings set to ' + next + ' ✓');
  }
}

async function moveSourcingPriority(idx, delta) {
  const list = (Array.isArray(SETTINGS && SETTINGS.sourcing_priorities) ? SETTINGS.sourcing_priorities.slice() : ['Free-Range / Pasture-Raised', 'Australian Grown', 'Organic', 'Lowest Unit Price']);
  const next = idx + delta;
  if (next < 0 || next >= list.length) return;
  const tmp = list[idx];
  list[idx] = list[next];
  list[next] = tmp;
  if (await patchHouseholdSettings({ sourcing_priorities: list })) {
    openSettingsDrawer();
    showToast('Sourcing priority updated ✓');
  }
}

async function saveCategoryOverride(key, val) {
  const next = Object.assign({}, (SETTINGS && SETTINGS.category_overrides) || {});
  if (val) next[key] = val;
  else delete next[key];
  if (await patchHouseholdSettings({ category_overrides: next })) {
    showToast('Category sourcing rule saved ✓');
  }
}

async function addBrandRule(field, inputId) {
  const inp = document.getElementById(inputId);
  const val = inp ? inp.value.trim() : '';
  if (!val) return;
  const cur = Array.isArray(SETTINGS && SETTINGS[field]) ? SETTINGS[field].slice() : [];
  if (!cur.some(b => normTag(b) === normTag(val))) cur.push(val);
  const patch = {};
  patch[field] = cur;
  if (await patchHouseholdSettings(patch)) {
    openSettingsDrawer();
    showToast('Brand rule added ✓');
  }
}

async function removeBrandRule(field, brand) {
  const cur = Array.isArray(SETTINGS && SETTINGS[field]) ? SETTINGS[field].filter(b => b !== brand) : [];
  const patch = {};
  patch[field] = cur;
  if (await patchHouseholdSettings(patch)) {
    openSettingsDrawer();
  }
}

async function addPrimaryFilter() {
  const label = document.getElementById('newPrimaryOccasion').value.trim();
  if (!label) return;
  const slug = normTag(label);
  const { error } = await sb.from('recipe_filters').insert({
    household_id: HOUSEHOLD.id,
    parent_category: 'all',
    filter_type: 'primary',
    filter_label: label,
    slug: slug,
    rule_config: {},
    is_pinned: false,
    sort_order: STATE.filters.length + 1
  });
  if (error) { showToast(error.message, 'error'); return; }
  await loadAll();
  openSettingsDrawer();
  showToast('Added occasion "' + label + '" ✓', 'accent');
}

async function deletePrimaryFilter(id) {
  await sb.from('recipe_filters').delete().eq('id', id);
  await loadAll();
  openSettingsDrawer();
}

async function applyHealthPresetFromSettings(name) {
  const p = NHMRC_PRESETS[name];
  if (!p) return;
  const ok = await patchHouseholdSettings({
    health_preset: name,
    target_energy_kj: p.energy_kj,
    target_energy_kcal: p.energy_kcal,
    target_fibre_g: p.fibre_g,
    target_protein_g: p.protein_g,
    target_plant_points: p.plant_points,
    target_biome_boosts: p.biome_boosts
  });
  if (ok) {
    openSettingsDrawer();
    showToast('Applied ' + name + ' preset ✓');
  }
}

async function saveHealthTargetsFromSettings() {
  const ok = await patchHouseholdSettings({
    health_preset: 'Custom',
    target_plant_points: Number(document.getElementById('stPlantPts').value) || 30,
    target_biome_boosts: Number(document.getElementById('stBiome').value) || 2,
    target_energy_kj: Number(document.getElementById('stEnergyKj').value) || 8700,
    target_energy_kcal: Number(document.getElementById('stEnergyKcal').value) || 2080,
    target_fibre_g: Number(document.getElementById('stFibre').value) || 30,
    target_protein_g: Number(document.getElementById('stProtein').value) || 64,
    target_whole_food_pct: Number(document.getElementById('stWholePct').value) || 80,
    show_calorie_predictions: document.getElementById('stShowCal').checked
  });
  if (ok) {
    openSettingsDrawer();
    showToast('Health targets saved ✓', 'accent');
  }
}
