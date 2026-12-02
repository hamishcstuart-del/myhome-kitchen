/* ============================================================
   myhome-kitchen — Full Health Drawer & Settings Drawer (4C-2)
   ============================================================ */

const BIOME_QUICK_LOGS = [
  { name: 'Greek Yoghurt',   biome: 1, plant: null,             kcal: 110, fibre: 0,   protein: 10, colour: null },
  { name: 'Kefir',           biome: 1, plant: null,             kcal: 100, fibre: 0,   protein: 8,  colour: null },
  { name: 'Sauerkraut',      biome: 1, plant: 'cabbage',        kcal: 20,  fibre: 2.5, protein: 1,  colour: 'Green' },
  { name: 'Kimchi',          biome: 1, plant: 'napa cabbage',   kcal: 25,  fibre: 2.5, protein: 1,  colour: 'Red' },
  { name: 'Miso',            biome: 1, plant: 'soybean miso',   kcal: 35,  fibre: 1,   protein: 2,  colour: 'White/Brown' },
  { name: 'Tempeh',          biome: 1, plant: 'tempeh',         kcal: 190, fibre: 5,   protein: 19, colour: 'White/Brown' },
  { name: 'Sourdough',       biome: 1, plant: 'sourdough',      kcal: 140, fibre: 2,   protein: 5,  colour: 'White/Brown' }
];

const PLANT_QUICK_LOGS = [
  { label: 'Coffee / Tea (0.25)',    name: 'coffee/tea',        grams: 5,  isQuarter: true,  colour: 'White/Brown', omega3: 0, fibre: 0 },
  { label: 'EVOO ≥10g (1.0)',        name: 'extra virgin olive oil', grams: 15, isQuarter: true, colour: 'Green',  omega3: 1, fibre: 0 },
  { label: 'Dark Choc 70%+ ≥10g (1.0)', name: 'dark chocolate', grams: 15, isQuarter: true,  colour: 'White/Brown', omega3: 0, fibre: 1.5 },
  { label: 'Fresh Berries (1.0)',    name: 'berries',           grams: 80, isQuarter: false, colour: 'Blue/Purple', omega3: 0, fibre: 4 },
  { label: 'Walnuts / Chia (1.0)',   name: 'walnuts',           grams: 30, isQuarter: false, colour: 'White/Brown', omega3: 1, fibre: 3 },
  { label: 'Apple / Banana (1.0)',   name: 'apple',             grams: 120, isQuarter: false, colour: 'Red',        omega3: 0, fibre: 4 }
];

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

/* ==================== DETAILED 7-DAY HEALTH ANALYTICS ==================== */

function getDetailedHealthStats() {
  const dedupPlants = {};
  const rainbowSet = new Set();
  const activeDays = new Set();
  const todayStr = getBrisbaneToday();

  let todayBiome = 0;
  let todayKcal = 0, todayKj = 0, todayFibre = 0, todayProtein = 0;
  let totalKcal = 0, totalKj = 0, totalFibre = 0, totalProtein = 0, totalOmega3 = 0, wholeSum = 0;
  const proteinCounts = { plant: 0, poultry_seafood: 0, red_meat: 0 };

  STATE.healthLogs.forEach(function(log) {
    const logDay = new Date(log.cooked_at).toLocaleDateString('en-CA', { timeZone: 'Australia/Brisbane' });
    activeDays.add(logDay);

    (log.plant_entries || []).forEach(function(p) {
      const k = normTag(p.name);
      if (!k) return;
      const pts = Number(p.awarded_points) || 0;
      const grams = Number(p.grams_per_serve) || 0;
      const upgraded = Number(p.base_points) === 0.25 && pts >= 1;
      if (!dedupPlants[k] || pts > dedupPlants[k].points) {
        dedupPlants[k] = { name: p.name, points: pts, grams: grams, upgraded: upgraded };
      }
    });

    if (logDay === todayStr) {
      todayBiome += Number(log.biome_boosts) || 0;
      todayKcal += Number(log.energy_kcal) || 0;
      todayKj += Number(log.energy_kj) || 0;
      todayFibre += Number(log.fibre_g) || 0;
      todayProtein += Number(log.protein_g) || 0;
    }

    (log.rainbow_colours || []).forEach(c => rainbowSet.add(c));
    totalKcal += Number(log.energy_kcal) || 0;
    totalKj += Number(log.energy_kj) || 0;
    totalFibre += Number(log.fibre_g) || 0;
    totalProtein += Number(log.protein_g) || 0;
    totalOmega3 += Number(log.omega3_hits) || 0;
    wholeSum += Number(log.whole_food_pct) || 100;

    if (log.recipe_id && proteinCounts[log.protein_source] !== undefined) {
      proteinCounts[log.protein_source] += 1;
    }
  });

  const plantList = Object.values(dedupPlants).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
  const weeklyPlants = Math.round(plantList.reduce((s, p) => s + p.points, 0) * 10) / 10;
  const logCount = STATE.healthLogs.length;
  const dayDiv = Math.max(1, activeDays.size);

  return {
    weeklyPlants: weeklyPlants,
    plantList: plantList,
    todayBiome: Math.round(todayBiome * 10) / 10,
    rainbowColours: Array.from(rainbowSet),
    avgWholeFoodPct: logCount ? Math.round(wholeSum / logCount) : 100,
    totalOmega3: Math.round(totalOmega3 * 10) / 10,
    proteinCounts: proteinCounts,
    logCount: logCount,
    activeDayCount: activeDays.size,
    dailyAvgKcal: logCount ? Math.round(totalKcal / dayDiv) : 0,
    dailyAvgKj: logCount ? Math.round(totalKj / dayDiv) : 0,
    dailyAvgFibre: logCount ? Math.round((totalFibre / dayDiv) * 10) / 10 : 0,
    dailyAvgProtein: logCount ? Math.round(totalProtein / dayDiv) : 0,
    todayKcal: Math.round(todayKcal),
    todayKj: Math.round(todayKj),
    todayFibre: Math.round(todayFibre * 10) / 10,
    todayProtein: Math.round(todayProtein)
  };
}

