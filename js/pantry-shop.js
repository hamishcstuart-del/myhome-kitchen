/* ============================================================
   myhome-kitchen — Pantry, Shop & Price Watch (Milestone 4C-1)
   ============================================================ */

const PANTRY_GROUPS = [
  { id: 'fridge',  label: 'Fridge & Fresh',    defaultLoc: 'Fridge (Use First)', match: /(fridge|garden|fresh|produce)/i },
  { id: 'pantry',  label: 'Pantry Staples',    defaultLoc: 'Pantry Staples',     match: /(pantry|bakery|grocer)/i },
  { id: 'spices',  label: 'Spices & Ferments', defaultLoc: 'Spices & Herbs',     match: /(spice|herb|ferment)/i },
  { id: 'freezer', label: 'Freezer',           defaultLoc: 'Freezer Stash',      match: /(freez|frozen)/i }
];

const SHOP_AISLE_WALK = ['Produce', 'Fridge & Meat', 'Bakery', 'Pantry', 'Spices & Herbs', 'Groceries', 'Household'];

let PANTRY_QR = null;
let RECEIPT_STAGING = { store: 'Woolworths', items: [] };
let PANTRY_SEARCH = '';

// Safely stop barcode scanner whenever modal closes (preserving Studio Plate's hook)
const _prevCloseModalForPantry = window.closeModal;
window.closeModal = function() {
  stopPantryBarcodeScanner();
  if (typeof _prevCloseModalForPantry === 'function') _prevCloseModalForPantry();
};

function stopPantryBarcodeScanner() {
  if (PANTRY_QR) {
    const q = PANTRY_QR;
    PANTRY_QR = null;
    q.stop().catch(function() {}).finally(function() {
      try { q.clear(); } catch (e) {}
    });
  }
}

