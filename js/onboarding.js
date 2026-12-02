/* ============================================================
   myhome-kitchen — 4-Step Interactive Onboarding & Setup Wizard
   ============================================================ */

const STARTER_PACKS = [
  {
    id: 'quick_dinners',
    title: 'Quick Weeknight Dinners',
    desc: '20–30 min family staples with minimal prep',
    recipes: [
      {
        recipe_name: '15-Minute Teriyaki Salmon & Greens Bowl',
        category: 'Quick Weeknight Dinners',
        primary_occasion: 'dinner',
        secondary_tags: ['salads & bowls', 'stir-fry'],
        prep_cook_time: '15 mins',
        prep_minutes: 15,
        base_servings: 4,
        key_ingredients: 'salmon, broccolini, edamame, brown rice, sesame, ginger, garlic',
        full_ingredients: '600 g salmon fillets; 2 bunches broccolini; 200 g edamame; 300 g brown rice; 2 cloves garlic; 15 g ginger; 2 tbsp soy sauce; 1 tbsp honey; 1 tbsp sesame seeds; 1 spring onion',
        method: '1. Cook brown rice according to packet directions. 2. Pan-sear salmon 3 mins per side, glazing with soy sauce, honey, grated ginger, and garlic. 3. Steam broccolini and edamame 3 mins. 4. Serve in bowls topped with sesame seeds and sliced spring onion.',
        tools_equipment: 'Non-stick frypan, saucepan',
        dietary_tags: 'High-Protein, Omega-3, Dairy-Free',
        veg_boost: 'Add pickled ginger or avocado slices',
        storage: 'Fridge 2 days'
      }
    ]
  },
  {
    id: 'high_plant',
    title: 'High-Plant Bowls',
    desc: '8+ Plant Points per serve to crush your weekly 30 target',
    recipes: [
      {
        recipe_name: 'Roasted Pumpkin, Chickpea & Tahini Rainbow Bowl',
        category: 'Plant-Based & Vegetarian Favourites',
        primary_occasion: 'lunch',
        secondary_tags: ['salads & bowls', 'roasts & traybakes'],
        prep_cook_time: '30 mins',
        prep_minutes: 30,
        base_servings: 4,
        key_ingredients: 'pumpkin, chickpea, quinoa, spinach, red onion, beetroot, tahini, walnut, lemon, cumin',
        full_ingredients: '700 g pumpkin; 400 g chickpeas; 200 g quinoa; 120 g spinach; 1 red onion; 200 g beetroot; 60 g walnuts; 60 g tahini; 1 lemon; 15 mL extra virgin olive oil; 1 tsp cumin; 1 tsp paprika; 1 bunch parsley',
        method: '1. Roast diced pumpkin, drained chickpeas, and red onion wedges with EVOO, cumin, and paprika at 200°C for 25 mins. 2. Simmer quinoa until fluffy. 3. Whisk tahini with lemon juice and warm water. 4. Assemble over spinach with beetroot, walnuts, parsley, and tahini drizzle.',
        tools_equipment: 'Baking tray, saucepan',
        dietary_tags: 'Vegetarian, High-Fibre, Dairy-Free',
        veg_boost: 'Add a spoonful of sauerkraut for a Biome Boost',
        storage: 'Fridge 4 days (great meal prep)'
      }
    ]
  },
  {
    id: 'batch_staples',
    title: 'Batch-Cook Staples',
    desc: 'Cook once, eat twice — freezer and leftover heroes',
    recipes: [
      {
        recipe_name: 'Slow-Simmered Lentil & Red Capsicum Bolognese',
        category: 'Batch Cooking & Slow Cooker',
        primary_occasion: 'dinner',
        secondary_tags: ['pasta & noodles', 'curries & stews'],
        prep_cook_time: '40 mins',
        prep_minutes: 40,
        base_servings: 6,
        key_ingredients: 'lentil, tomato, red capsicum, carrot, celery, onion, garlic, mushroom, basil, wholemeal pasta',
        full_ingredients: '400 g lentils; 800 g tin tomato; 1 red capsicum; 2 carrots; 2 stalks celery; 1 brown onion; 3 cloves garlic; 250 g mushrooms; 20 mL extra virgin olive oil; 1 tsp dried oregano; 1 bunch basil; 500 g wholemeal pasta',
        method: '1. Dice onion, carrot, celery, capsicum, and mushrooms; sauté in EVOO with garlic and oregano 8 mins. 2. Stir in lentils and tinned tomatoes; simmer 25 mins until rich. 3. Toss through cooked wholemeal pasta and fresh basil.',
        tools_equipment: 'Large heavy pot, pasta pot',
        dietary_tags: 'Freezer-Friendly, High-Fibre, Plant-Based',
        veg_boost: 'Serve with rocket salad and toasted walnuts',
        storage: 'Fridge 4 days; freezes up to 3 months'
      }
    ]
  }
];