function buildRingSvg(value, target, colourHex, size) {
  const s = size || 68;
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

/* ==================== 1. FULL HEALTH DRAWER ==================== */

function openHealthDrawer() {
  const h = getDetailedHealthStats();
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
    + '<p class="text-xs font-extrabold">Weekly Plant Points</p>'
    + '<p class="text-[11px]" style="color:var(--ink-muted);">Target: ' + plantTarget + '+ (7-day rolling)</p></div>'

    + '<div class="mh-card p-3.5 text-center space-y-1.5">'
    + '<div class="relative inline-flex items-center justify-center">'
    + buildRingSvg(h.todayBiome, biomeTarget, '#E07A5F', 74)
    + '<span class="absolute text-sm font-extrabold" style="color:var(--accent-cta);">' + h.todayBiome + '</span></div>'
    + '<p class="text-xs font-extrabold">Today\'s Biome Boosts</p>'
    + '<p class="text-[11px]" style="color:var(--ink-muted);">Target: 1–' + biomeTarget + ' ferments/day</p></div></div>';

  // 2. Quick-Log Ferments & Standalone Plants (with 0.25 -> 1.0 rule)
  const quickLogCard = '<div class="mh-card p-4 space-y-3">'
    + '<div class="flex items-center justify-between">'
    + '<p class="text-xs font-extrabold uppercase tracking-wider" style="color:var(--structure);">Quick-Log Ferments &amp; Plants</p>'
    + '<button onclick="openCustomPlantLogModal()" class="text-[11px] font-bold underline" style="color:var(--accent-cta);">+ Custom</button></div>'
    + '<div class="space-y-1.5">'
    + '<p class="text-[10px] font-bold uppercase" style="color:var(--ink-muted);">🦠 Biome Boosts (+1 daily serving)</p>'
    + '<div class="flex flex-wrap gap-1.5">' + BIOME_QUICK_LOGS.map((b, idx) =>
      '<button onclick="quickLogBiome(' + idx + ')" class="mh-pill px-2.5 py-1 text-[11px]">+ ' + esc(b.name) + '</button>'
    ).join('') + '</div></div>'
    + '<div class="space-y-1.5 pt-1 border-t" style="border-color:var(--border-subtle);">'
    + '<p class="text-[10px] font-bold uppercase" style="color:var(--ink-muted);">🌱 Quick Plants (0.25 → 1.0 at ≥10g)</p>'
    + '<div class="flex flex-wrap gap-1.5">' + PLANT_QUICK_LOGS.map((p, idx) =>
      '<button onclick="quickLogPlant(' + idx + ')" class="mh-pill px-2.5 py-1 text-[11px]">+ ' + esc(p.label) + '</button>'
    ).join('') + '</div></div></div>';

  // 3. NHMRC Australian Baselines (Energy, Fibre, Protein)
  const nhmrcCard = '<div class="mh-card p-4 space-y-3">'
    + '<div class="flex items-center justify-between">'
    + '<p class="text-xs font-extrabold uppercase tracking-wider" style="color:var(--structure);">Australian NHMRC Daily Averages</p>'
    + '<span class="mh-badge mh-badge-muted">' + esc(s.health_preset || 'Australian Adult') + '</span></div>'
    + buildBarHtml('Daily Fibre Floor', h.dailyAvgFibre, fibreTarget, 'g', '#1B4332')
    + buildBarHtml('Daily Protein Floor', h.dailyAvgProtein, proteinTarget, 'g', '#2D6A4F')
    + (showCals
      ? buildBarHtml('Predicted Energy (kJ)', h.dailyAvgKj, energyKjTarget, ' kJ', '#E07A5F')
        + '<p class="text-[11px]" style="color:var(--ink-muted);">≈ ' + h.dailyAvgKcal + ' kcal / ' + energyKcalTarget + ' kcal daily target (based on ' + h.activeDayCount + ' active ' + (h.activeDayCount === 1 ? 'day' : 'days') + ')</p>'
      : '<p class="text-[11px]" style="color:var(--ink-muted);">Calorie/kJ predictions hidden (toggle in Settings).</p>')
    + '</div>';

  // 4. NOVA Whole vs. Processed Ratio + Omega-3
  const wholePct = h.logCount ? h.avgWholeFoodPct : 0;
  const procPct = h.logCount ? Math.max(0, 100 - wholePct) : 0;
  const novaCard = '<div class="mh-card p-4 space-y-3">'
    + '<div class="flex items-center justify-between">'
    + '<p class="text-xs font-extrabold uppercase tracking-wider" style="color:var(--structure);">Whole vs. Processed (NOVA)</p>'
    + '<span class="mh-badge">' + (h.logCount ? wholePct + '% Whole' : 'No logs yet') + '</span></div>'
    + '<div class="w-full h-3 rounded-full overflow-hidden flex" style="background:var(--bg-canvas); border:1px solid var(--border-subtle);">'
    + '<div style="width:' + wholePct + '%; background:var(--structure);" title="NOVA 1-3 Whole / Minimally Processed"></div>'
    + '<div style="width:' + procPct + '%; background:var(--accent-cta);" title="NOVA 4 Ultra-Processed"></div></div>'
    + '<div class="flex items-center justify-between text-[11px]" style="color:var(--ink-muted);">'
    + '<span>NOVA 1–3 Whole: <strong>' + wholePct + '%</strong> (target ' + wholeTarget + '%)</span>'
    + '<span>NOVA 4: <strong>' + procPct + '%</strong></span></div>'
    + '<div class="pt-2 border-t flex items-center justify-between text-xs" style="border-color:var(--border-subtle);">'
    + '<span class="font-bold">🐟 Omega-3 &amp; Healthy Fat Hits (7d)</span>'
    + '<span class="mh-badge mh-badge-accent">' + h.totalOmega3 + ' servings</span></div></div>';

  // 5. Rainbow Coverage Wheel (5 Produce Colour Groups)
  const rainbowCard = '<div class="mh-card p-4 space-y-3">'
    + '<div class="flex items-center justify-between">'
    + '<p class="text-xs font-extrabold uppercase tracking-wider" style="color:var(--structure);">Rainbow Coverage Wheel</p>'
    + '<span class="mh-badge">' + h.rainbowColours.length + ' / 5 colours</span></div>'
    + '<div class="grid grid-cols-5 gap-1.5 text-center">'
    + RAINBOW_GROUPS.map(function(g) {
      const hit = h.rainbowColours.includes(g.name);
      return '<div class="p-2 rounded-xl border space-y-1 ' + (hit ? 'bg-white' : 'opacity-45') + '" style="border-color:' + (hit ? g.hex : 'var(--border-subtle)') + ';">'
        + '<div class="w-5 h-5 rounded-full mx-auto flex items-center justify-center text-[10px] text-white font-bold" style="background:' + g.hex + ';">' + (hit ? '✓' : '') + '</div>'
        + '<p class="text-[9px] font-bold leading-tight">' + esc(g.name.replace('/', ' / ')) + '</p></div>';
    }).join('') + '</div></div>';

  // 6. Protein Source Split (Plant vs. Seafood/Poultry vs. Red Meat)
  const pTot = h.proteinCounts.plant + h.proteinCounts.poultry_seafood + h.proteinCounts.red_meat;
  const pPlantPct = pTot ? Math.round((h.proteinCounts.plant / pTot) * 100) : 0;
  const pPoulPct = pTot ? Math.round((h.proteinCounts.poultry_seafood / pTot) * 100) : 0;
  const pRedPct = pTot ? Math.max(0, 100 - pPlantPct - pPoulPct) : 0;

  const proteinCard = '<div class="mh-card p-4 space-y-2.5">'
    + '<div class="flex items-center justify-between">'
    + '<p class="text-xs font-extrabold uppercase tracking-wider" style="color:var(--structure);">Protein Source Split (7d)</p>'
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
      : '<p class="text-xs" style="color:var(--ink-muted);">Cook meals using "Cooked This" to track your weekly protein mix.</p>')
    + '</div>';

  // 7. Rolling 7-Day Deduplicated Plant Cloud
  const cloudCard = '<div class="mh-card p-4 space-y-2.5">'
    + '<div class="flex items-center justify-between">'
    + '<p class="text-xs font-extrabold uppercase tracking-wider" style="color:var(--structure);">7-Day Plant Cloud (' + h.plantList.length + ' unique)</p>'
    + '<span class="text-[10px]" style="color:var(--ink-muted);">Auto-deduplicated</span></div>'
    + (h.plantList.length > 0
      ? '<div class="flex flex-wrap gap-1.5">' + h.plantList.map(function(p) {
        const cls = p.points >= 1 ? 'mh-badge' : 'mh-badge mh-badge-muted';
        return '<span class="' + cls + '">' + esc(p.name) + ' · ' + p.points + (p.upgraded ? ' ↑' : '') + '</span>';
      }).join('') + '</div>'
      : '<p class="text-xs" style="color:var(--ink-muted);">No plants logged in the last 7 days yet.</p>')
    + '</div>';

  // 8. Recent Activity Log (with delete)
  const logsCard = STATE.healthLogs.length > 0
    ? '<div class="mh-card p-4 space-y-2">'
      + '<p class="text-xs font-extrabold uppercase tracking-wider" style="color:var(--structure);">Recent 7-Day Logs</p>'
      + '<div class="divide-y" style="border-color:var(--border-subtle);">'
      + STATE.healthLogs.slice(0, 10).map(function(l) {
        const dt = new Date(l.cooked_at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'Australia/Brisbane' });
        return '<div class="py-2 flex items-center justify-between gap-2 text-xs">'
          + '<div class="min-w-0"><p class="font-bold truncate">' + esc(l.recipe_name || 'Quick Log') + '</p>'
          + '<p class="text-[11px]" style="color:var(--ink-muted);">' + dt + ' · +' + (l.total_plant_points || 0) + ' pts' + (l.biome_boosts ? ' · +' + l.biome_boosts + ' biome' : '') + '</p></div>'
          + '<button onclick="deleteHealthLogEntry(\'' + l.id + '\')" class="text-xs px-1.5" style="color:var(--ink-muted);" title="Remove log">🗑️</button></div>';
      }).join('') + '</div></div>'
    : '';

  openDrawer('Weekly Health & Plant Points', ringsCard + quickLogCard + nhmrcCard + novaCard + rainbowCard + proteinCard + cloudCard + logsCard);
}