function escJs(str) {
  return String(str || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');
}

function addDaysBrisbane(days) {
  const base = getBrisbaneToday().split('-').map(Number);
  const d = new Date(base[0], base[1] - 1, base[2]);
  d.setDate(d.getDate() + days);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function defaultExpiryForAisle(aisle) {
  const a = normTag(aisle);
  if (a.includes('produce')) return addDaysBrisbane(5);
  if (a.includes('bakery')) return addDaysBrisbane(4);
  if (a.includes('fridge') || a.includes('meat')) return addDaysBrisbane(7);
  if (a.includes('spice')) return addDaysBrisbane(365);
  return addDaysBrisbane(180);
}

function mapLocationToGroupId(loc) {
  const s = String(loc || '');
  for (let i = 0; i < PANTRY_GROUPS.length; i++) {
    if (PANTRY_GROUPS[i].match.test(s)) return PANTRY_GROUPS[i].id;
  }
  return 'pantry';
}

/* ==================== UNIT-PRICE NORMALIZER (TESLER'S LAW) ==================== */

function cleanCoreIngredientName(raw) {
  return String(raw || '')
    .replace(/\([^)]*\)/g, '')
    .replace(/^\s*(?:\d+(?:\.\d+)?\s*x\s*)?[\d.,\/¼½¾]+\s*(g|kg|ml|l|tbsp|tsp|cup|cups|clove|cloves|can|cans|tin|tins|bunch|bunches|pack|packs|pkt|slice|slices|jar|jars|pk|ea|each|x)?\s+/i, '')
    .split(',')[0]
    .trim();
}

function guessBaseUnitForItem(name) {
  const low = normTag(name);
  if (/(oil|evoo|milk|vinegar|passata|sauce|honey|syrup|stock|cream|juice|kefir|kombucha)/.test(low)) return 'L';
  if (/(tablet|paper|bag|roll|foil|wrap|egg|tin|can|loaf|bunch|sponge|soap)/.test(low)) return 'each';
  return 'kg';
}

function guessStorageTypeForItem(name) {
  const low = normTag(name);
  if (/(tablet|paper|bag|roll|foil|wrap|soap|detergent|sponge|clean)/.test(low)) return 'household';
  if (/(meat|mince|chicken|beef|pork|lamb|salmon|fish|prawn|halloumi|butter|berries|peas|sausage)/.test(low)) return 'freezer';
  return 'pantry_long_life';
}

function parsePackSizeToBase(packSizeStr, baseUnit) {
  const s = String(packSizeStr || '').trim().toLowerCase();
  if (!s) return 1;

  const multi = s.match(/(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)\s*(g|kg|ml|l|pk|pack|ea|each)?/);
  let num = 1;
  let unit = '';
  if (multi) {
    num = parseFloat(multi[1]) * parseFloat(multi[2]);
    unit = multi[3] || '';
  } else {
    const m = s.match(/(\d+(?:\.\d+)?)\s*(g|kg|ml|l|pk|pack|tabs?|tablets?|rolls?|eggs?|ea|each)?/);
    if (!m) return 1;
    num = parseFloat(m[1]);
    unit = m[2] || '';
  }
  if (!num || num <= 0) return 1;

  if (baseUnit === 'kg') {
    if (unit === 'g') return num / 1000;
    if (unit === 'kg') return num;
    return num >= 20 ? num / 1000 : num;
  }
  if (baseUnit === 'L') {
    if (unit === 'ml') return num / 1000;
    if (unit === 'l') return num;
    return num >= 20 ? num / 1000 : num;
  }
  return num; // 'each'
}

function calcNormalizedUnitPrice(packPrice, packSizeStr, baseUnit) {
  const price = parseFloat(packPrice);
  if (isNaN(price) || price <= 0) return null;
  const qtyInBase = parsePackSizeToBase(packSizeStr, baseUnit || 'kg');
  return Math.round((price / Math.max(0.001, qtyInBase)) * 100) / 100;
}

function findWatchItemByName(rawName) {
  const clean = normTag(cleanCoreIngredientName(rawName));
  if (!clean) return null;
  return STATE.priceWatch.find(function(w) {
    const wn = normTag(w.item_name);
    return wn === clean || (wn.length > 3 && clean.includes(wn)) || (clean.length > 3 && wn.includes(clean));
  }) || null;
}

function getSourcingBadgeForItem(itemName, aisle, existingBadge) {
  if (existingBadge) return existingBadge;
  const s = SETTINGS || {};
  const overrides = s.category_overrides || {};
  const low = normTag(itemName);
  const aLow = normTag(aisle);

  if (low.includes('egg') && overrides.eggs) return overrides.eggs;
  if (/(chicken|beef|pork|lamb|meat|mince|steak|sausage)/.test(low) && overrides.meat) return overrides.meat;
  if (/(milk|butter|yoghurt|yogurt|cheese|cream|halloumi)/.test(low) && overrides.dairy) return overrides.dairy;
  if (aLow.includes('produce') && overrides.produce) return overrides.produce;
  if (/(olive oil|evoo|honey)/.test(low) && overrides.pantry) return overrides.pantry;

  // Fall back to sensible defaults aligned with top Sourcing Priority
  const topPrio = Array.isArray(s.sourcing_priorities) && s.sourcing_priorities[0] ? s.sourcing_priorities[0] : '';
  if (low.includes('egg') || /(chicken|pork)/.test(low)) return 'Free-Range';
  if (/(olive oil|evoo|honey|butter|milk)/.test(low) && topPrio.toLowerCase().includes('australian')) return 'Australian Grown';
  if (aLow.includes('produce') && topPrio.toLowerCase().includes('organic')) return 'Organic';
  return '';
}

function calcShopPackInfo(item) {
  const clean = normTag(cleanCoreIngredientName(item.item));
  const pb = STATE.priceBook.find(p => normTag(p.item) === clean);
  const watch = findWatchItemByName(item.item);
  const packSize = (pb && pb.pack_size) || (watch && watch.current_pack_size) || '';

  let packs = Number(item.pack_count) || 1;
  if (packs <= 1 && packSize && item.quantity_value && item.quantity_unit) {
    const baseUnit = item.quantity_unit === 'ml' || item.quantity_unit === 'l' ? 'L' : (item.quantity_unit === 'g' || item.quantity_unit === 'kg' ? 'kg' : 'each');
    const needBase = parsePackSizeToBase(item.quantity_value + item.quantity_unit, baseUnit);
    const packBase = parsePackSizeToBase(packSize, baseUnit);
    if (packBase > 0 && needBase > packBase) {
      packs = Math.ceil(needBase / packBase);
    }
  }

  let unitPriceLabel = item.unit_price_label || '';
  if (!unitPriceLabel && watch && watch.current_unit_price) {
    unitPriceLabel = '$' + Number(watch.current_unit_price).toFixed(2) + '/' + watch.base_unit;
  } else if (!unitPriceLabel && pb) {
    const prices = [pb.woolworths_price, pb.coles_price, pb.aldi_price, pb.other_cheaper_price]
      .map(Number).filter(v => !isNaN(v) && v > 0);
    if (prices.length > 0) {
      const best = Math.min.apply(null, prices);
      const bu = guessBaseUnitForItem(clean);
      const normP = packSize ? calcNormalizedUnitPrice(best, packSize, bu) : null;
      unitPriceLabel = normP ? ('$' + normP.toFixed(2) + '/' + bu) : ('$' + best.toFixed(2));
    }
  }

  return { packs: packs, packSize: packSize, unitPriceLabel: unitPriceLabel, watch: watch };
}

/* ==================== 1. UPGRADED PANTRY TAB ==================== */

function findRecipesForExpiringItem(itemName) {
  UI.recipeScope = 'mine';
  UI.tier1 = 'all';
  UI.tier2 = '';
  UI.smartFilterSlug = '';
  UI.recipeSearch = cleanCoreIngredientName(itemName) || itemName;
  setTab('recipes');
  showToast('Showing recipes using "' + UI.recipeSearch + '" 🌱');
}

function renderPantryView(app) {
  const urgent = STATE.inventory.filter(function(i) {
    const d = daysUntilExpiry(i.expiry_date);
    return i.status !== 'Low / Out' && d !== null && d <= 3;
  }).sort((a, b) => (daysUntilExpiry(a.expiry_date) ?? 99) - (daysUntilExpiry(b.expiry_date) ?? 99));

  const eatMeFirstBanner = urgent.length > 0
    ? '<div class="rounded-2xl p-3.5 space-y-2.5" style="background:var(--accent-soft); border:1px solid #F5CFC3;">'
      + '<div class="flex items-start justify-between gap-2">'
      + '<div><p class="text-xs font-extrabold" style="color:#B44D32;">🔥 Eat Me First (' + urgent.length + ' expiring within 3 days)</p>'
      + '<p class="text-[11px] mt-0.5" style="color:var(--ink-muted);">Tap an item to find matching recipes immediately:</p></div>'
      + '<button onclick="findRecipesForExpiringItem(\'' + escJs(urgent[0].item) + '\')" class="mh-pill is-accent px-3 py-1 text-[11px] shrink-0">Find Recipes</button></div>'
      + '<div class="flex flex-wrap gap-1.5">'
      + urgent.slice(0, 6).map(function(u) {
        const d = daysUntilExpiry(u.expiry_date);
        const tag = d < 0 ? 'Exp' : (d === 0 ? 'Today' : d + 'd');
        return '<button onclick="findRecipesForExpiringItem(\'' + escJs(u.item) + '\')" class="mh-pill px-2.5 py-1 text-[11px] bg-white" style="border-color:#F5CFC3; color:#B44D32;">' + esc(u.item) + ' · ' + tag + '</button>';
      }).join('')
      + '</div></div>'
    : '';

  const q = normTag(PANTRY_SEARCH);
  const visibleInv = q
    ? STATE.inventory.filter(i => normTag(i.item + ' ' + i.notes + ' ' + i.location).includes(q))
    : STATE.inventory;

  const accordions = PANTRY_GROUPS.map(function(grp) {
    const items = visibleInv
      .filter(i => mapLocationToGroupId(i.location) === grp.id)
      .sort(function(a, b) {
        const da = daysUntilExpiry(a.expiry_date);
        const db = daysUntilExpiry(b.expiry_date);
        return (da !== null ? da : 9999) - (db !== null ? db : 9999);
      });

    return '<details open class="mh-card overflow-hidden">'
      + '<summary class="px-4 py-3 text-xs font-extrabold uppercase tracking-wider cursor-pointer flex items-center justify-between" style="color:var(--structure); background:var(--bg-canvas);">'
      + '<span>' + esc(grp.label) + '</span>'
      + '<span class="mh-badge">' + items.length + '</span></summary>'
      + (items.length === 0
        ? '<p class="px-4 py-3 text-xs" style="color:var(--ink-muted);">No items in ' + esc(grp.label) + ' yet.</p>'
        : '<div class="divide-y" style="border-color:var(--border-subtle);">' + items.map(function(it) {
            const d = daysUntilExpiry(it.expiry_date);
            let expBadge = '';
            if (d !== null) {
              if (d <= 0) expBadge = '<span class="mh-badge mh-badge-solid-accent">Expired</span>';
              else if (d <= 3) expBadge = '<span class="mh-badge mh-badge-solid-accent">' + d + 'd left</span>';
              else if (d <= 7) expBadge = '<span class="mh-badge mh-badge-accent">' + d + 'd left</span>';
              else expBadge = '<span class="mh-badge mh-badge-muted">Exp ' + esc(it.expiry_date) + '</span>';
            }
            const qtyLabel = (it.quantity_value !== null && it.quantity_value !== undefined && it.quantity_value !== '')
              ? '<span class="mh-badge">' + esc(it.quantity_value) + (it.quantity_unit ? ' ' + esc(it.quantity_unit) : '') + '</span>'
              : '';
            const watched = Boolean(findWatchItemByName(it.item));
            const statusStyle = it.status === 'Low / Out'
              ? 'background:#FEE2E2; color:#991B1B;'
              : (it.status === 'Use This Week' ? 'background:var(--accent-soft); color:#B44D32;' : 'background:var(--structure-soft); color:var(--structure);');

            return '<div class="px-4 py-3 space-y-2">'
              + '<div class="flex items-start justify-between gap-2">'
              + '<div class="min-w-0 flex-1">'
              + '<div class="flex items-center gap-1.5 flex-wrap">'
              + '<p class="text-sm font-bold truncate">' + esc(it.item) + '</p>'
              + (it.is_staple ? '<span class="mh-badge mh-badge-muted">Staple</span>' : '')
              + '</div>'
              + '<div class="flex flex-wrap gap-1 mt-1">' + qtyLabel + expBadge
              + (it.notes ? '<span class="text-[11px]" style="color:var(--ink-muted);">' + esc(it.notes) + '</span>' : '')
              + '</div></div>'
              + '<div class="flex items-center gap-1 shrink-0">'
              + '<button onclick="cyclePantryStatus(\'' + it.id + '\')" class="px-2.5 py-1 rounded-full text-[10px] font-bold" style="' + statusStyle + '">' + esc(it.status || 'In Stock') + '</button>'
              + '<button onclick="openEditPantryItem(\'' + it.id + '\')" class="px-2 py-1 rounded-lg text-xs" style="color:var(--ink-muted);" title="Edit quantity, expiry & staple">✏️</button>'
              + '<button onclick="deletePantryItem(\'' + it.id + '\')" class="px-1.5 py-1 rounded-lg text-xs" style="color:var(--ink-muted);" title="Remove">🗑️</button>'
              + '</div></div>'
              + '<div class="flex items-center justify-between gap-2 pt-1 text-[11px]">'
              + '<div class="flex items-center gap-1.5">'
              + '<button onclick="toggleStapleFlag(\'' + it.id + '\')" class="mh-pill px-2.5 py-0.5 text-[10px] ' + (it.is_staple ? 'is-active' : '') + '">' + (it.is_staple ? '✓ Staple' : '+ Staple') + '</button>'
              + '<button onclick="toggleWatchPriceForItem(\'' + escJs(it.item) + '\')" class="mh-pill px-2.5 py-0.5 text-[10px] ' + (watched ? 'is-accent' : '') + '">' + (watched ? '👁 Watching' : '👁 Watch Price') + '</button>'
              + '</div>'
              + '<input type="date" value="' + esc(it.expiry_date || '') + '" onchange="updatePantryExpiry(\'' + it.id + '\', this.value)" class="mh-input px-2 py-0.5 text-[11px]" />'
              + '</div></div>';
          }).join('') + '</div>')
      + '</details>';
  }).join('');

  const dealCount = STATE.priceWatch.filter(w => w.is_stock_up_deal).length;

  app.innerHTML = eatMeFirstBanner
    + '<div class="flex items-center justify-between gap-2">'
    + '<div><h2 class="text-base font-extrabold">Pantry &amp; Stock</h2>'
    + '<p class="text-xs" style="color:var(--ink-muted);">' + STATE.inventory.length + ' items tracked · Auto-deducts when you cook</p></div>'
    + '<button onclick="openPriceWatchDrawer()" class="mh-pill ' + (dealCount > 0 ? 'is-accent' : '') + ' px-3 py-1.5 text-xs shrink-0">👁 Price Watch' + (dealCount > 0 ? ' (' + dealCount + ')' : '') + '</button></div>'

    + '<div class="grid grid-cols-3 gap-2">'
    + '<button onclick="openPantryBarcodeModal()" class="mh-btn-primary p-3 text-left space-y-0.5">'
    + '<p class="text-xs font-bold">🏁 Barcode</p><p class="text-[10px] opacity-80">Scan product</p></button>'
    + '<label class="mh-btn-cta p-3 text-left space-y-0.5 cursor-pointer">'
    + '<p class="text-xs font-bold">🧾 Receipt</p><p class="text-[10px] opacity-90">Photo or PDF</p>'
    + '<input type="file" accept="image/*,application/pdf,.pdf" onchange="handlePantryReceiptUpload(event)" class="hidden" /></label>'
    + '<label class="mh-btn-ghost p-3 text-left space-y-0.5 cursor-pointer">'
    + '<p class="text-xs font-bold">📷 Photo</p><p class="text-[10px]" style="color:var(--ink-muted);">Fridge / shelf</p>'
    + '<input type="file" accept="image/*" capture="environment" onchange="handlePantryPhotoScan(event)" class="hidden" /></label></div>'

    + '<div class="mh-card p-3 space-y-2">'
    + '<div class="flex gap-2">'
    + '<input id="quickPantryName" placeholder="Quick-add item (e.g. Chicken Breast, EVOO)..." onkeydown="if(event.key===\'Enter\') addQuickPantryItem()" class="mh-input flex-1 px-3 py-2 text-xs" />'
    + '<button onclick="addQuickPantryItem()" class="mh-btn-primary px-4 text-xs">+ Add</button></div>'
    + '<div class="grid grid-cols-4 gap-1.5">'
    + '<select id="quickPantryLoc" class="mh-input col-span-2 px-2 py-1.5 text-xs">'
    + '<option value="Fridge (Use First)">Fridge &amp; Fresh</option>'
    + '<option value="Pantry Staples">Pantry Staples</option>'
    + '<option value="Spices & Herbs">Spices &amp; Ferments</option>'
    + '<option value="Freezer Stash">Freezer</option></select>'
    + '<input id="quickPantryQty" type="number" step="any" min="0" placeholder="Qty" class="mh-input px-2 py-1.5 text-xs" />'
    + '<input id="quickPantryUnit" placeholder="g/mL/ea" class="mh-input px-2 py-1.5 text-xs" /></div>'
    + '<div class="flex items-center justify-between gap-2 text-xs">'
    + '<label class="flex items-center gap-1.5 cursor-pointer" style="color:var(--ink-muted);"><input id="quickPantryStaple" type="checkbox" class="accent-emerald-900" /><span>Mark as Staple</span></label>'
    + '<div class="flex items-center gap-1.5"><span class="text-[11px]" style="color:var(--ink-muted);">Exp:</span>'
    + '<input id="quickPantryExp" type="date" class="mh-input px-2 py-1 text-xs" /></div></div></div>'

    + '<input type="search" value="' + esc(PANTRY_SEARCH) + '" oninput="PANTRY_SEARCH=this.value;renderApp()" placeholder="Filter pantry stock..." class="mh-input w-full px-3.5 py-2 text-xs" />'
    + '<div class="space-y-3">' + accordions + '</div>';
}

async function addQuickPantryItem() {
  const item = document.getElementById('quickPantryName').value.trim();
  const loc = document.getElementById('quickPantryLoc').value;
  const qtyRaw = document.getElementById('quickPantryQty').value;
  const unit = document.getElementById('quickPantryUnit').value.trim();
  const staple = document.getElementById('quickPantryStaple').checked;
  const exp = document.getElementById('quickPantryExp').value;
  if (!item) return;

  const { error } = await sb.from('inventory').insert({
    household_id: HOUSEHOLD.id,
    location: loc,
    item: item,
    quantity_value: qtyRaw !== '' ? Number(qtyRaw) : null,
    quantity_unit: unit,
    is_staple: staple,
    status: loc === 'Fridge (Use First)' ? 'Use This Week' : 'In Stock',
    expiry_date: exp || '',
    notes: 'Added via Pantry',
    item_type: 'food',
    source: 'kitchen'
  });
  if (error) { showToast(error.message, 'error'); return; }
  await loadAll();
  showToast('Added "' + item + '" to Pantry ✓');
}

async function cyclePantryStatus(id) {
  const it = STATE.inventory.find(x => x.id === id);
  if (!it) return;
  const order = ['In Stock', 'Use This Week', 'Low / Out'];
  const next = order[(order.indexOf(it.status) + 1) % order.length];
  it.status = next;
  renderApp();
  await sb.from('inventory').update({ status: next, updated_at: new Date().toISOString() }).eq('id', id);
}

async function toggleStapleFlag(id) {
  const it = STATE.inventory.find(x => x.id === id);
  if (!it) return;
  it.is_staple = !it.is_staple;
  renderApp();
  await sb.from('inventory').update({ is_staple: it.is_staple, updated_at: new Date().toISOString() }).eq('id', id);
}

async function updatePantryExpiry(id, val) {
  const it = STATE.inventory.find(x => x.id === id);
  if (it) it.expiry_date = val;
  renderApp();
  await sb.from('inventory').update({ expiry_date: val, updated_at: new Date().toISOString() }).eq('id', id);
}

function openEditPantryItem(id) {
  const it = STATE.inventory.find(x => x.id === id);
  if (!it) return;
  const html = '<div class="space-y-3 text-xs">'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Item Name</label>'
    + '<input id="epName" value="' + esc(it.item) + '" class="mh-input w-full px-3 py-2 text-sm font-semibold" /></div>'
    + '<div class="grid grid-cols-3 gap-2">'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Quantity</label><input id="epQty" type="number" step="any" min="0" value="' + esc(it.quantity_value ?? '') + '" class="mh-input w-full px-2.5 py-2 text-xs" /></div>'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Unit</label><input id="epUnit" value="' + esc(it.quantity_unit || '') + '" placeholder="g / mL / ea" class="mh-input w-full px-2.5 py-2 text-xs" /></div>'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Expiry</label><input id="epExp" type="date" value="' + esc(it.expiry_date || '') + '" class="mh-input w-full px-2 py-2 text-xs" /></div></div>'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Category</label>'
    + '<select id="epLoc" class="mh-input w-full px-2.5 py-2 text-xs">'
    + PANTRY_GROUPS.map(g => '<option value="' + g.defaultLoc + '"' + (mapLocationToGroupId(it.location) === g.id ? ' selected' : '') + '>' + g.label + '</option>').join('')
    + '</select></div>'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Notes</label><input id="epNotes" value="' + esc(it.notes || '') + '" class="mh-input w-full px-3 py-2 text-xs" /></div>'
    + '<button onclick="saveEditPantryItem(\'' + it.id + '\')" class="mh-btn-cta w-full py-2.5 text-xs">Save Changes</button></div>';
  openModal('Edit Pantry Item', html);
}

async function saveEditPantryItem(id) {
  const qtyRaw = document.getElementById('epQty').value;
  const payload = {
    item: document.getElementById('epName').value.trim(),
    quantity_value: qtyRaw !== '' ? Number(qtyRaw) : null,
    quantity_unit: document.getElementById('epUnit').value.trim(),
    expiry_date: document.getElementById('epExp').value,
    location: document.getElementById('epLoc').value,
    notes: document.getElementById('epNotes').value.trim(),
    updated_at: new Date().toISOString()
  };
  if (!payload.item) return;
  const { error } = await sb.from('inventory').update(payload).eq('id', id);
  if (error) { showToast(error.message, 'error'); return; }
  closeModal();
  await loadAll();
  showToast('Pantry item updated ✓');
}

/* ==================== BARCODE, RECEIPT & PHOTO SCANNERS ==================== */

function openPantryBarcodeModal() {
  const html = '<div class="space-y-3">'
    + '<div id="pantryBarcodeReader" class="w-full rounded-xl overflow-hidden bg-black min-h-[210px]"></div>'
    + '<p id="pantryBarcodeStatus" class="text-xs text-center" style="color:var(--ink-muted);">Starting camera...</p>'
    + '<div class="flex gap-2 pt-2 border-t" style="border-color:var(--border-subtle);">'
    + '<input id="manualPantryBarcode" type="text" inputmode="numeric" placeholder="Or type barcode number..." class="mh-input flex-1 px-3 py-2 text-xs" />'
    + '<button onclick="lookupPantryBarcode(document.getElementById(\'manualPantryBarcode\').value)" class="mh-btn-primary px-3.5 text-xs">Lookup</button></div></div>';
  openModal('🏁 Scan Product Barcode', html);

  setTimeout(function() {
    try {
      PANTRY_QR = new Html5Qrcode('pantryBarcodeReader');
      PANTRY_QR.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 120 } },
        function(code) { lookupPantryBarcode(code); },
        function() {}
      ).then(function() {
        const st = document.getElementById('pantryBarcodeStatus');
        if (st) st.textContent = 'Point camera at a supermarket barcode...';
      }).catch(function() {
        const st = document.getElementById('pantryBarcodeStatus');
        if (st) st.textContent = 'Camera unavailable — enter barcode digits below.';
      });
    } catch (e) {}
  }, 100);
}

