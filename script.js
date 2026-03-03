// Pokemon Team Builder (no frameworks)
// Requirements: fetch Pokemon, show image + audio + 4 move dropdowns, add to team, cache responses.

const API_BASE = "https://pokeapi.co/api/v2/pokemon/";
const CACHE_PREFIX = "pokeCacheV1:";          // localStorage key prefix
const CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days (adjust if you want)

const searchForm = document.getElementById("searchForm");
const pokemonInput = document.getElementById("pokemonInput");
const statusEl = document.getElementById("status");

const detailsPanel = document.getElementById("detailsPanel");
const pokeImg = document.getElementById("pokeImg");
const pokeName = document.getElementById("pokeName");
const pokeId = document.getElementById("pokeId");
const pokeAudio = document.getElementById("pokeAudio");

const moveSelects = [
  document.getElementById("move1"),
  document.getElementById("move2"),
  document.getElementById("move3"),
  document.getElementById("move4"),
];

const addBtn = document.getElementById("addBtn");
const teamEl = document.getElementById("team");
const clearTeamBtn = document.getElementById("clearTeamBtn");

let currentPokemon = null; // last fetched pokemon object
let team = [];             // up to 6 entries

// In-memory cache to avoid repeated localStorage parsing in one session
const memCache = new Map();

function setStatus(msg, isError = false) {
  statusEl.textContent = msg;
  statusEl.style.color = isError ? "#b00020" : "#333";
}

function normalizeQuery(q) {
  return q.trim().toLowerCase();
}

function getCacheKey(query) {
  return `${CACHE_PREFIX}${query}`;
}

function readFromLocalStorage(query) {
  const key = getCacheKey(query);
  const raw = localStorage.getItem(key);
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.savedAt || !parsed.data) return null;

    const age = Date.now() - parsed.savedAt;
    if (age > CACHE_TTL_MS) {
      localStorage.removeItem(key);
      return null;
    }
    return parsed.data;
  } catch {
    localStorage.removeItem(key);
    return null;
  }
}

function writeToLocalStorage(query, data) {
  const key = getCacheKey(query);
  const payload = { savedAt: Date.now(), data };
  localStorage.setItem(key, JSON.stringify(payload));
}

async function fetchPokemon(query) {
  // 1) memory cache
  if (memCache.has(query)) return memCache.get(query);

  // 2) localStorage cache
  const stored = readFromLocalStorage(query);
  if (stored) {
    memCache.set(query, stored);
    return stored;
  }

  // 3) network fetch
  const url = API_BASE + encodeURIComponent(query);
  const res = await fetch(url);

  if (!res.ok) {
    throw new Error(`Pokémon not found (HTTP ${res.status}). Try a name like "pikachu" or an ID like "25".`);
  }

  const data = await res.json();

  // Save under both query and canonical id/name to maximize cache hits
  memCache.set(query, data);
  writeToLocalStorage(query, data);

  const canonicalName = normalizeQuery(data.name);
  const canonicalId = String(data.id);

  memCache.set(canonicalName, data);
  writeToLocalStorage(canonicalName, data);

  memCache.set(canonicalId, data);
  writeToLocalStorage(canonicalId, data);

  return data;
}

function pickBestSprite(p) {
  // Prefer official artwork if present; fall back to front_default
  const artwork = p?.sprites?.other?.["official-artwork"]?.front_default;
  const front = p?.sprites?.front_default;
  return artwork || front || "";
}

function getCryUrl(p) {
  // PokeAPI v2 currently includes "cries" for many Pokémon:
  // cries.latest / cries.legacy may exist; use latest if available.
  const latest = p?.cries?.latest || "";
  const legacy = p?.cries?.legacy || "";
  return latest || legacy || "";
}

function fillMoveSelect(selectEl, moves) {
  // Clear existing
  selectEl.innerHTML = "";

  // Add a placeholder option
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "-- choose a move --";
  selectEl.appendChild(placeholder);

  // Add move options
  for (const m of moves) {
    const opt = document.createElement("option");
    opt.value = m;
    opt.textContent = m;
    selectEl.appendChild(opt);
  }
}