async function quickLogBiome(idx) {
  const b = BIOME_QUICK_LOGS[idx];
  if (!b) return;
  const plantEntries = b.plant ? [{ name: b.plant, base_points: 1, grams_per_serve: 50, awarded_points: 1 }] : [];
  const { error } = await sb.from('health_logs').insert({
    household_id: HOUSEHOLD.id,
    logged_by: USER.id,
    recipe_name: 'Biome Boost: ' + b.name,
    servings_cooked: 1,
    plant_entries: plantEntries,
    total_plant_points: plantEntries.length,
    biome_boosts: b.biome,
    energy_kcal: b.kcal,
    energy_kj: Math.round(b.kcal * 4.184),
    fibre_g: b.fibre,
    protein_g: b.protein,
    whole_food_pct: 100,
    rainbow_colours: b.colour ? [b.colour] : [],
    omega3_hits: 0,
    protein_source: 'plant',
    source: 'kitchen'
  });
  if (error) { showToast(error.message, 'error'); return; }
  await loadAll();
  openHealthDrawer();
  showToast('+1 Biome Boost (' + b.name + ') logged 🦠', 'accent');
}

async function quickLogPlant(idx) {
  const p = PLANT_QUICK_LOGS[idx];
  if (!p) return;
  const awarded = p.isQuarter ? (p.grams >= 10 ? 1.0 : 0.25) : 1.0;
  const { error } = await sb.from('health_logs').insert({
    household_id: HOUSEHOLD.id,
    logged_by: USER.id,
    recipe_name: 'Plant Log: ' + p.name,
    servings_cooked: 1,
    plant_entries: [{ name: p.name, base_points: p.isQuarter ? 0.25 : 1.0, grams_per_serve: p.grams, awarded_points: awarded }],
    total_plant_points: awarded,
    biome_boosts: 0,
    energy_kcal: 80,
    energy_kj: 335,
    fibre_g: p.fibre || 0,
    protein_g: 2,
    whole_food_pct: 100,
    rainbow_colours: p.colour ? [p.colour] : [],
    omega3_hits: p.omega3 || 0,
    protein_source: 'plant',
    source: 'kitchen'
  });
  if (error) { showToast(error.message, 'error'); return; }
  await loadAll();
  openHealthDrawer();
  showToast('Logged ' + p.name + ' (+' + awarded + ' pts) 🌱', 'accent');
}