async function lookupPantryBarcode(code) {
  const clean = String(code || '').replace(/\D/g, '');
  if (!clean) return;
  stopPantryBarcodeScanner();
  startLoading('Looking up barcode ' + clean + '...', 45, true);
  try {
    const res = await workerPost('lookupBarcode', { barcode: clean });
    closeModal();
    if (res && res.found) {
      await sb.from('inventory').insert({
        household_id: HOUSEHOLD.id,
        location: res.location || 'Pantry Staples',
        item: res.item,
        status: res.location === 'Fridge (Use First)' ? 'Use This Week' : 'In Stock',
        notes: res.quantity ? ('Scanned · ' + res.quantity) : 'Scanned barcode',
        item_type: 'food',
        source: 'kitchen'
      });
      await loadAll();
      showToast('Added "' + res.item + '" ✓', 'accent');
    } else {
      showToast('Barcode ' + clean + ' not found — add manually.', 'error');
    }
  } catch (err) {
    closeModal();
    showToast('Barcode Error: ' + err.message, 'error');
  } finally {
    stopLoading();
  }
}

function handlePantryPhotoScan(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  e.target.value = '';
  startLoading('Scanning fridge/shelf photo with Gemini...', 40, true);
  const reader = new FileReader();
  reader.onload = async function() {
    try {
      const res = await workerPost('scanFridgeItems', { base64: reader.result.split(',')[1], mimeType: file.type });
      const detected = (res && Array.isArray(res.items)) ? res.items : [];
      if (detected.length > 0) {
        const rows = detected.map(d => ({
          household_id: HOUSEHOLD.id,
          location: d.source || 'Fridge (Use First)',
          item: d.item,
          status: d.status || 'Use This Week',
          notes: d.notes || 'Photo scan',
          expiry_date: d.expiry || '',
          item_type: 'food',
          source: 'kitchen'
        }));
        await sb.from('inventory').insert(rows);
        await loadAll();
      }
      showToast('Added ' + detected.length + ' items from photo ✓', 'accent');
    } catch (err) {
      showToast('Scan Error: ' + err.message, 'error');
    } finally {
      stopLoading();
    }
  };
  reader.readAsDataURL(file);
}

