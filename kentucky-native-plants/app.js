// Northern Kentucky Native Perennial Picker
// Logic for filtering, rendering, and dynamically pulling plant images from Wikipedia.

(function () {
  "use strict";

  const COLOR_SWATCHES = {
    "White":    "#ffffff",
    "Yellow":   "#f5d020",
    "Cream":    "#f6e9c1",
    "Orange":   "#ee8a3a",
    "Red":      "#c63a3a",
    "Pink":     "#ec9bb6",
    "Purple":   "#7b4ca5",
    "Lavender": "#b39cd0",
    "Blue":     "#3f7cba",
    "Green":    "#6ea66e",
    "Maroon":   "#6b1e2a",
    "Brown":    "#7c5a3c"
  };

  const SOIL_TYPES   = ["Clay","Loam","Sandy","Rocky/Limestone","Rich/Humus","Wet/Saturated"];
  const SUN_TYPES    = ["Full Sun","Partial Shade","Full Shade"];
  const WATER_LEVELS = ["Low","Moderate","High"];
  const COLORS_ORDER = Object.keys(COLOR_SWATCHES);

  const state = {
    search: "",
    bloom: new Set(),
    color: new Set(),
    soil:  new Set(),
    water: new Set(),
    sun:   new Set(),
    guild: new Set()
  };

  const els = {
    grid:       document.getElementById("plant-grid"),
    count:      document.getElementById("result-count"),
    search:     document.getElementById("search-input"),
    filterBloom: document.getElementById("filter-bloom"),
    filterColor: document.getElementById("filter-color"),
    filterSoil:  document.getElementById("filter-soil"),
    filterWater: document.getElementById("filter-water"),
    filterSun:   document.getElementById("filter-sun"),
    filterGuild: document.getElementById("filter-guild"),
    reset:       document.getElementById("reset-btn"),
    modal:       document.getElementById("modal"),
    modalBody:   document.getElementById("modal-body")
  };

  // ---- Filter UI -----------------------------------------------------------

  function makeCheckbox(container, value, label, stateKey, extraEl) {
    const wrap = document.createElement("label");
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.value = value;
    cb.addEventListener("change", () => {
      if (cb.checked) state[stateKey].add(value);
      else state[stateKey].delete(value);
      render();
    });
    wrap.appendChild(cb);
    if (extraEl) wrap.appendChild(extraEl);
    wrap.appendChild(document.createTextNode(" " + label));
    container.appendChild(wrap);
  }

  function buildFilters() {
    BLOOM_BUCKETS.forEach(b => makeCheckbox(els.filterBloom, b.key, b.label, "bloom"));

    COLORS_ORDER.forEach(c => {
      const sw = document.createElement("span");
      sw.className = "color-swatch";
      sw.style.background = COLOR_SWATCHES[c];
      makeCheckbox(els.filterColor, c, c, "color", sw);
    });

    SOIL_TYPES.forEach(s   => makeCheckbox(els.filterSoil,  s, s, "soil"));
    WATER_LEVELS.forEach(w => makeCheckbox(els.filterWater, w, w + " water", "water"));
    SUN_TYPES.forEach(s    => makeCheckbox(els.filterSun,   s, s, "sun"));

    Object.entries(GUILD_LABELS).forEach(([k, label]) => {
      makeCheckbox(els.filterGuild, k, label, "guild");
    });
  }

  function resetFilters() {
    state.search = "";
    state.bloom.clear();
    state.color.clear();
    state.soil.clear();
    state.water.clear();
    state.sun.clear();
    state.guild.clear();
    els.search.value = "";
    document.querySelectorAll(".filters input[type='checkbox']").forEach(cb => cb.checked = false);
    render();
  }

  // ---- Bloom-month matching ------------------------------------------------

  function plantMatchesBloomKeys(plant, keys) {
    if (keys.size === 0) return true;
    const txt = plant.bloom;
    for (const key of keys) {
      const bucket = BLOOM_BUCKETS.find(b => b.key === key);
      if (!bucket) continue;
      if (bucket.match.some(m => txt.indexOf(m) !== -1)) return true;
    }
    return false;
  }

  // ---- Filtering -----------------------------------------------------------

  function filterPlants() {
    const q = state.search.trim().toLowerCase();
    return PLANTS.filter(p => {
      if (q) {
        const hay = (p.common + " " + p.botanical).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      if (!plantMatchesBloomKeys(p, state.bloom)) return false;
      if (state.color.size && !p.colors.some(c => state.color.has(c))) return false;
      if (state.soil.size  && !p.soil.some(s => state.soil.has(s))) return false;
      if (state.water.size && !state.water.has(p.water)) return false;
      if (state.sun.size   && !p.sun.some(s => state.sun.has(s))) return false;
      if (state.guild.size && !state.guild.has(p.guild)) return false;
      return true;
    });
  }

  // ---- Rendering -----------------------------------------------------------

  function colorTagEl(color) {
    const span = document.createElement("span");
    span.className = "tag color-tag";
    const sw = document.createElement("span");
    sw.className = "color-swatch";
    sw.style.background = COLOR_SWATCHES[color] || "#999";
    span.appendChild(sw);
    span.appendChild(document.createTextNode(color));
    return span;
  }

  function tagEl(text, cls) {
    const t = document.createElement("span");
    t.className = "tag" + (cls ? " " + cls : "");
    t.textContent = text;
    return t;
  }

  function plantCard(plant) {
    const card = document.createElement("article");
    card.className = "plant-card";
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute("aria-label", "View details for " + plant.common);

    const img = document.createElement("img");
    img.className = "plant-image";
    img.alt = plant.common;
    img.loading = "lazy";
    img.dataset.botanical = plant.botanical;

    const placeholder = document.createElement("div");
    placeholder.className = "plant-image-placeholder";
    placeholder.textContent = plant.common.charAt(0);

    // Put placeholder up first; swap to img when image resolves.
    card.appendChild(placeholder);

    fetchPlantImage(plant.botanical).then(info => {
      if (!info || !info.thumbnail) return;
      img.src = info.thumbnail;
      img.onload = () => {
        if (placeholder.parentNode === card) card.replaceChild(img, placeholder);
      };
      img.onerror = () => {};
    });

    const body = document.createElement("div");
    body.className = "plant-body";

    const common = document.createElement("h3");
    common.className = "plant-common";
    common.textContent = plant.common;
    body.appendChild(common);

    const bot = document.createElement("p");
    bot.className = "plant-botanical";
    bot.textContent = plant.botanical;
    body.appendChild(bot);

    const tags = document.createElement("div");
    tags.className = "plant-tags";
    tags.appendChild(tagEl(plant.bloom, "bloom"));
    tags.appendChild(tagEl(plant.water + " water", "water"));
    plant.colors.slice(0, 3).forEach(c => tags.appendChild(colorTagEl(c)));
    body.appendChild(tags);

    card.appendChild(body);

    const open = () => openModal(plant);
    card.addEventListener("click", open);
    card.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); }
    });

    return card;
  }

  function render() {
    const list = filterPlants();
    els.grid.innerHTML = "";

    els.count.textContent = list.length + " of " + PLANTS.length + " plants shown";

    if (list.length === 0) {
      const empty = document.createElement("div");
      empty.className = "no-results";
      empty.innerHTML = "<p>No plants match those filters.</p><p>Try removing a constraint or clicking <strong>Reset filters</strong>.</p>";
      els.grid.appendChild(empty);
      return;
    }

    const frag = document.createDocumentFragment();
    list.forEach(p => frag.appendChild(plantCard(p)));
    els.grid.appendChild(frag);
  }

  // ---- Modal ---------------------------------------------------------------

  function openModal(plant) {
    els.modalBody.innerHTML = "";

    const imgWrap = document.createElement("div");
    imgWrap.className = "modal-img-wrap";
    const placeholder = document.createElement("div");
    placeholder.className = "modal-img-placeholder";
    placeholder.textContent = plant.common.charAt(0);
    imgWrap.appendChild(placeholder);
    els.modalBody.appendChild(imgWrap);

    const content = document.createElement("div");
    content.className = "modal-content";

    const title = document.createElement("h2");
    title.id = "modal-title";
    title.textContent = plant.common;
    content.appendChild(title);

    const bot = document.createElement("p");
    bot.className = "botanical";
    bot.textContent = plant.botanical;
    content.appendChild(bot);

    const dl = document.createElement("dl");
    dl.className = "attr-grid";
    function row(label, value) {
      const dt = document.createElement("dt"); dt.textContent = label;
      const dd = document.createElement("dd"); dd.textContent = value;
      dl.appendChild(dt); dl.appendChild(dd);
    }
    row("Guild",         GUILD_LABELS[plant.guild]);
    row("Bloom period",  plant.bloom);
    row("Flower color",  plant.colors.join(", "));
    row("Sun exposure",  plant.sun.join(", "));
    row("Soil type",     plant.soil.join(", "));
    row("Watering",      plant.water);
    content.appendChild(dl);

    const notes = document.createElement("div");
    notes.className = "notes-box";
    notes.innerHTML = "<strong>Garden notes & ecological role:</strong> " + escapeHtml(plant.notes);
    content.appendChild(notes);

    const attribution = document.createElement("p");
    attribution.className = "attribution";
    attribution.innerHTML = 'Photo and additional info via <a target="_blank" rel="noopener" href="https://en.wikipedia.org/wiki/' +
      encodeURIComponent(plant.botanical.replace(/ /g, "_")) + '">Wikipedia: ' + escapeHtml(plant.botanical) + '</a>';
    content.appendChild(attribution);

    els.modalBody.appendChild(content);
    els.modal.classList.remove("hidden");

    fetchPlantImage(plant.botanical).then(info => {
      if (!info) return;
      const src = info.original || info.thumbnail;
      if (!src) return;
      const img = document.createElement("img");
      img.alt = plant.common;
      img.src = src;
      img.onload = () => {
        if (placeholder.parentNode === imgWrap) imgWrap.replaceChild(img, placeholder);
      };
    });
  }

  function closeModal() {
    els.modal.classList.add("hidden");
    els.modalBody.innerHTML = "";
  }

  // ---- Wikipedia image fetching with sessionStorage cache ------------------

  const imageCache = {};
  function fetchPlantImage(botanical) {
    if (imageCache[botanical]) return imageCache[botanical];

    // Use sessionStorage to avoid refetching across reloads in the same tab.
    try {
      const cached = sessionStorage.getItem("img:" + botanical);
      if (cached) {
        const parsed = JSON.parse(cached);
        imageCache[botanical] = Promise.resolve(parsed);
        return imageCache[botanical];
      }
    } catch (_) { /* sessionStorage may be unavailable */ }

    const title = encodeURIComponent(botanical.replace(/ /g, "_"));
    const url = "https://en.wikipedia.org/api/rest_v1/page/summary/" + title;

    const p = fetch(url, { headers: { "Accept": "application/json" } })
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (!data) return null;
        const info = {
          thumbnail: data.thumbnail && data.thumbnail.source,
          original:  data.originalimage && data.originalimage.source
        };
        try { sessionStorage.setItem("img:" + botanical, JSON.stringify(info)); } catch (_) {}
        return info;
      })
      .catch(() => null);

    imageCache[botanical] = p;
    return p;
  }

  // ---- Utilities -----------------------------------------------------------

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // ---- Wire up -------------------------------------------------------------

  function init() {
    buildFilters();

    els.search.addEventListener("input", e => {
      state.search = e.target.value;
      render();
    });
    els.reset.addEventListener("click", resetFilters);

    els.modal.querySelectorAll("[data-close]").forEach(el =>
      el.addEventListener("click", closeModal)
    );
    document.addEventListener("keydown", e => {
      if (e.key === "Escape" && !els.modal.classList.contains("hidden")) closeModal();
    });

    render();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