let WIZARD = {
  step: 1,
  isReplay: false,
  servings: 4,
  priorities: ['Free-Range / Pasture-Raised', 'Australian Grown', 'Organic', 'Lowest Unit Price'],
  preset: 'Australian Average Adult',
  plantPoints: 30,
  biomeBoosts: 2,
  energyKj: 8700,
  energyKcal: 2080,
  fibreG: 30,
  proteinG: 64,
  showCalories: true,
  selectedPacks: [],
  pinnedSlugs: ['under-20m', '8-plus-plants', 'pantry-ready', 'favorites']
};

function openOnboardingWizard(isReplay) {
  closeDrawer();
  const s = SETTINGS || {};
  WIZARD = {
    step: 1,
    isReplay: Boolean(isReplay),
    servings: Number(s.default_servings) || 4,
    priorities: Array.isArray(s.sourcing_priorities) && s.sourcing_priorities.length
      ? s.sourcing_priorities.slice()
      : ['Free-Range / Pasture-Raised', 'Australian Grown', 'Organic', 'Lowest Unit Price'],
    preset: s.health_preset || 'Australian Average Adult',
    plantPoints: Number(s.target_plant_points) || 30,
    biomeBoosts: Number(s.target_biome_boosts) || 2,
    energyKj: Number(s.target_energy_kj) || 8700,
    energyKcal: Number(s.target_energy_kcal) || 2080,
    fibreG: Number(s.target_fibre_g) || 30,
    proteinG: Number(s.target_protein_g) || 64,
    showCalories: s.show_calorie_predictions !== false,
    selectedPacks: STATE.recipes.length === 0 ? ['quick_dinners', 'high_plant'] : [],
    pinnedSlugs: STATE.filters.filter(f => f.is_pinned).map(f => f.slug)
  };
  if (WIZARD.pinnedSlugs.length === 0) {
    WIZARD.pinnedSlugs = ['under-20m', '8-plus-plants', 'pantry-ready', 'favorites'];
  }
  document.getElementById('wizardModal').classList.remove('hidden');
  renderWizardStep();
}

function closeWizard() {
  document.getElementById('wizardModal').classList.add('hidden');
}

function wizGo(step) {
  WIZARD.step = Math.max(1, Math.min(4, step));
  renderWizardStep();
}

function wizMovePriority(idx, delta) {
  const next = idx + delta;
  if (next < 0 || next >= WIZARD.priorities.length) return;
  const tmp = WIZARD.priorities[idx];
  WIZARD.priorities[idx] = WIZARD.priorities[next];
  WIZARD.priorities[next] = tmp;
  renderWizardStep();
}

function wizPickPreset(name) {
  const p = NHMRC_PRESETS[name];
  if (!p) return;
  WIZARD.preset = name;
  WIZARD.energyKj = p.energy_kj;
  WIZARD.energyKcal = p.energy_kcal;
  WIZARD.fibreG = p.fibre_g;
  WIZARD.proteinG = p.protein_g;
  WIZARD.plantPoints = p.plant_points;
  WIZARD.biomeBoosts = p.biome_boosts;
  renderWizardStep();
}