function handlePantryReceiptUpload(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  e.target.value = '';
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');
  const mimeType = isPdf ? 'application/pdf' : (file.type || 'image/jpeg');

  startLoading('Parsing receipt & unit prices...', 35, true);
  const reader = new FileReader();
  reader.onload = async function() {
    try {
      const res = await workerPost('scanReceiptPhoto', { base64: reader.result.split(',')[1], mimeType: mimeType });
      const rawStore = String((res && res.store) || 'Woolworths');
      let store = 'Other';
      if (/wool/i.test(rawStore)) store = 'Woolworths';
      else if (/coles/i.test(rawStore)) store = 'Coles';
      else if (/aldi/i.test(rawStore)) store = 'Aldi';

      const items = (res && Array.isArray(res.items) ? res.items : []).map(it => ({
        selected: true,
        item: String(it.item || '').trim(),
        location: it.location || 'Pantry Staples',
        expiry: /^\d{4}-\d{2}-\d{2}$/.test(String(it.expiry || '')) ? it.expiry : '',
        price: typeof it.price === 'number' ? it.price : null,
        packSize: String(it.packSize || '').trim()
      })).filter(it => it.item);

      if (items.length === 0) { showToast('No grocery items detected on receipt.', 'error'); return; }
      RECEIPT_STAGING = { store: store, items: items };
      renderReceiptStagingModal();
    } catch (err) {
      showToast('Receipt Error: ' + err.message, 'error');
    } finally {
      stopLoading();
    }
  };
  reader.readAsDataURL(file);
}

function renderReceiptStagingModal() {
  const html = '<div class="space-y-3 text-xs">'
    + '<div class="flex items-center justify-between p-2.5 rounded-xl border" style="background:var(--bg-canvas); border-color:var(--border-subtle);">'
    + '<span class="font-bold">Store: ' + esc(RECEIPT_STAGING.store) + '</span>'
    + '<span class="mh-badge">Auto-logs Price Watch history</span></div>'
    + '<div class="space-y-2 max-h-[50vh] overflow-y-auto pr-0.5">'
    + RECEIPT_STAGING.items.map(function(it, idx) {
      return '<div class="p-2.5 rounded-xl border bg-white space-y-1.5" style="border-color:var(--border-subtle);">'
        + '<div class="flex items-center gap-2">'
        + '<input type="checkbox" ' + (it.selected ? 'checked' : '') + ' onchange="RECEIPT_STAGING.items[' + idx + '].selected=this.checked" class="accent-emerald-900" />'
        + '<input value="' + esc(it.item) + '" oninput="RECEIPT_STAGING.items[' + idx + '].item=this.value" class="mh-input flex-1 px-2 py-1 text-xs font-semibold" />'
        + (it.price !== null ? '<span class="mh-badge">$' + it.price.toFixed(2) + '</span>' : '')
        + '</div>'
        + '<div class="grid grid-cols-2 gap-1.5 pl-5">'
        + '<select onchange="RECEIPT_STAGING.items[' + idx + '].location=this.value" class="mh-input px-2 py-1 text-[11px]">'
        + PANTRY_GROUPS.map(g => '<option value="' + g.defaultLoc + '"' + (mapLocationToGroupId(it.location) === g.id ? ' selected' : '') + '>' + g.label + '</option>').join('')
        + '</select>'
        + '<input type="date" value="' + esc(it.expiry) + '" onchange="RECEIPT_STAGING.items[' + idx + '].expiry=this.value" class="mh-input px-2 py-1 text-[11px]" />'
        + '</div></div>';
    }).join('') + '</div>'
    + '<button onclick="confirmPantryReceiptImport()" class="mh-btn-cta w-full py-3 text-xs">Add Selected to Pantry &amp; Sync Prices</button></div>';
  openModal('🧾 Review Receipt (' + RECEIPT_STAGING.items.length + ' items)', html);
}

