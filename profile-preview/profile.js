(() => {
  "use strict";

  const colours = globalThis.DDColours;
  const KEY = "darwins-drones.profile.v1";
  const DEFAULT_LOOK = { name: "Pip", palette: "sunrise", accessory: "none", expression: "smile" };

  function exact(value, fields) {
    return value !== null && typeof value === "object" && !Array.isArray(value)
      && Reflect.ownKeys(value).length === fields.length
      && fields.every(field => {
        const property = Object.getOwnPropertyDescriptor(value, field);
        return property?.enumerable && "value" in property;
      });
  }

  // Match workshop/entitlements.ts. A saved slug is data, never a grant.
  function wellFormed(value) {
    return typeof value === "string" && /^[a-z][a-z0-9-]{0,39}$/.test(value);
  }

  function normalizeLook(look) {
    const optional = ["scarf", "badge"].filter(slot => look && Object.hasOwn(look, slot));
    const slots = ["palette", "accessory", "expression", ...optional];
    if (!exact(look, ["name", ...slots]) || !slots.every(slot => wellFormed(look[slot]))) return null;
    const name = normalizeName(look.name);
    // Workshop rejects all format characters, including those trim() removes.
    if (!name || /\p{Cf}/u.test(look.name)) return null;
    return { ...look, name };
  }

  // The standalone profile has no account provider.
  function starterLook(look) {
    return {
      name: look.name,
      palette: colours.palette.includes(look.palette) ? look.palette : DEFAULT_LOOK.palette,
      accessory: ["none", "beret", "bow", "crown", "sprout", "daisy"].includes(look.accessory) ? look.accessory : DEFAULT_LOOK.accessory,
      expression: ["smile", "wink", "wow", "grin"].includes(look.expression) ? look.expression : DEFAULT_LOOK.expression,
      scarf: colours.scarf.includes(look.scarf) ? look.scarf : "raspberry",
      badge: ["heart", "bolt", "gem"].includes(look.badge) ? look.badge : "star"
    };
  }

  // Only the guest alias may be empty. Check controls before trimming tabs or newlines.
  function normalizeName(value) {
    if (typeof value !== "string" || /[\p{Cc}\p{Cs}\p{Bidi_Control}\p{Zl}\p{Zp}]/u.test(value)) return null;
    const name = value.trim().normalize("NFC");
    if (value !== "" && name === "") return null;
    return name.length <= 48 && [...name].length <= 24 ? name : null;
  }

  function decode(raw) {
    if (raw.length > 1024) return null;
    try {
      const row = JSON.parse(raw);
      if (!exact(row, ["version", "alias", "look"]) || row.version !== 1
        || typeof row.alias !== "string" || normalizeName(row.alias) !== row.alias) return null;
      if (row.look !== null) {
        const look = normalizeLook(row.look);
        if (!look || look.name !== row.look.name) return null;
      }
      return row;
    } catch {
      // Preserve unreadable copies until the guest explicitly forgets them.
    }
    return null;
  }

  function openStore() {
    let alias = "";
    let look = null;
    let persistent = false;
    // undefined means access was denied. null means we saw an empty key.
    let expected;
    let unreadable = false;
    let warning = "";

    try {
      expected = globalThis.localStorage.getItem(KEY);
      if (expected !== null) {
        const row = decode(expected);
        if (row) {
          ({ alias, look } = row);
          persistent = true;
        } else {
          unreadable = true;
          warning = "invalid";
        }
      }
    } catch {
      warning = "unavailable";
    }

    function result(ok) {
      return { ok, persistent };
    }

    function unchanged() {
      if (globalThis.localStorage.getItem(KEY) === expected) return true;
      warning = "changed";
      persistent = false;
      return false;
    }

    function read({ checkStorage = false } = {}) {
      if ((persistent || checkStorage) && expected !== undefined && warning !== "changed") {
        try {
          unchanged();
        } catch {
          persistent = false;
          if (warning !== "removeFailed") warning = "unavailable";
        }
      }
      return { alias, look: look && { ...look }, persistent };
    }

    function write(nextLook = look) {
      persistent = false;
      if (expected === undefined || unreadable || warning === "changed") return result(false);
      try {
        if (!unchanged()) return result(false);
        const raw = JSON.stringify({ version: 1, alias, look: nextLook });
        const previous = expected;
        globalThis.localStorage.setItem(KEY, raw);
        expected = raw;
        const current = globalThis.localStorage.getItem(KEY);
        if (current !== raw) {
          expected = previous;
          warning = current === previous ? "writeFailed" : "changed";
          return result(false);
        }
        persistent = true;
        warning = "";
      } catch {
        warning = "writeFailed";
      }
      return result(persistent);
    }

    function saveLook(next) {
      const normalized = normalizeLook(next);
      if (!normalized) return result(false);
      // Workshop owns the draft until its Save or Apply succeeds.
      const outcome = persistent ? write(normalized) : result(true);
      if (outcome.ok) look = normalized;
      return outcome;
    }

    function saveAlias(value, remember) {
      const name = normalizeName(value);
      if (name === null) return result(false);
      alias = name;
      return persistent || remember === true ? write() : result(true);
    }

    // Confirmation revokes automatic writes even if the old copy can't be removed.
    function forget() {
      persistent = false;
      if (expected == null || warning === "changed") return result(false);
      try {
        if (!unchanged()) return result(false);
        globalThis.localStorage.removeItem(KEY);
        const current = globalThis.localStorage.getItem(KEY);
        if (current !== null) {
          warning = current === expected ? "removeFailed" : "changed";
          return result(false);
        }
        expected = null;
        unreadable = false;
        warning = "";
        return result(true);
      } catch {
        warning = "removeFailed";
        return result(false);
      }
    }

    function status() {
      return { warning, canForget: expected != null && warning !== "changed" };
    }

    return { read, saveLook, saveAlias, forget, status };
  }

  const copy = {
    en: {
      title: "Profile", guest: "Guest", memory: "This tab only", saved: "Saved in this browser",
      uncertain: "Storage unconfirmed",
      alias: "Nickname", optional: "Optional", hint: "Up to 24 characters. Leave blank to stay anonymous.",
      remember: "Remember me in this browser",
      privacy: "Your nickname, character name and look stay here. Anyone using this browser can see a saved profile.",
      save: "Save profile", forget: "Forget saved profile",
      ask: "Forget saved profile?",
      loss: "Your nickname, character name and look will be removed from this browser. They’ll stay in this tab until you reload or close it.",
      cancel: "Cancel", confirm: "Forget profile",
      forgotten: "Saved copy removed. This tab still has your profile.",
      updated: "Profile updated in this tab.", stored: "Profile saved in this browser.",
      invalidName: "Use up to 24 characters without control or direction marks.",
      spacesOnly: "A nickname can’t be just spaces. Leave the field empty to stay anonymous.",
      invalid: "Can’t read this saved profile. Forget the unreadable copy before saving a new one.",
      unavailable: "Browser storage is unavailable. Reloading discards unsaved edits in this tab and tries to open the saved profile again.",
      changed: "The saved profile changed in another tab. Saving here won’t update the browser copy. Reloading discards unsaved edits in this tab and opens the latest saved copy, if one remains.",
      writeFailed: "Couldn’t confirm the save. A copy may remain in this browser. To retry, tick “Remember me in this browser” again, then select “Save profile”.",
      removeFailed: "Couldn’t confirm removal. The saved copy may still be in this browser. Automatic saving is off in this tab. Try “Forget saved profile” again before reloading.",
      look: "Current look", defaultLook: "Default look", portrait: "Standard portrait • look details below",
      palette: "Palette", accessory: "Accessory", expression: "Expression",
      ...colours.en,
      none: "None", beret: "Beret", bow: "Bow", crown: "Crown",
      scarf: "Blue striped scarf", goggles: "Flight goggles", laurel: "Laurel wreath",
      sprout: "Sprout", daisy: "Daisy", grin: "Grin",
      neckwear: "Scarf",
      badge: "Scarf pin", star: "Star", heart: "Heart", bolt: "Bolt", gem: "Gem",
      smile: "Smile", wink: "Wink", wow: "Surprise"
    },
    fr: {
      title: "Profil", guest: "Invité", memory: "Dans cet onglet uniquement", saved: "Enregistré dans ce navigateur",
      uncertain: "Stockage non confirmé",
      alias: "Pseudo", optional: "Facultatif", hint: "24 caractères maximum. Laissez ce champ vide pour rester anonyme.",
      remember: "Mémoriser mon profil dans ce navigateur",
      privacy: "Votre pseudo, le nom et le style de votre personnage restent ici. Toute personne utilisant ce navigateur peut voir un profil enregistré.",
      save: "Enregistrer le profil", forget: "Oublier le profil enregistré",
      ask: "Oublier le profil enregistré ?",
      loss: "Votre pseudo, le nom et le style de votre personnage seront supprimés de ce navigateur. Ils resteront dans cet onglet jusqu’à sa fermeture ou au rechargement de la page.",
      cancel: "Annuler", confirm: "Oublier le profil",
      forgotten: "Copie supprimée. Votre profil reste dans cet onglet.",
      updated: "Profil mis à jour dans cet onglet.", stored: "Profil enregistré dans ce navigateur.",
      invalidName: "Limitez le pseudo à 24 caractères, sans caractères de contrôle ni marques de direction.",
      spacesOnly: "Un pseudo ne peut pas contenir que des espaces. Laissez le champ vide pour rester anonyme.",
      invalid: "Profil enregistré illisible. Oubliez cette copie avant d’en enregistrer une nouvelle.",
      unavailable: "Stockage indisponible. Si vous rechargez la page, vous perdrez les modifications non enregistrées de cet onglet. Le navigateur tentera de rouvrir le profil enregistré.",
      changed: "Le profil enregistré a changé dans un autre onglet. Vos modifications restent dans cet onglet uniquement. Recharger la page efface les modifications non enregistrées de cet onglet et ouvre la dernière copie enregistrée, si elle existe encore.",
      writeFailed: "Enregistrement non confirmé. Une copie peut subsister dans ce navigateur. Pour réessayer, cochez à nouveau « Mémoriser mon profil dans ce navigateur », puis sélectionnez « Enregistrer le profil ».",
      removeFailed: "Suppression non confirmée. La copie est peut-être encore dans ce navigateur. L’enregistrement automatique est désactivé dans cet onglet. Avant de recharger la page, sélectionnez à nouveau « Oublier le profil enregistré ».",
      look: "Style actuel", defaultLook: "Style par défaut", portrait: "Portrait standard • détails du style ci-dessous",
      palette: "Palette", accessory: "Accessoire", expression: "Expression",
      ...colours.fr,
      none: "Aucun", beret: "Béret", bow: "Nœud", crown: "Couronne",
      scarf: "Écharpe bleue rayée", goggles: "Lunettes de vol", laurel: "Couronne de laurier",
      sprout: "Pousse", daisy: "Marguerite", grin: "Rire",
      neckwear: "Écharpe",
      badge: "Broche", star: "Étoile", heart: "Cœur", bolt: "Éclair", gem: "Diamant",
      smile: "Sourire", wink: "Clin d’œil", wow: "Surprise"
    }
  };

  let instance = 0;
  function mount(root, ctx) {
    const id = "dd-profile-" + ++instance;
    const panel = document.createElement("div");
    panel.className = "dd-profile";
    panel.innerHTML = `
      <div class="dp-wrap">
        <div class="dp-title">
          <h1 tabindex="-1" data-copy="title"></h1>
          <span class="dp-mode"></span>
        </div>
        <div class="dp-layout">
          <form autocomplete="off">
            <div class="dp-id">
              <img src="../arcade/art/mark.svg" alt="" width="56" height="42">
              <h2><bdi></bdi></h2>
            </div>
            <label for="${id}-alias"><span data-copy="alias"></span> <small data-copy="optional"></small></label>
            <input id="${id}-alias" type="text" name="alias" dir="auto" spellcheck="false"
              aria-describedby="${id}-hint ${id}-error" autocomplete="off">
            <p id="${id}-hint" data-copy="hint"></p>
            <p id="${id}-error" class="dp-error" role="alert"></p>
            <div class="dp-storage">
              <label><input type="checkbox" name="remember"> <span data-copy="remember"></span></label>
              <p data-copy="privacy"></p>
            </div>
            <button type="submit" data-action="save-profile" data-copy="save"></button>
            <button type="button" data-action="forget-profile" data-copy="forget"></button>
            <p role="status"></p>
          </form>
          <section>
            <div class="dp-scene">
              <div class="dp-portrait" aria-hidden="true"></div>
              <div class="dp-caption"><h2><bdi></bdi></h2><strong></strong></div>
            </div>
            <p data-copy="portrait"></p>
            <dl>
              <div><dt data-copy="palette"></dt><dd><span class="dp-swatch" aria-hidden="true"></span><span class="dp-palette"></span></dd></div>
              <div><dt data-copy="accessory"></dt><dd class="dp-accessory"></dd></div>
              <div><dt data-copy="neckwear"></dt><dd class="dp-scarf"></dd></div>
              <div><dt data-copy="badge"></dt><dd class="dp-badge"></dd></div>
              <div><dt data-copy="expression"></dt><dd class="dp-expression"></dd></div>
            </dl>
          </section>
        </div>
      </div>
      <dialog role="alertdialog" aria-labelledby="${id}-ask" aria-describedby="${id}-loss">
        <h2 id="${id}-ask" data-copy="ask"></h2>
        <p id="${id}-loss" data-copy="loss"></p>
        <div>
          <button type="button" data-action="keep-profile" data-copy="cancel"></button>
          <button type="button" data-action="confirm-forget" data-copy="confirm"></button>
        </div>
      </dialog>`;
    root.replaceChildren(panel);

    const find = selector => panel.querySelector(selector);
    const form = find("form");
    const { alias, remember } = form.elements;
    const forget = find("[data-action=forget-profile]");
    const question = find("dialog");
    const portrait = find(".dp-portrait");
    const status = find("[role=status]");
    const { store } = ctx;
    alias.value = store.read().alias;
    remember.checked = false;
    let message = "";

    function refresh() {
      const t = copy[ctx.lang];
      // Another tab can create a copy even while this guest is still editing in memory.
      const profile = store.read({ checkStorage: true });
      const { warning, canForget } = store.status();
      panel.lang = ctx.lang;
      panel.classList.toggle("dp-large", ctx.large);
      panel.classList.toggle("dp-reduced", ctx.reduced);
      for (const node of panel.querySelectorAll("[data-copy]")) {
        node.textContent = t[node.dataset.copy];
      }
      find(".dp-id bdi").textContent = profile.alias || t.guest;
      const uncertain = ["unavailable", "writeFailed", "removeFailed"].includes(warning);
      find(".dp-mode").textContent = profile.persistent ? t.saved : uncertain ? t.uncertain : t.memory;
      const hideRemember = profile.persistent || warning === "changed";
      if (hideRemember && document.activeElement === remember) {
        find("[data-action=save-profile]").focus();
      }
      // Another tab's change withdraws the question. So does leaving the page, which takes it off the top layer.
      if (question.open && (!canForget || !question.matches(":modal"))) question.close();
      if (!canForget && document.activeElement === forget) alias.focus();
      if (hideRemember) remember.checked = false;
      remember.parentElement.hidden = hideRemember;
      forget.hidden = !canForget;
      const nameError = alias.value.trim() ? t.invalidName : t.spacesOnly;
      find(".dp-error").textContent = alias.hasAttribute("aria-invalid") ? nameError : "";
      status.classList.toggle("dp-error", Boolean(warning));
      status.textContent = t[warning] || t[message] || "";

      const look = (ctx.shownLook || starterLook)(profile.look || DEFAULT_LOOK, !profile.look);
      const illustrated = typeof globalThis.DDLook?.render === "function";
      const summary = find("section");
      const [light, , base, shadow] = colours.paint(look.palette).portrait;
      summary.dataset.palette = look.palette;
      summary.style.setProperty("--dp-tint", "#" + light);
      summary.style.setProperty("--dp-base", "#" + base);
      summary.style.setProperty("--dp-shade", "#" + shadow);
      find(".dp-caption bdi").textContent = look.name;
      find(".dp-caption strong").textContent = profile.look ? t.look : t.defaultLook;
      find("[data-copy=portrait]").hidden = illustrated || !profile.look;
      find(".dp-palette").textContent = t[look.palette];
      find(".dp-accessory").textContent = t[look.accessory];
      find(".dp-scarf").textContent = t[look.accessory === "scarf" ? "scarf" : look.scarf ?? "raspberry"];
      find(".dp-badge").textContent = t[look.badge ?? "star"];
      find(".dp-expression").textContent = t[look.expression];
      // Keep user text out of decorative HTML, even if a renderer includes a title.
      if (illustrated) {
        portrait.innerHTML = globalThis.DDLook.render({ ...look, name: DEFAULT_LOOK.name }, look.accessory);
      } else if (portrait.firstElementChild?.localName !== "img") {
        // A nickname or colour change mustn't restart the standalone image request.
        portrait.innerHTML = '<img src="../arcade/art/pip.webp" alt="" width="1152" height="1152">';
      }
    }

    form.addEventListener("focusin", ({ target }) => {
      if (!target.matches(":focus-visible")) return;
      // The checkbox can fit onscreen while its wrapped label is still clipped.
      const area = target === remember ? remember.parentElement : target;
      area.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
    });
    form.addEventListener("input", () => {
      alias.removeAttribute("aria-invalid");
      find(".dp-error").textContent = "";
      message = "";
      if (!store.status().warning) status.textContent = "";
    });
    form.addEventListener("submit", event => {
      event.preventDefault();
      if (normalizeName(alias.value) === null) {
        alias.setAttribute("aria-invalid", "true");
        refresh();
        alias.focus();
        return;
      }
      const result = store.saveAlias(alias.value, remember.checked);
      alias.value = store.read().alias;
      remember.checked = false;
      message = result.persistent ? "stored" : "updated";
      refresh();
    });
    // The browser keeps focus in the question, closes it on Escape and returns focus here.
    forget.addEventListener("click", () => question.showModal());
    find("[data-action=keep-profile]").addEventListener("click", () => question.close());
    find("[data-action=confirm-forget]").addEventListener("click", () => {
      question.close();
      const result = store.forget();
      message = result.ok ? "forgotten" : "";
      remember.checked = false;
      if (result.ok) alias.focus();
      refresh();
    });

    refresh();
    return { refresh, destroy() { panel.remove(); } };
  }

  globalThis.DDProfile = { KEY, openStore, mount };
})();