function wizTogglePack(id) {
  const idx = WIZARD.selectedPacks.indexOf(id);
  if (idx >= 0) WIZARD.selectedPacks.splice(idx, 1);
  else WIZARD.selectedPacks.push(id);
  renderWizardStep();
}

function wizTogglePin(slug) {
  const idx = WIZARD.pinnedSlugs.indexOf(slug);
  if (idx >= 0) WIZARD.pinnedSlugs.splice(idx, 1);
  else WIZARD.pinnedSlugs.push(slug);
  renderWizardStep();
}

function renderWizardStep() {
  const body = document.getElementById('wizardBody');
  const progress = [1, 2, 3, 4].map(function(n) {
    const active = n <= WIZARD.step;
    return '<div class="h-1.5 flex-1 rounded-full" style="background:' + (active ? 'var(--structure)' : 'var(--border-subtle)') + ';"></div>';
  }).join('');

  const header = '<div class="space-y-3 mb-4">'
    + '<div class="flex items-center justify-between">'
    + '<span class="mh-badge">Step ' + WIZARD.step + ' of 4</span>'
    + (WIZARD.isReplay
      ? '<button onclick="closeWizard()" class="text-xs font-semibold" style="color:var(--ink-muted);">Close ✕</button>'
      : (WIZARD.step === 1
        ? '<button onclick="wizGo(2)" class="text-xs font-semibold underline" style="color:var(--structure);">Skip to Customisation</button>'
        : ''))
    + '</div>'
    + '<div class="flex gap-1.5">' + progress + '</div></div>';

  let content = '';
  let footer = '';

  if (WIZARD.step === 1) {
    content = '<div class="space-y-4">'
      + '<div><h2 class="text-lg font-extrabold" style="color:var(--ink-primary);">Welcome to myhome-kitchen</h2>'
      + '<p class="text-xs mt-1" style="color:var(--ink-muted);">One connected workflow from weekly meal planning to gut-health tracking.</p></div>'
      + '<div class="space-y-2.5">'
      + '<div class="p-3.5 rounded-2xl border flex gap-3 items-start" style="background:var(--bg-canvas); border-color:var(--border-subtle);">'
      + '<span class="text-xl">📅</span><div><p class="text-sm font-bold">1. Plan → Shop Automatically</p>'
      + '<p class="text-xs mt-0.5" style="color:var(--ink-muted);">Pick weekly meals sorted by what is already in your Pantry. One tap consolidates ingredients into your Shopping List.</p></div></div>'
      + '<div class="p-3.5 rounded-2xl border flex gap-3 items-start" style="background:var(--bg-canvas); border-color:var(--border-subtle);">'
      + '<span class="text-xl">🌿</span><div><p class="text-sm font-bold">2. Shop → Pantry Sync</p>'
      + '<p class="text-xs mt-0.5" style="color:var(--ink-muted);">Finish a shop to restock your Pantry with shelf-life dates. Tap "Cooked This" after dinner to auto-deduct used ingredients.</p></div></div>'
      + '<div class="p-3.5 rounded-2xl border flex gap-3 items-start" style="background:var(--bg-canvas); border-color:var(--border-subtle);">'
      + '<span class="text-xl">✨</span><div><p class="text-sm font-bold">3. Effortless Health Rings</p>'
      + '<p class="text-xs mt-0.5" style="color:var(--ink-muted);">Every cooked meal logs weekly Plant Points (30+ target), daily Biome Boosts, and Australian NHMRC fibre &amp; energy estimates.</p></div></div>'
      + '</div></div>';
    footer = '<button onclick="wizGo(2)" class="mh-btn-cta w-full py-3 text-sm mt-5">Customise My Kitchen →</button>';
  } else if (WIZARD.step === 2) {
    const prioRows = WIZARD.priorities.map(function(p, idx) {
      return '<div class="flex items-center justify-between px-3 py-2.5 rounded-xl border bg-white" style="border-color:var(--border-subtle);">'
        + '<div class="flex items-center gap-2.5"><span class="w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center text-white" style="background:var(--structure);">' + (idx + 1) + '</span>'
        + '<span class="text-xs font-semibold">' + esc(p) + '</span></div>'
        + '<div class="flex gap-1">'
        + '<button type="button" onclick="wizMovePriority(' + idx + ',-1)" class="px-2 py-1 rounded-lg text-xs border" style="border-color:var(--border-subtle);">↑</button>'
        + '<button type="button" onclick="wizMovePriority(' + idx + ',1)" class="px-2 py-1 rounded-lg text-xs border" style="border-color:var(--border-subtle);">↓</button>'
        + '</div></div>';
    }).join('');

    content = '<div class="space-y-4">'
      + '<div><h2 class="text-lg font-extrabold">Household &amp; Sourcing</h2>'
      + '<p class="text-xs mt-1" style="color:var(--ink-muted);">Set your default meal size and rank what matters most when shopping.</p></div>'
      + '<div class="p-3.5 rounded-2xl border flex items-center justify-between" style="background:var(--bg-canvas); border-color:var(--border-subtle);">'
      + '<div><p class="text-sm font-bold">Default Household Servings</p><p class="text-[11px]" style="color:var(--ink-muted);">Pre-fills new meal plan slots</p></div>'
      + '<div class="flex items-center gap-2.5">'
      + '<button type="button" onclick="WIZARD.servings=Math.max(1,WIZARD.servings-1);renderWizardStep()" class="w-8 h-8 rounded-full bg-white border font-bold" style="border-color:var(--border-subtle);">−</button>'
      + '<span class="font-extrabold text-base w-6 text-center">' + WIZARD.servings + '</span>'
      + '<button type="button" onclick="WIZARD.servings=Math.min(12,WIZARD.servings+1);renderWizardStep()" class="w-8 h-8 rounded-full bg-white border font-bold" style="border-color:var(--border-subtle);">+</button>'
      + '</div></div>'
      + '<div class="space-y-2"><p class="text-xs font-bold uppercase tracking-wide" style="color:var(--ink-muted);">Shopping Sourcing Priority Order</p>' + prioRows + '</div></div>';
    footer = '<div class="flex gap-2 mt-5"><button onclick="wizGo(1)" class="mh-btn-ghost w-1/3 py-3 text-sm">← Back</button>'
      + '<button onclick="wizGo(3)" class="mh-btn-cta w-2/3 py-3 text-sm">Next: Health Goals →</button></div>';
  } else if (WIZARD.step === 3) {
    const presetPills = Object.keys(NHMRC_PRESETS).map(function(name) {
      const act = WIZARD.preset === name ? 'is-active' : '';
      return '<button type="button" onclick="wizPickPreset(\'' + esc(name) + '\')" class="mh-pill px-3 py-1.5 text-[11px] ' + act + '">' + esc(name) + '</button>';
    }).join('');

    content = '<div class="space-y-4">'
      + '<div><h2 class="text-lg font-extrabold">Health &amp; Australian Baselines</h2>'
      + '<p class="text-xs mt-1" style="color:var(--ink-muted);">Benchmarked to NHMRC Australian guidelines. Adjust any target below.</p></div>'
      + '<div class="flex flex-wrap gap-1.5">' + presetPills + '</div>'
      + '<div class="grid grid-cols-2 gap-2.5 text-xs">'
      + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Weekly Plant Points</label><input type="number" min="10" max="60" value="' + WIZARD.plantPoints + '" onchange="WIZARD.plantPoints=Number(this.value)||30" class="mh-input w-full px-3 py-2 text-sm font-bold" /></div>'
      + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Daily Biome Boosts</label><input type="number" min="1" max="5" value="' + WIZARD.biomeBoosts + '" onchange="WIZARD.biomeBoosts=Number(this.value)||2" class="mh-input w-full px-3 py-2 text-sm font-bold" /></div>'
      + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Daily Fibre Target (g)</label><input type="number" min="15" max="70" value="' + WIZARD.fibreG + '" onchange="WIZARD.fibreG=Number(this.value)||30" class="mh-input w-full px-3 py-2 text-sm font-bold" /></div>'
      + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Daily Protein Target (g)</label><input type="number" min="30" max="220" value="' + WIZARD.proteinG + '" onchange="WIZARD.proteinG=Number(this.value)||64" class="mh-input w-full px-3 py-2 text-sm font-bold" /></div>'
      + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Daily Energy (kJ)</label><input type="number" step="100" value="' + WIZARD.energyKj + '" onchange="WIZARD.energyKj=Number(this.value)||8700;WIZARD.energyKcal=Math.round(WIZARD.energyKj/4.184);renderWizardStep()" class="mh-input w-full px-3 py-2 text-sm font-bold" /></div>'
      + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Daily Energy (kcal)</label><input type="number" step="50" value="' + WIZARD.energyKcal + '" onchange="WIZARD.energyKcal=Number(this.value)||2080;WIZARD.energyKj=Math.round(WIZARD.energyKcal*4.184);renderWizardStep()" class="mh-input w-full px-3 py-2 text-sm font-bold" /></div>'
      + '</div>'
      + '<label class="flex items-center justify-between p-3 rounded-xl border cursor-pointer" style="background:var(--bg-canvas); border-color:var(--border-subtle);">'
      + '<span class="text-xs font-semibold">Show Energy (kJ / kcal) Predictions</span>'
      + '<input type="checkbox" ' + (WIZARD.showCalories ? 'checked' : '') + ' onchange="WIZARD.showCalories=this.checked" class="w-4 h-4 accent-emerald-900" /></label></div>';
    footer = '<div class="flex gap-2 mt-5"><button onclick="wizGo(2)" class="mh-btn-ghost w-1/3 py-3 text-sm">← Back</button>'
      + '<button onclick="wizGo(4)" class="mh-btn-cta w-2/3 py-3 text-sm">Next: Recipes &amp; Filters →</button></div>';
  } else {
    const packCards = STARTER_PACKS.map(function(pk) {
      const sel = WIZARD.selectedPacks.includes(pk.id);
      return '<button type="button" onclick="wizTogglePack(\'' + pk.id + '\')" class="w-full text-left p-3 rounded-xl border flex items-start justify-between gap-2 transition" style="background:' + (sel ? 'var(--structure-soft)' : '#fff') + '; border-color:' + (sel ? 'var(--structure)' : 'var(--border-subtle)') + ';">'
        + '<div><p class="text-xs font-bold">' + esc(pk.title) + '</p><p class="text-[11px] mt-0.5" style="color:var(--ink-muted);">' + esc(pk.desc) + '</p></div>'
        + '<span class="text-xs font-bold">' + (sel ? '✓ Added' : '+ Add') + '</span></button>';
    }).join('');

    const pinChoices = [
      { slug: 'under-20m', label: 'Under 20m' },
      { slug: '8-plus-plants', label: '8+ Plant Points' },
      { slug: 'pantry-ready', label: 'Pantry Ready' },
      { slug: 'favorites', label: 'Favorites ★' }
    ].map(function(f) {
      const active = WIZARD.pinnedSlugs.includes(f.slug);
      return '<button type="button" onclick="wizTogglePin(\'' + f.slug + '\')" class="mh-pill px-3 py-1.5 text-xs ' + (active ? 'is-active' : '') + '">' + esc(f.label) + '</button>';
    }).join('');

    content = '<div class="space-y-4">'
      + '<div><h2 class="text-lg font-extrabold">Starter Packs &amp; Quick Filters</h2>'
      + '<p class="text-xs mt-1" style="color:var(--ink-muted);">' + (STATE.recipes.length > 0 ? 'You already have ' + STATE.recipes.length + ' recipes loaded! Optionally add starter packs below.' : 'Pick starter packs so your cookbook launches ready to cook.') + '</p></div>'
      + '<div class="space-y-2">' + packCards + '</div>'
      + '<div class="space-y-2 pt-1"><p class="text-xs font-bold uppercase tracking-wide" style="color:var(--ink-muted);">Pin Quick Filters Under "All"</p>'
      + '<div class="flex flex-wrap gap-1.5">' + pinChoices + '</div></div></div>';
    footer = '<div class="flex gap-2 mt-5"><button onclick="wizGo(3)" class="mh-btn-ghost w-1/3 py-3 text-sm">← Back</button>'
      + '<button onclick="finishOnboarding()" class="mh-btn-cta w-2/3 py-3 text-sm">Launch myhome-kitchen ✓</button></div>';
  }

  body.innerHTML = header + content + footer;
}