async function confirmPantryReceiptImport() {
  const chosen = RECEIPT_STAGING.items.filter(i => i.selected && i.item.trim());
  if (chosen.length === 0) { closeModal(); return; }
  startLoading('Restocking Pantry & logging prices...', 50, true);
  try {
    const invRows = chosen.map(it => ({
      household_id: HOUSEHOLD.id,
      location: it.location,
      item: it.item.trim(),
      status: mapLocationToGroupId(it.location) === 'fridge' ? 'Use This Week' : 'In Stock',
      notes: 'Receipt (' + RECEIPT_STAGING.store + ')' + (it.packSize ? ' · ' + it.packSize : ''),
      expiry_date: it.expiry || '',
      item_type: 'food',
      source: 'kitchen'
    }));
    await sb.from('inventory').insert(invRows);

    // Log price_history for any watched items present on this receipt
    const historyRows = [];
    chosen.forEach(function(it) {
      if (it.price === null) return;
      const w = findWatchItemByName(it.item);
      if (!w) return;
      const normP = calcNormalizedUnitPrice(it.price, it.packSize || w.current_pack_size || '1', w.base_unit);
      if (normP) {
        historyRows.push({
          household_id: HOUSEHOLD.id,
          watch_item_id: w.id,
          retailer: RECEIPT_STAGING.store,
          pack_size: it.packSize || w.current_pack_size || '',
          pack_price: it.price,
          normalized_unit_price: normP,
          is_special: false
        });
      }
    });
    if (historyRows.length > 0) await sb.from('price_history').insert(historyRows);

    closeModal();
    await loadAll();
    showToast('Added ' + chosen.length + ' items' + (historyRows.length ? ' & logged ' + historyRows.length + ' watched prices' : '') + ' ✓', 'accent');
  } catch (err) {
    showToast('Receipt Save Error: ' + err.message, 'error');
  } finally {
    stopLoading();
  }
}

/* ==================== 2. UPGRADED SHOP TAB ==================== */