function openCustomPlantLogModal() {
  const html = '<div class="space-y-3 text-xs">'
    + '<p style="color:var(--ink-muted);">Log any standalone fruit, veg, nut, herb, or spice. Herbs/spices/EVOO/coffee/dark chocolate award <strong>0.25 pts</strong>, upgrading automatically to <strong>1.0 pt</strong> at ≥10g.</p>'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Plant Name *</label>'
    + '<input id="cplName" placeholder="e.g. Red Capsicum, Fresh Mint, Espresso" class="mh-input w-full px-3 py-2 text-sm" /></div>'
    + '<div class="grid grid-cols-2 gap-2">'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Category</label>'
    + '<select id="cplKind" class="mh-input w-full px-2.5 py-2 text-xs"><option value="full">Produce / Grain / Nut (1.0 pt)</option><option value="quarter">Herb / Spice / EVOO / Coffee / Choc (0.25→1.0)</option></select></div>'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Serve Weight (g)</label>'
    + '<input id="cplGrams" type="number" min="1" value="15" class="mh-input w-full px-2.5 py-2 text-xs" /></div></div>'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Rainbow Colour</label>'
    + '<select id="cplColour" class="mh-input w-full px-2.5 py-2 text-xs">'
    + RAINBOW_GROUPS.map(g => '<option value="' + g.name + '">' + g.name + '</option>').join('')
    + '</select></div>'
    + '<button onclick="submitCustomPlantLog()" class="mh-btn-cta w-full py-2.5 text-xs">Log Plant Point</button></div>';
  openModal('🌱 Quick-Log Plant', html);
}