async function finishOnboarding() {
  startLoading('Saving your kitchen setup...', 50, true);
  try {
    const settingsPayload = {
      household_id: HOUSEHOLD.id,
      default_servings: WIZARD.servings,
      sourcing_priorities: WIZARD.priorities,
      health_preset: WIZARD.preset,
      target_plant_points: WIZARD.plantPoints,
      target_biome_boosts: WIZARD.biomeBoosts,
      target_energy_kj: WIZARD.energyKj,
      target_energy_kcal: WIZARD.energyKcal,
      target_fibre_g: WIZARD.fibreG,
      target_protein_g: WIZARD.proteinG,
      show_calorie_predictions: WIZARD.showCalories,
      updated_at: new Date().toISOString()
    };

    const { error: setErr } = await sb.from('household_settings').upsert(settingsPayload, { onConflict: 'household_id' });
    if (setErr) throw setErr;
    SETTINGS = Object.assign({}, SETTINGS || {}, settingsPayload);

    // Update pinned quick filters
    const smartFilters = STATE.filters.filter(f => f.filter_type === 'smart');
    for (let i = 0; i < smartFilters.length; i++) {
      const f = smartFilters[i];
      const shouldPin = WIZARD.pinnedSlugs.includes(f.slug);
      if (Boolean(f.is_pinned) !== shouldPin) {
        await sb.from('recipe_filters').update({ is_pinned: shouldPin }).eq('id', f.id);
      }
    }

    // Seed selected starter recipe packs (skipping duplicates)
    const existingNames = new Set(STATE.recipes.map(r => normTag(r.recipe_name)));
    const toInsert = [];
    STARTER_PACKS.forEach(function(pk) {
      if (!WIZARD.selectedPacks.includes(pk.id)) return;
      pk.recipes.forEach(function(r) {
        if (existingNames.has(normTag(r.recipe_name))) return;
        const nutr = analyzeRecipeNutrition(r);
        toInsert.push(Object.assign({}, r, {
          household_id: HOUSEHOLD.id,
          author_id: USER.id,
          author_name: (PROFILE && PROFILE.display_name) || 'Kitchen',
          plant_points: nutr.total_plant_points,
          plant_items: nutr.plant_entries,
          biome_boosts: nutr.biome_boosts,
          nutrition_per_serve: nutr
        }));
      });
    });
    if (toInsert.length > 0) {
      const { error: insErr } = await sb.from('recipes').insert(toInsert);
      if (insErr) throw insErr;
    }

    // Mark onboarding completed
    const { error: memErr } = await sb.from('household_members')
      .update({ onboarding_completed: true })
      .eq('user_id', USER.id);
    if (memErr) throw memErr;
    PROFILE.onboarding_completed = true;

    closeWizard();
    await loadAll();
    maybeShowCoachMark();
    showToast('Welcome to myhome-kitchen! Setup saved ✓', 'accent');
  } catch (err) {
    showToast('Setup Error: ' + (err.message || err), 'error');
  } finally {
    stopLoading();
  }
}