function loadPokemonToUI(p) {
  currentPokemon = p;
  detailsPanel.hidden = false;

  pokeName.textContent = p.name;
  pokeId.textContent = p.id;

  const spriteUrl = pickBestSprite(p);
  pokeImg.src = spriteUrl;
  pokeImg.alt = `${p.name} sprite`;

  // Audio
  const cryUrl = getCryUrl(p);
  pokeAudio.innerHTML = "";
  if (cryUrl) {
    const src = document.createElement("source");
    src.src = cryUrl;
    // Often .ogg or .mp3; letting browser infer is okay, but you can set type if you want.
    pokeAudio.appendChild(src);
    pokeAudio.load();
    pokeAudio.disabled = false;
  } else {
    pokeAudio.disabled = true;
  }

  // Moves: use names from p.moves[*].move.name
  const moveNames = (p.moves || [])
    .map(entry => entry?.move?.name)
    .filter(Boolean);

  // If there are tons, you can cap to keep dropdown manageable (optional)
  // const capped = moveNames.slice(0, 120);
  const uniqueMoves = Array.from(new Set(moveNames));

  // Populate all 4 selects with the same move list
  for (const sel of moveSelects) {
    fillMoveSelect(sel, uniqueMoves);
    sel.value = ""; // reset
  }

  setStatus(`Loaded ${p.name} (#${p.id}). Pick moves, then Add to Team.`);
}

function getSelectedMoves() {
  // Allow duplicates if user wants; if you want to prevent duplicates, enforce here.
  return moveSelects.map(s => s.value || "(none)");
}

function renderTeam() {
  teamEl.innerHTML = "";

  if (team.length === 0) {
    teamEl.textContent = "No Pokémon added yet.";
    return;
  }

  for (let i = 0; i < team.length; i++) {
    const member = team[i];

    const card = document.createElement("div");
    card.className = "card";

    const img = document.createElement("img");
    img.src = member.spriteUrl;
    img.alt = `${member.name} sprite`;

    const title = document.createElement("h3");
    title.textContent = `${member.name} (#${member.id})`;

    const movesTitle = document.createElement("p");
    movesTitle.innerHTML = "<strong>Moves:</strong>";

    const ul = document.createElement("ul");
    for (const mv of member.moves) {
      const li = document.createElement("li");
      li.textContent = mv;
      ul.appendChild(li);
    }

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "secondary";
    removeBtn.textContent = "Remove";
    removeBtn.addEventListener("click", () => {
      team.splice(i, 1);
      renderTeam();
    });

    card.appendChild(img);
    card.appendChild(title);
    card.appendChild(movesTitle);
    card.appendChild(ul);
    card.appendChild(removeBtn);

    teamEl.appendChild(card);
  }
}

searchForm.addEventListener("submit", async (e) => {
  e.preventDefault();

  const query = normalizeQuery(pokemonInput.value);
  if (!query) return;

  setStatus("Fetching Pokémon...");
  detailsPanel.hidden = true;

  try {
    const pokemon = await fetchPokemon(query);
    loadPokemonToUI(pokemon);
  } catch (err) {
    setStatus(err.message || "Something went wrong.", true);
    currentPokemon = null;
    detailsPanel.hidden = true;
  }
});

addBtn.addEventListener("click", () => {
  if (!currentPokemon) {
    setStatus("Load a Pokémon first.", true);
    return;
  }

  if (team.length >= 6) {
    setStatus("Team is full (max 6). Remove one or clear the team.", true);
    return;
  }

  const member = {
    name: currentPokemon.name,
    id: currentPokemon.id,
    spriteUrl: pickBestSprite(currentPokemon),
    moves: getSelectedMoves(),
  };

  team.push(member);
  renderTeam();
  setStatus(`${member.name} added to your team.`);
});

clearTeamBtn.addEventListener("click", () => {
  team = [];
  renderTeam();
  setStatus("Team cleared.");
});

// Initial
renderTeam();
setStatus("Enter a Pokémon name or ID, then press Submit.");