async function submitCustomPlantLog() {
  const name = document.getElementById('cplName').value.trim();
  const kind = document.getElementById('cplKind').value;
  const grams = Number(document.getElementById('cplGrams').value) || 0;
  const colour = document.getElementById('cplColour').value;
  if (!name) return;

  const isQuarter = kind === 'quarter';
  const awarded = isQuarter ? (grams >= 10 ? 1.0 : 0.25) : 1.0;

  const { error } = await sb.from('health_logs').insert({
    household_id: HOUSEHOLD.id,
    logged_by: USER.id,
    recipe_name: 'Plant Log: ' + name,
    servings_cooked: 1,
    plant_entries: [{ name: name, base_points: isQuarter ? 0.25 : 1.0, grams_per_serve: grams, awarded_points: awarded }],
    total_plant_points: awarded,
    biome_boosts: 0,
    energy_kcal: 45,
    energy_kj: 190,
    fibre_g: isQuarter ? 0.5 : 3,
    protein_g: 1,
    whole_food_pct: 100,
    rainbow_colours: [colour],
    omega3_hits: /(walnut|chia|flax|linseed|evoo|olive oil|hemp)/.test(name.toLowerCase()) ? 1 : 0,
    protein_source: 'plant',
    source: 'kitchen'
  });
  if (error) { showToast(error.message, 'error'); return; }
  closeModal();
  await loadAll();
  openHealthDrawer();
  showToast('Logged ' + name + ' (+' + awarded + ' pts) 🌱', 'accent');
}

async function deleteHealthLogEntry(id) {
  await sb.from('health_logs').delete().eq('id', id);
  await loadAll();
  openHealthDrawer();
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
    // Section A: Account & Household Sharing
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

    // Section B: Sourcing Priority Ranker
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

    // Section C: Category Overrides & Brand Rules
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

    // Section D: Cascading Recipe Filters Manager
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

    // Section E: Health Targets & Australian Baseline Overrides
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

    // Section F: Tutorial, Import & Sign Out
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
  updateHealthHeaderPill();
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