function renderShopView(app) {
  const stockUpDeals = STATE.priceWatch.filter(w => w.is_active && w.is_stock_up_deal);

  // Stock-Up Deal Alert Banner (Addendum B)
  const dealsBanner = stockUpDeals.length > 0
    ? '<div class="rounded-2xl p-3.5 space-y-2" style="background:var(--accent-soft); border:1px solid #F5CFC3;">'
      + '<div class="flex items-center justify-between gap-2">'
      + '<p class="text-xs font-extrabold" style="color:#B44D32;">🏷️ ' + stockUpDeals.length + ' Stock-Up Deal' + (stockUpDeals.length > 1 ? 's' : '') + ' Active</p>'
      + '<button onclick="openPriceWatchDrawer()" class="text-[11px] font-bold underline" style="color:#B44D32;">Open Price Watch</button></div>'
      + '<div class="space-y-1.5">' + stockUpDeals.slice(0, 3).map(function(w) {
        return '<div class="bg-white rounded-xl px-3 py-2 border flex items-center justify-between gap-2" style="border-color:#F5CFC3;">'
          + '<div class="min-w-0"><p class="text-xs font-bold truncate">' + esc(w.item_name) + '</p>'
          + '<p class="text-[11px]" style="color:var(--ink-muted);">$' + Number(w.current_unit_price).toFixed(2) + '/' + esc(w.base_unit) + ' · ' + esc(w.deal_reason || 'Deal') + (w.current_retailer ? ' @ ' + esc(w.current_retailer) : '') + '</p></div>'
          + '<div class="flex gap-1 shrink-0">'
          + '<button onclick="addStockUpToShop(\'' + w.id + '\',2)" class="mh-pill is-accent px-2.5 py-1 text-[10px]">+ ×2</button>'
          + '<button onclick="addStockUpToShop(\'' + w.id + '\',3)" class="mh-pill px-2.5 py-1 text-[10px]">+ ×3</button>'
          + '</div></div>';
      }).join('') + '</div></div>'
    : '';

  // Quick-Add Essentials Shelf
  const essentialsPills = STATE.essentials.map(function(e) {
    return '<button onclick="quickAddEssential(\'' + escJs(e.item) + '\',\'' + escJs(e.aisle) + '\',\'' + escJs(e.item_type) + '\')" class="mh-pill px-3 py-1 text-[11px]">+ ' + esc(e.item) + '</button>';
  }).join('') + '<button onclick="openManageEssentialsModal()" class="mh-pill px-2.5 py-1 text-[11px]" title="Edit Quick-Add shelf">⚙️</button>';

  // Filter Food / Household / All
  const filteredShop = STATE.shoppingList.filter(function(it) {
    if (UI.shopFilter === 'food') return it.item_type !== 'household';
    if (UI.shopFilter === 'household') return it.item_type === 'household';
    return true;
  });

  // Group by Supermarket Walk Order
  const byAisle = {};
  filteredShop.forEach(function(item) {
    const a = item.item_type === 'household' ? 'Household' : (item.aisle || 'Pantry');
    if (!byAisle[a]) byAisle[a] = [];
    byAisle[a].push(item);
  });

  const sortedAisles = Object.keys(byAisle).sort(function(a, b) {
    const ia = SHOP_AISLE_WALK.indexOf(a);
    const ib = SHOP_AISLE_WALK.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  const aisleCards = sortedAisles.map(function(aisle) {
    return '<div class="mh-card overflow-hidden">'
      + '<div class="px-4 py-2.5 border-b flex items-center justify-between" style="background:var(--bg-canvas); border-color:var(--border-subtle);">'
      + '<span class="text-xs font-extrabold uppercase tracking-wider" style="color:var(--structure);">' + esc(aisle) + '</span>'
      + '<span class="mh-badge">' + byAisle[aisle].length + '</span></div>'
      + '<div class="divide-y" style="border-color:var(--border-subtle);">'
      + byAisle[aisle].map(function(it) {
        const info = calcShopPackInfo(it);
        const sourcing = it.item_type === 'household' ? '' : getSourcingBadgeForItem(it.item, aisle, it.sourcing_badge);
        const isWatched = Boolean(info.watch);
        const isDeal = Boolean(info.watch && info.watch.is_stock_up_deal);

        return '<div class="px-4 py-3 space-y-1.5">'
          + '<div class="flex items-start gap-2.5">'
          + '<input type="checkbox" ' + (it.checked ? 'checked' : '') + ' onchange="toggleShopCheck(\'' + it.id + '\',' + !it.checked + ')" class="w-4 h-4 mt-0.5 accent-emerald-900 shrink-0" />'
          + '<div class="flex-1 min-w-0 ' + (it.checked ? 'line-through opacity-45' : '') + '">'
          + '<p class="text-xs font-bold leading-snug">' + esc(it.item) + '</p>'
          + '<div class="flex flex-wrap items-center gap-1 mt-1">'
          + (it.item_type === 'household' ? '<span class="mh-badge mh-badge-muted">Household</span>' : '')
          + (sourcing ? '<span class="mh-badge">' + esc(sourcing) + '</span>' : '')
          + (info.packs > 1 ? '<span class="mh-badge mh-badge-accent">×' + info.packs + (info.packSize ? ' (' + esc(info.packSize) + ')' : ' packs') + '</span>' : '')
          + (info.unitPriceLabel ? '<span class="mh-badge mh-badge-muted">' + esc(info.unitPriceLabel) + '</span>' : '')
          + (isDeal ? '<span class="mh-badge mh-badge-solid-accent">Stock-Up Deal · ' + esc(info.watch.deal_reason || 'Low') + '</span>' : '')
          + (it.quantity_needed ? '<span class="text-[10px]" style="color:var(--ink-muted);">' + esc(it.quantity_needed) + '</span>' : '')
          + '</div></div>'
          + '<div class="flex items-center gap-1 shrink-0">'
          + '<button onclick="openQuickPriceLogModal(\'' + escJs(cleanCoreIngredientName(it.item) || it.item) + '\')" class="px-2 py-1 rounded-lg border text-[11px] font-bold bg-white" style="border-color:var(--border-subtle); color:var(--structure);" title="Log pack price & unit price">$</button>'
          + '<button onclick="toggleWatchPriceForItem(\'' + escJs(it.item) + '\')" class="px-1.5 py-1 rounded-lg text-xs" style="color:' + (isWatched ? 'var(--accent-cta)' : 'var(--ink-muted)') + ';" title="' + (isWatched ? 'Watching price' : 'Watch price') + '">👁</button>'
          + '<button onclick="deleteShopRow(\'' + it.id + '\')" class="px-1.5 py-1 rounded-lg text-xs" style="color:var(--ink-muted);">🗑️</button>'
          + '</div></div></div>';
      }).join('') + '</div></div>';
  }).join('');

  const checkedCount = STATE.shoppingList.filter(s => s.checked).length;

  app.innerHTML = dealsBanner
    + '<div class="space-y-2.5">'
    + '<div class="flex items-center justify-between gap-2">'
    + '<div><h2 class="text-base font-extrabold">Shopping List</h2>'
    + '<p class="text-[11px]" style="color:var(--ink-muted);">Walk-order aisles · Unit pricing &amp; pack rounding</p></div>'
    + '<button onclick="openPriceWatchDrawer()" class="mh-pill ' + (stockUpDeals.length > 0 ? 'is-accent' : '') + ' px-3 py-1.5 text-xs shrink-0">👁 Price Watch' + (stockUpDeals.length > 0 ? ' (' + stockUpDeals.length + ')' : '') + '</button></div>'

    + '<div class="space-y-1"><p class="text-[10px] font-extrabold uppercase tracking-wider" style="color:var(--ink-muted);">Quick-Add Essentials</p>'
    + '<div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">' + essentialsPills + '</div></div>'

    + '<div class="mh-card p-2.5 space-y-2">'
    + '<div class="flex gap-2">'
    + '<input id="newShopText" placeholder="Add food or household item..." onkeydown="if(event.key===\'Enter\') addManualShopItem()" class="mh-input flex-1 px-3 py-2 text-xs" />'
    + '<select id="newShopType" class="mh-input px-2 py-2 text-xs"><option value="food">Food</option><option value="household">Household</option></select>'
    + '<button onclick="addManualShopItem()" class="mh-btn-primary px-3.5 text-xs">+</button></div>'
    + '<div class="flex items-center justify-between gap-2">'
    + '<div class="flex gap-1">'
    + ['all', 'food', 'household'].map(f =>
      '<button onclick="UI.shopFilter=\'' + f + '\';renderApp()" class="mh-pill px-2.5 py-0.5 text-[11px] ' + (UI.shopFilter === f ? 'is-active' : '') + '">' + (f === 'all' ? 'All' : (f === 'food' ? 'Food' : 'Household')) + '</button>'
    ).join('') + '</div>'
    + '<span class="text-[11px]" style="color:var(--ink-muted);">' + checkedCount + '/' + STATE.shoppingList.length + ' ticked</span>'
    + '</div></div></div>'

    + (aisleCards || '<div class="mh-card p-6 text-center text-xs" style="color:var(--ink-muted);">Your list is empty. Generate from Plan or tap a Quick-Add essential above.</div>')
    + (STATE.shoppingList.length > 0 ? '<button onclick="finishShopRestockWithDates()" class="mh-btn-cta w-full py-3.5 text-sm shadow-sm">✓ Finish Shop &amp; Restock Pantry' + (checkedCount > 0 ? ' (' + checkedCount + ')' : '') + '</button>' : '');
}

async function finishShopRestockWithDates() {
  const checked = STATE.shoppingList.filter(s => s.checked);
  if (checked.length === 0) { showToast('Tick purchased items first.', 'error'); return; }
  startLoading('Restocking Pantry with shelf-life dates...', 50, true);
  try {
    const foodItems = checked.filter(s => s.item_type !== 'household');
    if (foodItems.length > 0) {
      const invRows = foodItems.map(function(f) {
        const a = f.aisle || 'Pantry';
        const loc = a === 'Spices & Herbs' ? 'Spices & Herbs' : ((a === 'Produce' || a === 'Fridge & Meat') ? 'Fridge (Use First)' : 'Pantry Staples');
        return {
          household_id: HOUSEHOLD.id,
          location: loc,
          item: cleanCoreIngredientName(f.item) || f.item,
          quantity_value: f.quantity_value || null,
          quantity_unit: f.quantity_unit || '',
          status: loc === 'Fridge (Use First)' ? 'Use This Week' : 'In Stock',
          expiry_date: defaultExpiryForAisle(a),
          notes: 'Restocked from Shop',
          item_type: 'food',
          source: 'kitchen'
        };
      });
      await sb.from('inventory').insert(invRows);
    }
    await sb.from('shopping_list').delete().in('id', checked.map(c => c.id));
    await loadAll();
    showToast('Restocked ' + foodItems.length + ' food items & cleared ' + checked.length + ' checked ✓', 'accent');
  } catch (err) {
    showToast('Restock Error: ' + err.message, 'error');
  } finally {
    stopLoading();
  }
}

function openManageEssentialsModal() {
  const html = '<div class="space-y-3 text-xs">'
    + '<div class="flex gap-1.5">'
    + '<input id="newEssName" placeholder="e.g. Baking Paper, Oat Milk" class="mh-input flex-1 px-3 py-2 text-xs" />'
    + '<select id="newEssType" class="mh-input px-2 py-2 text-xs"><option value="household">Household</option><option value="food">Food</option></select>'
    + '<button onclick="saveNewEssential()" class="mh-btn-cta px-3 text-xs">+ Add</button></div>'
    + '<div class="space-y-1.5 max-h-64 overflow-y-auto">' + STATE.essentials.map(e =>
      '<div class="flex items-center justify-between px-3 py-2 rounded-xl border bg-white" style="border-color:var(--border-subtle);">'
      + '<div><span class="font-bold">' + esc(e.item) + '</span> <span class="mh-badge mh-badge-muted ml-1">' + esc(e.item_type) + '</span></div>'
      + '<button onclick="deleteEssential(\'' + e.id + '\')" class="text-xs" style="color:var(--ink-muted);">🗑️</button></div>'
    ).join('') + '</div></div>';
  openModal('Quick-Add Essentials', html);
}

async function saveNewEssential() {
  const item = document.getElementById('newEssName').value.trim();
  const type = document.getElementById('newEssType').value;
  if (!item) return;
  const { error } = await sb.from('quick_add_essentials').insert({
    household_id: HOUSEHOLD.id,
    item: item,
    aisle: type === 'household' ? 'Household' : 'Pantry',
    item_type: type,
    source: 'kitchen',
    sort_order: STATE.essentials.length + 1
  });
  if (error) { showToast(error.message, 'error'); return; }
  await loadAll();
  openManageEssentialsModal();
}

async function deleteEssential(id) {
  await sb.from('quick_add_essentials').delete().eq('id', id);
  await loadAll();
  openManageEssentialsModal();
}

/* ==================== 3. PRICE WATCH DRAWER & BULK-BUY TRACKER ==================== */

async function toggleWatchPriceForItem(rawName) {
  const clean = cleanCoreIngredientName(rawName) || String(rawName || '').trim();
  if (!clean) return;
  const existing = findWatchItemByName(clean);
  if (existing) {
    openPriceWatchDrawer();
    return;
  }

  const baseUnit = guessBaseUnitForItem(clean);
  const storageType = guessStorageTypeForItem(clean);
  const { error } = await sb.from('price_watch_items').insert({
    household_id: HOUSEHOLD.id,
    item_name: clean,
    preferred_product_spec: '',
    base_unit: baseUnit,
    target_unit_price: null,
    is_active: true,
    is_recommended: false,
    storage_type: storageType
  });
  if (error) { showToast(error.message, 'error'); return; }
  await loadAll();
  showToast('👁 Now watching "' + clean + '" ($/' + baseUnit + ') ✓', 'accent');
}

async function addStockUpToShop(watchId, qtyPacks) {
  const w = STATE.priceWatch.find(x => x.id === watchId);
  if (!w) return;
  const aisle = w.storage_type === 'household' ? 'Household' : (w.storage_type === 'freezer' ? 'Fridge & Meat' : 'Pantry');
  const label = '×' + qtyPacks + ' ' + w.item_name + (w.current_pack_size ? ' (' + w.current_pack_size + ')' : '');
  const { error } = await sb.from('shopping_list').insert({
    household_id: HOUSEHOLD.id,
    aisle: aisle,
    item: label,
    quantity_needed: 'Stock-Up Deal' + (w.current_retailer ? ' · ' + w.current_retailer : ''),
    pack_count: qtyPacks,
    unit_price_label: w.current_unit_price ? ('$' + Number(w.current_unit_price).toFixed(2) + '/' + w.base_unit) : '',
    checked: false,
    item_type: w.storage_type === 'household' ? 'household' : 'food',
    source: 'kitchen'
  });
  if (error) { showToast(error.message, 'error'); return; }
  await loadAll();
  showToast('Added ' + label + ' to Shop ✓', 'accent');
}

function openPriceWatchDrawer() {
  const activeItems = STATE.priceWatch.filter(w => w.is_active);
  const suggested = STATE.suggestedWatch || [];

  const watchCards = activeItems.length === 0
    ? '<div class="mh-card p-4 text-center text-xs space-y-1" style="color:var(--ink-muted);">'
      + '<p class="font-bold" style="color:var(--ink-primary);">No watched staples yet</p>'
      + '<p>Accept a suggestion below, tap 👁 on any Pantry/Shop item, or add a staple above.</p></div>'
    : activeItems.map(function(w) {
        const unit = esc(w.base_unit || 'kg');
        const curStr = w.current_unit_price !== null && w.current_unit_price !== undefined
          ? '$' + Number(w.current_unit_price).toFixed(2) + '/' + unit
          : 'No logs yet';
        const avgStr = w.avg_90d ? '$' + Number(w.avg_90d).toFixed(2) : '—';
        const lowStr = w.all_time_low ? '$' + Number(w.all_time_low).toFixed(2) : '—';
        const tgtStr = w.target_unit_price ? '$' + Number(w.target_unit_price).toFixed(2) + '/' + unit : 'Not set';

        return '<div class="mh-card p-3.5 space-y-2.5">'
          + '<div class="flex items-start justify-between gap-2">'
          + '<div class="min-w-0">'
          + '<div class="flex items-center gap-1.5 flex-wrap">'
          + '<p class="text-sm font-extrabold">' + esc(w.item_name) + '</p>'
          + (w.is_stock_up_deal ? '<span class="mh-badge mh-badge-solid-accent">Stock-Up Deal · ' + esc(w.deal_reason || 'Low') + '</span>' : '')
          + '</div>'
          + (w.preferred_product_spec ? '<p class="text-[11px]" style="color:var(--ink-muted);">' + esc(w.preferred_product_spec) + '</p>' : '')
          + '</div>'
          + '<button onclick="removeWatchItem(\'' + w.id + '\')" class="text-xs px-1.5" style="color:var(--ink-muted);" title="Remove from Watchlist">✕</button></div>'

          + '<div class="grid grid-cols-3 gap-1.5 text-center text-[11px]">'
          + '<div class="p-2 rounded-xl" style="background:var(--bg-canvas);"><p style="color:var(--ink-muted);">Current</p><p class="font-extrabold text-xs">' + curStr + '</p></div>'
          + '<div class="p-2 rounded-xl" style="background:var(--bg-canvas);"><p style="color:var(--ink-muted);">90d Avg</p><p class="font-bold text-xs">' + avgStr + '</p></div>'
          + '<div class="p-2 rounded-xl" style="background:var(--bg-canvas);"><p style="color:var(--ink-muted);">All-Time Low</p><p class="font-bold text-xs" style="color:var(--structure);">' + lowStr + '</p></div></div>'

          + '<div class="flex items-center justify-between gap-2 text-[11px] flex-wrap">'
          + '<button onclick="editWatchTarget(\'' + w.id + '\')" class="underline font-semibold" style="color:var(--ink-muted);">Target alert: ' + tgtStr + '</button>'
          + '<div class="flex items-center gap-1">'
          + '<button onclick="openLogWatchPriceModal(\'' + w.id + '\')" class="mh-btn-primary px-2.5 py-1 text-[11px]">+ Log Price</button>'
          + '<button onclick="addStockUpToShop(\'' + w.id + '\',2)" class="mh-pill is-accent px-2.5 py-1 text-[11px]">+ Stock Up ×2</button>'
          + '</div></div></div>';
      }).join('');

  const suggestedHtml = suggested.length > 0
    ? '<div class="space-y-2"><p class="text-xs font-extrabold uppercase tracking-wider" style="color:var(--structure);">✨ Suggested to Watch</p>'
      + suggested.map(function(s) {
        return '<div class="mh-card p-3 flex items-center justify-between gap-2 text-xs">'
          + '<div class="min-w-0"><p class="font-bold truncate">' + esc(s.item_name) + '</p>'
          + '<p class="text-[11px]" style="color:var(--ink-muted);">' + esc(s.reason) + ' · $/' + esc(s.base_unit) + '</p></div>'
          + '<div class="flex gap-1 shrink-0">'
          + '<button onclick="acceptSuggestedWatch(\'' + escJs(s.item_name) + '\',\'' + escJs(s.base_unit) + '\',\'' + escJs(s.storage_type) + '\')" class="mh-pill is-active px-2.5 py-1 text-[11px]">+ Watch</button>'
          + '<button onclick="dismissSuggestedWatch(\'' + escJs(s.item_name) + '\',\'' + escJs(s.base_unit) + '\',\'' + escJs(s.storage_type) + '\')" class="mh-pill px-2 py-1 text-[11px]">✕</button>'
          + '</div></div>';
      }).join('') + '</div>'
    : '';

  const html = '<div class="mh-card p-3.5 space-y-2.5 text-xs">'
    + '<p class="font-extrabold uppercase tracking-wider" style="color:var(--structure);">+ Add Staple to Price Watch</p>'
    + '<input id="pwNewName" placeholder="e.g. Australian EVOO, Halloumi, Coffee Beans" class="mh-input w-full px-3 py-2 text-xs" />'
    + '<input id="pwNewSpec" placeholder="Preferred spec (e.g. Cobram Estate, Organic)" class="mh-input w-full px-3 py-1.5 text-xs" />'
    + '<div class="grid grid-cols-3 gap-1.5">'
    + '<select id="pwNewUnit" class="mh-input px-2 py-1.5 text-xs"><option value="kg">per kg</option><option value="L">per L</option><option value="each">per each</option></select>'
    + '<input id="pwNewTarget" type="number" step="0.01" placeholder="Alert $/unit" class="mh-input px-2 py-1.5 text-xs" />'
    + '<select id="pwNewStorage" class="mh-input px-2 py-1.5 text-xs"><option value="pantry_long_life">Long-Life</option><option value="freezer">Freezer</option><option value="household">Household</option></select></div>'
    + '<button onclick="createPriceWatchItem()" class="mh-btn-cta w-full py-2.5 text-xs">👁 Start Watching</button></div>'
    + '<div class="space-y-2.5"><p class="text-xs font-extrabold uppercase tracking-wider" style="color:var(--structure);">Active Watchlist (' + activeItems.length + ')</p>' + watchCards + '</div>'
    + suggestedHtml;

  openDrawer('👁 Price Watch & Bulk-Buy Tracker', html);
}

async function createPriceWatchItem() {
  const name = document.getElementById('pwNewName').value.trim();
  if (!name) { showToast('Enter a staple name.', 'error'); return; }
  const targetRaw = document.getElementById('pwNewTarget').value;
  const { error } = await sb.from('price_watch_items').insert({
    household_id: HOUSEHOLD.id,
    item_name: name,
    preferred_product_spec: document.getElementById('pwNewSpec').value.trim(),
    base_unit: document.getElementById('pwNewUnit').value,
    target_unit_price: targetRaw !== '' ? Number(targetRaw) : null,
    is_active: true,
    is_recommended: false,
    storage_type: document.getElementById('pwNewStorage').value
  });
  if (error) { showToast(error.message, 'error'); return; }
  await loadAll();
  openPriceWatchDrawer();
  showToast('Added "' + name + '" to Price Watch ✓', 'accent');
}

async function acceptSuggestedWatch(name, baseUnit, storageType) {
  const { error } = await sb.from('price_watch_items').insert({
    household_id: HOUSEHOLD.id,
    item_name: name,
    base_unit: baseUnit || 'kg',
    storage_type: storageType || 'pantry_long_life',
    is_active: true,
    is_recommended: true
  });
  if (error) { showToast(error.message, 'error'); return; }
  await loadAll();
  openPriceWatchDrawer();
  showToast('Watching "' + name + '" ✓', 'accent');
}

async function dismissSuggestedWatch(name, baseUnit, storageType) {
  await sb.from('price_watch_items').insert({
    household_id: HOUSEHOLD.id,
    item_name: name,
    base_unit: baseUnit || 'kg',
    storage_type: storageType || 'pantry_long_life',
    is_active: false,
    is_dismissed: true
  });
  await loadAll();
  openPriceWatchDrawer();
}

async function removeWatchItem(id) {
  await sb.from('price_watch_items').delete().eq('id', id);
  await loadAll();
  openPriceWatchDrawer();
}

async function editWatchTarget(id) {
  const w = STATE.priceWatch.find(x => x.id === id);
  if (!w) return;
  const val = prompt('Alert me when "' + w.item_name + '" drops to or below ($/' + w.base_unit + '):', w.target_unit_price || '');
  if (val === null) return;
  const num = val.trim() === '' ? null : parseFloat(val);
  await sb.from('price_watch_items').update({ target_unit_price: isNaN(num) ? null : num, updated_at: new Date().toISOString() }).eq('id', id);
  await loadAll();
  openPriceWatchDrawer();
}

function openQuickPriceLogModal(itemName) {
  const w = findWatchItemByName(itemName);
  if (w) { openLogWatchPriceModal(w.id); return; }
  const baseUnit = guessBaseUnitForItem(itemName);
  const html = '<div class="space-y-3 text-xs">'
    + '<p style="color:var(--ink-muted);">Log a shelf or special price for <strong>' + esc(itemName) + '</strong>. This starts tracking its normalized $/' + baseUnit + ' unit price.</p>'
    + '<div class="grid grid-cols-2 gap-2">'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Retailer</label>'
    + '<select id="lpRetailer" class="mh-input w-full px-2.5 py-2 text-xs"><option>Woolworths</option><option>Coles</option><option>Aldi</option><option>Harris Farm</option><option>Costco</option><option>IGA</option></select></div>'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Pack Size</label>'
    + '<input id="lpPackSize" placeholder="e.g. 750mL, 500g, 12pk" class="mh-input w-full px-2.5 py-2 text-xs" /></div></div>'
    + '<div class="grid grid-cols-2 gap-2">'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Pack Price ($)</label>'
    + '<input id="lpPackPrice" type="number" step="0.01" placeholder="12.00" class="mh-input w-full px-2.5 py-2 text-sm font-bold" /></div>'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Base Unit</label>'
    + '<select id="lpBaseUnit" class="mh-input w-full px-2.5 py-2 text-xs"><option value="kg"' + (baseUnit === 'kg' ? ' selected' : '') + '>per kg</option><option value="L"' + (baseUnit === 'L' ? ' selected' : '') + '>per L</option><option value="each"' + (baseUnit === 'each' ? ' selected' : '') + '>per each</option></select></div></div>'
    + '<label class="flex items-center gap-2 cursor-pointer"><input id="lpSpecial" type="checkbox" class="accent-emerald-900" /><span>Weekly Special / Half-Price</span></label>'
    + '<button onclick="submitQuickPriceLog(\'' + escJs(itemName) + '\')" class="mh-btn-cta w-full py-2.5 text-xs">Save &amp; Track Unit Price</button></div>';
  openModal('💲 Log Price — ' + itemName, html);
}

async function submitQuickPriceLog(itemName) {
  const retailer = document.getElementById('lpRetailer').value;
  const packSize = document.getElementById('lpPackSize').value.trim();
  const packPrice = parseFloat(document.getElementById('lpPackPrice').value);
  const baseUnit = document.getElementById('lpBaseUnit').value;
  const isSpecial = document.getElementById('lpSpecial').checked;
  if (isNaN(packPrice) || packPrice <= 0) { showToast('Enter a valid price.', 'error'); return; }

  const normP = calcNormalizedUnitPrice(packPrice, packSize || '1', baseUnit);
  const { data: watchRow, error: wErr } = await sb.from('price_watch_items').insert({
    household_id: HOUSEHOLD.id,
    item_name: itemName,
    base_unit: baseUnit,
    storage_type: guessStorageTypeForItem(itemName),
    is_active: true
  }).select().single();
  if (wErr) { showToast(wErr.message, 'error'); return; }

  await sb.from('price_history').insert({
    household_id: HOUSEHOLD.id,
    watch_item_id: watchRow.id,
    retailer: retailer,
    pack_size: packSize,
    pack_price: packPrice,
    normalized_unit_price: normP,
    is_special: isSpecial
  });
  closeModal();
  await loadAll();
  showToast('Logged $' + normP.toFixed(2) + '/' + baseUnit + ' for ' + itemName + ' ✓', 'accent');
}

function openLogWatchPriceModal(watchId) {
  const w = STATE.priceWatch.find(x => x.id === watchId);
  if (!w) return;
  const html = '<div class="space-y-3 text-xs">'
    + '<p style="color:var(--ink-muted);">Enter pack size &amp; shelf price — normalized automatically to <strong>$/' + esc(w.base_unit) + '</strong>.</p>'
    + '<div class="grid grid-cols-2 gap-2">'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Retailer</label>'
    + '<select id="lwpRetailer" class="mh-input w-full px-2.5 py-2 text-xs"><option>Woolworths</option><option>Coles</option><option>Aldi</option><option>Harris Farm</option><option>Costco</option><option>IGA</option></select></div>'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Pack Size</label>'
    + '<input id="lwpPackSize" value="' + esc(w.current_pack_size || '') + '" placeholder="e.g. 750mL, 4L, 500g" class="mh-input w-full px-2.5 py-2 text-xs" /></div></div>'
    + '<div><label class="block font-semibold mb-1" style="color:var(--ink-muted);">Pack Price ($)</label>'
    + '<input id="lwpPackPrice" type="number" step="0.01" placeholder="0.00" class="mh-input w-full px-3 py-2 text-sm font-bold" /></div>'
    + '<label class="flex items-center gap-2 cursor-pointer"><input id="lwpSpecial" type="checkbox" class="accent-emerald-900" /><span>Weekly Special / Half-Price</span></label>'
    + '<button onclick="submitLogWatchPrice(\'' + w.id + '\')" class="mh-btn-cta w-full py-2.5 text-xs">Save Price Snapshot</button></div>';
  openModal('💲 Log Price — ' + w.item_name, html);
}

async function submitLogWatchPrice(watchId) {
  const w = STATE.priceWatch.find(x => x.id === watchId);
  if (!w) return;
  const packPrice = parseFloat(document.getElementById('lwpPackPrice').value);
  const packSize = document.getElementById('lwpPackSize').value.trim();
  if (isNaN(packPrice) || packPrice <= 0) { showToast('Enter a valid price.', 'error'); return; }

  const normP = calcNormalizedUnitPrice(packPrice, packSize || '1', w.base_unit);
  const { error } = await sb.from('price_history').insert({
    household_id: HOUSEHOLD.id,
    watch_item_id: w.id,
    retailer: document.getElementById('lwpRetailer').value,
    pack_size: packSize,
    pack_price: packPrice,
    normalized_unit_price: normP,
    is_special: document.getElementById('lwpSpecial').checked
  });
  if (error) { showToast(error.message, 'error'); return; }
  closeModal();
  await loadAll();
  openPriceWatchDrawer();
  showToast('Logged $' + normP.toFixed(2) + '/' + w.base_unit + ' ✓', 'accent');
}
