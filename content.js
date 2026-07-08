// Gow Leads — content script
// Roda em instagram.com, detecta páginas de perfil, captura dados via as APIs
// internas que o próprio Instagram usa e salva como lead.

(() => {
  const APP_ID = "936619743392459"; // x-ig-app-id usado pelo próprio site
  const RESERVED = new Set([
    "explore", "reels", "reel", "direct", "stories", "accounts", "p", "tv",
    "about", "developer", "developers", "legal", "session", "graphql", "api",
    "challenge", "emails", "your_activity", "settings", "archive", "inbox"
  ]);
  const PROFILE_SUBPAGES = new Set(["reels", "tagged", "saved", "followers", "following"]);
  const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
  const GENERIC_CATS = new Set([
    "none", "empresa local", "local business", "empreendedor(a)", "entrepreneur",
    "produto/serviço", "product/service", "marca", "brand", "comunidade", "community"
  ]);

  // Nichos macro detectados por palavras-chave em nome + @ + bio + categoria
  const NICHES = [
    { seg: "Ótica / Acessórios", kws: ["otica", "oculos", "eyewear", "sunglasses", "relogio", "joia", "semijoia", "acessorio"] },
    { seg: "Alimentação", kws: ["confeitaria", "biscoiteria", "doceria", "doces", "bolo", "padaria", "pizza", "hamburgue", "burger", "restaurante", "comida", "lanch", "acai", "sorvete", "cafeteria", "coffee", "marmita", "gastronomia", "churrasc", "sushi", "salgado", "brownie", "brigadeiro", "cupcake", "chocolate", "bistro", "pastel", "delivery de comida", "food"] },
    { seg: "Beleza / Estética", kws: ["salao de beleza", "cabelo", "cabeleireir", "barbearia", "barber", "estetica", "sobrancelha", "cilios", "unha", "manicure", "maquiagem", "makeup", "depilacao", "skincare", "lash", "nail", "beauty"] },
    { seg: "Saúde / Bem-estar", kws: ["clinica", "odonto", "dentista", "fisioterap", "psicolog", "nutricion", "medic", "farmacia", "academia", "crossfit", "pilates", "personal trainer", "podolog", "dermato", "oftalmo", "terapia"] },
    { seg: "Pet", kws: ["petshop", "pet shop", "veterinari", "banho e tosa", "racao"] },
    { seg: "Moda / Vestuário", kws: ["moda", "boutique", "vestuario", "roupa", "jeans", "calcado", "sapato", "tenis", "bolsa", "lingerie", "moda praia", "fashion", "outlet", "infantil", "kids"] },
    { seg: "Casa / Construção", kws: ["moveis", "decoracao", "colchoes", "colchao", "construcao", "marcenaria", "vidracaria", "arquitet", "engenharia", "imobiliaria", "imoveis", "corretor", "tintas", "planejados", "eletrica", "hidraulica"] },
    { seg: "Automotivo", kws: ["automotiv", "autopecas", "auto pecas", "oficina", "funilaria", "pneu", "lava jato", "lava-car", "mecanica", "concessionaria", "motos"] },
    { seg: "Educação", kws: ["escola", "curso", "aulas", "professor", "idiomas", "ingles", "faculdade", "ensino", "educacao"] },
    { seg: "Eventos / Fotografia", kws: ["festa", "eventos", "buffet", "fotograf", "filmagem", "cerimonial", "baloes", "coffee break"] },
    { seg: "Serviços profissionais", kws: ["assistencia tecnica", "celular", "informatica", "grafica", "contabil", "advocacia", "advogad", "seguros", "financeir", "consultoria"] }
  ];

  let lastPath = null;
  let host = null;
  let shadow = null;

  // ---------------------------------------------------------------- rotas SPA
  setInterval(() => {
    if (location.pathname !== lastPath) {
      lastPath = location.pathname;
      onRouteChange();
    }
  }, 700);

  function usernameFromPath() {
    const segs = location.pathname.replace(/^\/+|\/+$/g, "").split("/").filter(Boolean);
    if (!segs.length) return null;
    const first = decodeURIComponent(segs[0]);
    if (RESERVED.has(first.toLowerCase())) return null;
    if (segs.length === 1) return first;
    if (segs.length === 2 && PROFILE_SUBPAGES.has(segs[1].toLowerCase())) return first;
    return null;
  }

  function onRouteChange() {
    const user = usernameFromPath();
    ensureHost();
    hidePanel();
    if (user) showFab(user);
    else hideFab();
  }

  function pageIsDark() {
    const bg = getComputedStyle(document.body).backgroundColor;
    const m = bg && bg.match(/\d+/g);
    if (!m || m.length < 3) return true;
    const [r, g, b] = m.map(Number);
    return 0.299 * r + 0.587 * g + 0.114 * b < 128;
  }

  // ---------------------------------------------------------------- UI (shadow DOM)
  function ensureHost() {
    if (host && document.documentElement.contains(host)) return;
    host = document.createElement("div");
    host.id = "gow-prospect-host";
    document.documentElement.appendChild(host);
    shadow = host.attachShadow({ mode: "open" });

    // Impede que os atalhos de teclado do Instagram (N = notificações etc.)
    // disparem enquanto o usuário digita dentro da extensão.
    ["keydown", "keyup", "keypress"].forEach((t) =>
      host.addEventListener(t, (e) => e.stopPropagation())
    );

    const style = document.createElement("style");
    style.textContent = `
      :host { all: initial; }
      * { box-sizing: border-box; font-family: "DM Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }

      .fab {
        position: fixed; right: 24px; top: 16px; z-index: 999999;
        border-radius: 999px; padding: 12px 20px; font-size: 14px; font-weight: 700;
        cursor: pointer; display: none; align-items: center; gap: 8px;
        letter-spacing: .01em; border: 1px solid transparent;
      }
      .fab.light { background: #fff; color: #000; border-color: #e5e5e5;
        box-shadow: 0 6px 24px rgba(255,255,255,.18), 0 4px 16px rgba(0,0,0,.4); }
      .fab.light:hover { background: #f0f0f0; }
      .fab.dark { background: #0a0a0a; color: #fff; border-color: #2a2a2a;
        box-shadow: 0 8px 30px rgba(0,0,0,.3); }
      .fab.dark:hover { background: #1c1c1c; }
      .fab .dot { width: 8px; height: 8px; border-radius: 50%; background: #16a34a; }
      .fab.loading .dot { background: #f59e0b; animation: pulse 1s infinite; }
      @keyframes pulse { 50% { opacity: .3; } }

      .panel {
        position: fixed; right: 24px; top: 66px; z-index: 999999;
        width: 400px; max-height: calc(100vh - 90px); overflow-y: auto;
        border-radius: 16px; padding: 18px; display: none;
        font-size: 13px; line-height: 1.45;
        background: #0f0f0f; color: #eee; border: 1px solid #262626;
        box-shadow: 0 20px 60px rgba(0,0,0,.5);
      }
      .panel.open { display: block; }

      .head { display: flex; gap: 12px; align-items: center; margin-bottom: 12px; }
      .avatar { width: 48px; height: 48px; border-radius: 50%; object-fit: cover; background: #222;
        display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 18px; color: #888; }
      .name { font-size: 15px; font-weight: 700; color: #fff; }
      .user { color: #9ca3af; font-size: 12px; }
      .chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 10px 0; }
      .chip { background: #1a1a1a; border: 1px solid #2e2e2e; color: #d1d5db;
        border-radius: 999px; padding: 3px 10px; font-size: 11px; }
      .chip.hl { border-color: #4ade80; color: #4ade80; }
      .row { display: flex; gap: 8px; margin: 4px 0; }
      .row .k { color: #6b7280; min-width: 84px; flex-shrink: 0; }
      .row .v { color: #e5e7eb; word-break: break-word; }
      .row .v a { color: #93c5fd; text-decoration: none; }
      .sec { margin-top: 14px; }
      .sec h4 { margin: 0 0 6px; font-size: 11px; text-transform: uppercase;
        letter-spacing: .08em; color: #6b7280; font-weight: 700; }
      .scorebar { height: 8px; border-radius: 999px; background: #1f1f1f; overflow: hidden; margin: 6px 0 4px; }
      .scorebar > div { height: 100%; border-radius: 999px; }
      .diag { margin: 0; padding-left: 16px; color: #d1d5db; }
      .diag li { margin: 3px 0; }
      textarea, select {
        width: 100%; background: #161616; color: #eee; border: 1px solid #2e2e2e;
        border-radius: 10px; padding: 9px 11px; font-size: 13px; margin-top: 4px;
      }
      textarea { min-height: 96px; resize: vertical; }
      .btns { display: flex; gap: 8px; margin-top: 14px; }
      button.primary {
        flex: 1; background: #fff; color: #000; border: none; border-radius: 10px;
        padding: 10px; font-size: 13px; font-weight: 700; cursor: pointer;
      }
      button.primary:hover { background: #e5e5e5; }
      button.ghost {
        background: transparent; color: #9ca3af; border: 1px solid #2e2e2e;
        border-radius: 10px; padding: 10px 14px; font-size: 13px; cursor: pointer;
      }
      .saved { color: #4ade80; font-weight: 700; text-align: center; margin-top: 10px; display: none; }
      .err { color: #f87171; }

      /* ---------- tema claro (quando a página do Instagram está clara) */
      .panel.light { background: #fff; color: #1f2937; border-color: #e5e7eb;
        box-shadow: 0 20px 60px rgba(0,0,0,.18); }
      .panel.light .name { color: #111; }
      .panel.light .user { color: #6b7280; }
      .panel.light .avatar { background: #f3f4f6; color: #9ca3af; }
      .panel.light .chip { background: #f3f4f6; border-color: #e5e7eb; color: #374151; }
      .panel.light .chip.hl { border-color: #16a34a; color: #15803d; }
      .panel.light .row .v { color: #1f2937; }
      .panel.light .row .v a { color: #2563eb; }
      .panel.light .scorebar { background: #e5e7eb; }
      .panel.light .diag { color: #374151; }
      .panel.light textarea, .panel.light select {
        background: #f9fafb; color: #111; border-color: #d1d5db; }
      .panel.light button.primary { background: #000; color: #fff; }
      .panel.light button.primary:hover { background: #262626; }
      .panel.light button.ghost { color: #4b5563; border-color: #d1d5db; }
      .panel.light .saved { color: #15803d; }
    `;
    shadow.appendChild(style);

    const fab = document.createElement("button");
    fab.className = "fab";
    fab.innerHTML = `<span class="dot"></span><span class="label">Capturar lead</span>`;
    fab.addEventListener("click", onFabClick);
    shadow.appendChild(fab);

    const panel = document.createElement("div");
    panel.className = "panel";
    shadow.appendChild(panel);
  }

  const $fab = () => shadow.querySelector(".fab");
  const $panel = () => shadow.querySelector(".panel");

  function applyTheme() {
    const dark = pageIsDark();
    const fab = $fab();
    const panel = $panel();
    // fundo escuro → botão claro (contraste); fundo claro → botão escuro
    fab.classList.toggle("light", dark);
    fab.classList.toggle("dark", !dark);
    // painel acompanha o tema da página
    panel.classList.toggle("light", !dark);
  }

  function showFab(username) {
    const fab = $fab();
    fab.style.display = "flex";
    fab.dataset.username = username;
    fab.classList.remove("loading");
    fab.querySelector(".label").textContent = "Capturar lead";
    applyTheme();
  }
  function hideFab() { if (shadow) $fab().style.display = "none"; }
  function hidePanel() { if (shadow) $panel().classList.remove("open"); }

  async function onFabClick() {
    const fab = $fab();
    const panel = $panel();
    if (panel.classList.contains("open")) { hidePanel(); return; }
    const username = fab.dataset.username;
    fab.classList.add("loading");
    fab.querySelector(".label").textContent = "Analisando…";
    try {
      const user = await fetchProfile(username);
      const posts = await fetchPosts(username, user);
      const contacts = await extractContacts(user);
      const lead = buildLead(username, user, posts, contacts);
      const existing = await getSavedLead(username);
      renderPanel(lead, existing);
    } catch (e) {
      renderError(e);
    } finally {
      fab.classList.remove("loading");
      fab.querySelector(".label").textContent = "Capturar lead";
    }
  }

  // ---------------------------------------------------------------- dados
  async function fetchProfile(username) {
    const url = `https://www.instagram.com/api/v1/users/web_profile_info/?username=${encodeURIComponent(username)}`;
    const res = await fetch(url, {
      headers: { "x-ig-app-id": APP_ID, "accept": "*/*" },
      credentials: "include"
    });
    if (!res.ok) throw new Error(`Instagram respondeu HTTP ${res.status}. Confira se você está logado.`);
    const json = await res.json();
    const user = json?.data?.user;
    if (!user) throw new Error("Perfil não encontrado na resposta do Instagram.");
    return user;
  }

  // Posts recentes: tenta o que veio no web_profile_info; se vazio (comum
  // hoje em dia), usa o endpoint de feed — o mesmo que carrega o grid.
  async function fetchPosts(username, user) {
    const edges = user.edge_owner_to_timeline_media?.edges ?? [];
    if (edges.length) {
      return edges.map((e) => ({
        ts: e.node?.taken_at_timestamp,
        likes: e.node?.edge_liked_by?.count ?? e.node?.edge_media_preview_like?.count ?? -1,
        comments: e.node?.edge_media_to_comment?.count ?? 0,
        isVideo: !!e.node?.is_video
      })).filter((p) => p.ts);
    }
    try {
      const res = await fetch(
        `https://www.instagram.com/api/v1/feed/user/${encodeURIComponent(username)}/username/?count=12`,
        { headers: { "x-ig-app-id": APP_ID, "accept": "*/*" }, credentials: "include" }
      );
      if (!res.ok) return [];
      const json = await res.json();
      return (json.items || []).map((it) => ({
        ts: it.taken_at,
        likes: it.like_count ?? -1,
        comments: it.comment_count ?? 0,
        isVideo: it.media_type === 2
      })).filter((p) => p.ts);
    } catch {
      return [];
    }
  }

  // ---------------------------------------------------------------- telefone
  function normalizePhone(raw) {
    if (!raw) return null;
    let d = String(raw).replace(/\D/g, "");
    if (d.length === 10 || d.length === 11) d = "55" + d;   // sem DDI → assume BR
    if (d.length < 12 || d.length > 13 || !d.startsWith("55")) return null;
    return d; // ex.: 5527999999999
  }

  function formatPhone(digits) {
    if (!digits) return null;
    const ddd = digits.slice(2, 4);
    const rest = digits.slice(4);
    const p1 = rest.slice(0, rest.length - 4);
    const p2 = rest.slice(-4);
    return `+55 (${ddd}) ${p1}-${p2}`;
  }

  function linkType(url) {
    if (/(?:wa\.me|api\.whatsapp\.com)\/message\//i.test(url)) return "whatsapp (link curto)";
    if (/wa\.me\/|whatsapp\.com/i.test(url)) return "whatsapp";
    if (/linktr\.ee/i.test(url)) return "linktree";
    if (/beacons\.ai|bio\.link|linkin\.bio|taplink/i.test(url)) return "agregador de links";
    if (/ifood|goomer|anota\.ai|cardapio/i.test(url)) return "cardápio/delivery";
    if (/instagram\.com|threads\.net/i.test(url)) return "rede social";
    return "site";
  }

  async function extractContacts(user) {
    const bio = user.biography || "";
    const links = [];
    if (user.external_url) links.push(user.external_url);
    (user.bio_links || []).forEach((l) => { if (l && l.url && !links.includes(l.url)) links.push(l.url); });

    // 1) número direto: campo comercial, link wa.me/<número> ou telefone na bio
    let whatsapp = normalizePhone(user.business_phone_number);
    if (!whatsapp) {
      for (const l of links) {
        const m = l.match(/(?:wa\.me\/|whatsapp\.com\/send\/?\?phone=)(?:%2B|\+)?(\d{10,15})/i);
        if (m) { whatsapp = normalizePhone(m[1]); if (whatsapp) break; }
      }
    }
    if (!whatsapp) {
      const m = bio.match(/(?:\+?55[\s.\-]?)?\(?\d{2}\)?[\s.\-]?9?\s?\d{4}[\s.\-]?\d{4}/);
      if (m) whatsapp = normalizePhone(m[0]);
    }

    let email = user.business_email || null;
    if (!email) {
      const m = bio.match(EMAIL_RE);
      if (m) email = m[0];
    }

    // 2) número escondido atrás de wa.me/message/CODE ou linktree →
    //    resolve no service worker (precisa de acesso cross-origin)
    const needsResolve = links.filter((l) =>
      /(?:wa\.me|api\.whatsapp\.com)\/message\//i.test(l) || /linktr\.ee\//i.test(l)
    );
    if ((!whatsapp || !email) && needsResolve.length) {
      try {
        const r = await chrome.runtime.sendMessage({ type: "resolveContacts", links: needsResolve });
        if (r) {
          if (!whatsapp && r.whatsapp) whatsapp = normalizePhone(r.whatsapp);
          if (!email && r.email) email = r.email;
        }
      } catch { /* service worker indisponível — segue sem */ }
    }

    const site = links.find((l) => !/wa\.me|whatsapp/i.test(l)) || links[0] || null;
    return { whatsapp, email, site, links };
  }

  // ---------------------------------------------------------------- nicho
  function normalizeText(s) {
    return (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }

  function detectNiche(user) {
    const hay = normalizeText([
      user.full_name, user.username, user.biography,
      user.category_name, user.business_category_name
    ].filter(Boolean).join(" "));
    for (const n of NICHES) {
      if (n.kws.some((kw) => hay.includes(kw))) return n.seg;
    }
    return null;
  }

  function resolveSegment(user) {
    const raw = user.category_name || user.business_category_name || null;
    const cat = raw && !GENERIC_CATS.has(normalizeText(raw)) ? raw : null;
    const niche = detectNiche(user);
    // nicho detectado pela leitura do perfil vence categoria genérica
    return { segment: niche || cat || (raw && normalizeText(raw) !== "none" ? raw : null), igCategory: raw };
  }

  // ---------------------------------------------------------------- análise
  function analyze(user, posts, contacts) {
    const followers = user.edge_followed_by?.count ?? 0;
    const following = user.edge_follow?.count ?? 0;
    const mediaCount = user.edge_owner_to_timeline_media?.count ?? 0;
    const nowS = Date.now() / 1000;

    const ts = posts.map((p) => p.ts).sort((a, b) => b - a);
    let postsPerMonth = null;
    let lastPostDays = null;
    if (ts.length) {
      lastPostDays = Math.max(0, Math.round((nowS - ts[0]) / 86400));
      if (ts.length >= 3) {
        const spanDays = (ts[0] - ts[ts.length - 1]) / 86400;
        postsPerMonth = spanDays > 2
          ? +(((ts.length - 1) / spanDays) * 30).toFixed(1)
          : ts.length;
      } else {
        postsPerMonth = ts.length;
      }
    }

    let engagement = null;
    const withLikes = posts.filter((p) => p.likes >= 0);
    if (withLikes.length && followers > 0) {
      const avg = withLikes.reduce((s, p) => s + p.likes + p.comments, 0) / withLikes.length;
      engagement = +((avg / followers) * 100).toFixed(2);
    }

    const videoRatio = posts.length
      ? +(posts.filter((p) => p.isVideo).length / posts.length).toFixed(2)
      : null;

    // --- nota de presença digital (0–100)
    let score = 0;
    if (postsPerMonth != null) score += Math.min(30, (postsPerMonth / 12) * 30); else score += 8;
    if (lastPostDays != null) score += lastPostDays <= 7 ? 15 : lastPostDays <= 21 ? 10 : lastPostDays <= 45 ? 5 : 0;
    if (engagement != null) score += engagement >= 3 ? 25 : engagement >= 1.5 ? 18 : engagement >= 0.7 ? 10 : 4; else score += 8;
    if ((user.biography || "").length > 20) score += 5;
    if (user.category_name || user.business_category_name) score += 3;
    if (contacts.site) score += 7;
    if (contacts.whatsapp || contacts.email) score += 10;
    if (videoRatio != null) score += videoRatio >= 0.4 ? 10 : videoRatio >= 0.2 ? 6 : 2;
    score = Math.round(Math.min(100, score));

    // --- diagnóstico
    const diagnosis = [];
    if (postsPerMonth != null) {
      diagnosis.push(`Publica ~${postsPerMonth} post(s)/mês${postsPerMonth < 8 ? " — frequência baixa para manter alcance" : postsPerMonth >= 12 ? " — frequência saudável" : ""}.`);
    } else {
      diagnosis.push("Sem posts recentes visíveis para medir frequência.");
    }
    if (lastPostDays != null) {
      if (lastPostDays > 45) diagnosis.push(`Última publicação há ${lastPostDays} dias — perfil praticamente inativo.`);
      else if (lastPostDays > 21) diagnosis.push(`Última publicação há ${lastPostDays} dias — ritmo irregular.`);
      else diagnosis.push(`Última publicação há ${lastPostDays} dia(s).`);
    }
    if (engagement != null) {
      diagnosis.push(`Engajamento médio de ${engagement}% por post${engagement < 1 ? " — abaixo do ideal (1–3%)" : engagement >= 3 ? " — acima da média" : ""}.`);
    } else {
      diagnosis.push("Curtidas ocultas ou indisponíveis — engajamento não mensurável.");
    }
    if (videoRatio != null && videoRatio < 0.3) diagnosis.push("Pouco conteúdo em vídeo/Reels — formato que mais entrega alcance orgânico hoje.");
    if (!contacts.whatsapp && !contacts.email) diagnosis.push("Nenhum canal de contato direto (WhatsApp/e-mail) visível na bio — perde conversão.");
    if (!contacts.site) diagnosis.push("Sem link externo na bio (site, cardápio, catálogo ou linktree).");
    if (followers < 3000) diagnosis.push(`Base pequena de seguidores (${followers.toLocaleString("pt-BR")}) — espaço para crescimento local com anúncios.`);

    // --- serviços recomendados
    const services = [];
    const isBiz = !!(user.is_business_account || user.is_professional_account ||
      user.business_address_json || detectNiche(user));
    const activeOk = postsPerMonth != null && postsPerMonth >= 8 && (lastPostDays ?? 99) <= 21;

    // negócio local com base pequena/média ou engajamento fraco → anúncios
    if (isBiz && (followers < 50000 || (engagement != null && engagement < 1.5))) {
      services.push("Tráfego pago (anúncios)");
    }
    if (!activeOk) services.push("Gestão de redes sociais");
    if (videoRatio != null && videoRatio < 0.3) services.push("Produção de Reels / vídeo");
    if (!contacts.whatsapp && !contacts.site) services.push("Otimização de bio e canais de contato");
    if (!services.length) services.push("Gestão de redes sociais");

    // se o perfil está parado, gestão vem antes de anúncios
    if (!activeOk && services.includes("Gestão de redes sociais") && services[0] !== "Gestão de redes sociais"
        && (postsPerMonth == null || postsPerMonth < 4 || (lastPostDays ?? 0) > 45)) {
      services.splice(services.indexOf("Gestão de redes sociais"), 1);
      services.unshift("Gestão de redes sociais");
    }

    return {
      followers, following, mediaCount, postsPerMonth, lastPostDays,
      engagement, videoRatio, score, diagnosis, services
    };
  }

  function parseAddress(user) {
    if (!user.business_address_json) return null;
    try {
      const a = JSON.parse(user.business_address_json);
      const parts = [a.street_address, a.city_name, a.zip_code].filter(Boolean);
      return parts.length ? parts.join(", ") : null;
    } catch { return null; }
  }

  function buildLead(username, user, posts, contacts) {
    const analysis = analyze(user, posts, contacts);
    const { segment, igCategory } = resolveSegment(user);
    return {
      username,
      profileUrl: `https://www.instagram.com/${username}/`,
      name: user.full_name || username,
      segment,
      igCategory,
      bio: user.biography || "",
      address: parseAddress(user),
      whatsapp: contacts.whatsapp ? formatPhone(contacts.whatsapp) : null,
      whatsappRaw: contacts.whatsapp || null,
      email: contacts.email,
      site: contacts.site,
      links: contacts.links,
      profilePic: user.profile_pic_url || null,
      isBusiness: !!(user.is_business_account || user.is_professional_account),
      isPrivate: !!user.is_private,
      ...analysis
    };
  }

  // ---------------------------------------------------------------- storage
  async function getSavedLead(username) {
    const { leads = {} } = await chrome.storage.local.get("leads");
    return leads[username] || null;
  }

  async function saveLead(lead, notes, status) {
    const { leads = {} } = await chrome.storage.local.get("leads");
    const prev = leads[lead.username];
    leads[lead.username] = {
      ...lead,
      notes: notes ?? prev?.notes ?? "",
      status: status ?? prev?.status ?? "novo",
      firstCapturedAt: prev?.firstCapturedAt || Date.now(),
      updatedAt: Date.now()
    };
    await chrome.storage.local.set({ leads });
  }

  // ---------------------------------------------------------------- render
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function renderError(e) {
    const panel = $panel();
    panel.textContent = "";
    panel.appendChild(el("div", "err", `Não consegui capturar este perfil: ${e.message}`));
    panel.classList.add("open");
    applyTheme();
  }

  function scoreColor(score) {
    return score >= 70 ? "#4ade80" : score >= 40 ? "#facc15" : "#f87171";
  }

  function renderPanel(lead, existing) {
    const panel = $panel();
    panel.textContent = "";

    // cabeçalho
    const head = el("div", "head");
    if (lead.profilePic) {
      const img = el("img", "avatar");
      img.src = lead.profilePic;
      img.onerror = () => { img.replaceWith(el("div", "avatar", lead.name[0]?.toUpperCase() || "?")); };
      head.appendChild(img);
    } else {
      head.appendChild(el("div", "avatar", lead.name[0]?.toUpperCase() || "?"));
    }
    const hInfo = el("div");
    hInfo.appendChild(el("div", "name", lead.name));
    hInfo.appendChild(el("div", "user", `@${lead.username}`));
    head.appendChild(hInfo);
    panel.appendChild(head);

    // chips
    const chips = el("div", "chips");
    if (lead.segment) chips.appendChild(el("span", "chip hl", lead.segment));
    if (lead.igCategory && lead.igCategory !== lead.segment) chips.appendChild(el("span", "chip", lead.igCategory));
    chips.appendChild(el("span", "chip", `${lead.followers.toLocaleString("pt-BR")} seguidores`));
    if (lead.postsPerMonth != null) chips.appendChild(el("span", "chip", `${lead.postsPerMonth} posts/mês`));
    if (lead.engagement != null) chips.appendChild(el("span", "chip", `${lead.engagement}% engajamento`));
    if (lead.isPrivate) chips.appendChild(el("span", "chip", "perfil privado"));
    panel.appendChild(chips);

    // contatos
    const addRow = (k, v, href) => {
      if (!v) return;
      const r = el("div", "row");
      r.appendChild(el("span", "k", k));
      const vEl = el("span", "v");
      if (href) {
        const a = el("a", null, v);
        a.href = href; a.target = "_blank"; a.rel = "noopener";
        vEl.appendChild(a);
      } else {
        vEl.textContent = v;
      }
      r.appendChild(vEl);
      panel.appendChild(r);
    };
    addRow("WhatsApp", lead.whatsapp, lead.whatsappRaw ? `https://wa.me/${lead.whatsappRaw}` : null);
    addRow("E-mail", lead.email, lead.email ? `mailto:${lead.email}` : null);
    addRow("Endereço", lead.address);
    (lead.links || []).forEach((l) => {
      const t = linkType(l);
      if (t === "rede social") return;
      addRow(t.charAt(0).toUpperCase() + t.slice(1), l.replace(/^https?:\/\//, ""), l);
    });

    // nota
    const secScore = el("div", "sec");
    secScore.appendChild(el("h4", null, `Presença digital — nota ${lead.score}/100`));
    const bar = el("div", "scorebar");
    const fill = el("div");
    fill.style.width = `${lead.score}%`;
    fill.style.background = scoreColor(lead.score);
    bar.appendChild(fill);
    secScore.appendChild(bar);
    panel.appendChild(secScore);

    // diagnóstico
    const secDiag = el("div", "sec");
    secDiag.appendChild(el("h4", null, "Diagnóstico"));
    const ul = el("ul", "diag");
    lead.diagnosis.forEach((d) => ul.appendChild(el("li", null, d)));
    secDiag.appendChild(ul);
    panel.appendChild(secDiag);

    // serviços
    const secSvc = el("div", "sec");
    secSvc.appendChild(el("h4", null, "Serviços recomendados"));
    const svcChips = el("div", "chips");
    lead.services.forEach((s, i) => svcChips.appendChild(el("span", i === 0 ? "chip hl" : "chip", s)));
    secSvc.appendChild(svcChips);
    panel.appendChild(secSvc);

    // notas + status
    const secNotes = el("div", "sec");
    secNotes.appendChild(el("h4", null, "Anotações"));
    const notes = el("textarea");
    notes.placeholder = "Ex.: ofertar gestão de redes + anúncios…";
    notes.value = existing?.notes || "";
    secNotes.appendChild(notes);
    const status = document.createElement("select");
    ["novo", "contatado", "negociando", "fechado", "descartado"].forEach((s) => {
      const o = el("option", null, s.charAt(0).toUpperCase() + s.slice(1));
      o.value = s;
      status.appendChild(o);
    });
    status.value = existing?.status || "novo";
    secNotes.appendChild(status);
    panel.appendChild(secNotes);

    // botões
    const btns = el("div", "btns");
    const save = el("button", "primary", existing ? "Atualizar lead" : "Salvar lead");
    const close = el("button", "ghost", "Fechar");
    btns.appendChild(save);
    btns.appendChild(close);
    panel.appendChild(btns);
    const savedMsg = el("div", "saved", "Lead salvo ✓");
    panel.appendChild(savedMsg);

    save.addEventListener("click", async () => {
      await saveLead(lead, notes.value.trim(), status.value);
      savedMsg.style.display = "block";
      save.textContent = "Atualizar lead";
      setTimeout(() => { savedMsg.style.display = "none"; }, 2500);
    });
    close.addEventListener("click", hidePanel);

    panel.classList.add("open");
    applyTheme();
  }

  // boot
  onRouteChange();
})();
