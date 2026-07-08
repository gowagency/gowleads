// Gow Leads — service worker
// Resolve contatos escondidos atrás de links: wa.me/message/CODE (link curto
// do WhatsApp Business, que não contém o número) e páginas do Linktree.

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === "resolveContacts") {
    resolveContacts(msg.links || []).then(sendResponse).catch(() => sendResponse(null));
    return true; // resposta assíncrona
  }
});

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;

async function fetchText(url) {
  try {
    const res = await fetch(url, { redirect: "follow", credentials: "omit" });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

// Extrai um telefone BR de um HTML (vários formatos possíveis)
function phoneFromHtml(html) {
  if (!html) return null;
  const patterns = [
    /"(?:phone|phone_number|phoneNumber)"\s*:\s*"?\+?(\d{10,15})/,
    /wa\.me\/(?:\+)?(\d{10,15})/,
    /api\.whatsapp\.com\/send\/?\?phone=(?:%2B|\+)?(\d{10,15})/,
    /\+55[\s ]?\(?(\d{2})\)?[\s .-]?(9?\d{4})[\s.-]?(\d{4})/,
    /\b(55\d{10,11})\b/
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (!m) continue;
    const digits = m.slice(1).filter(Boolean).join("").replace(/\D/g, "") || m[0].replace(/\D/g, "");
    if (digits.length >= 10 && digits.length <= 15) return digits;
  }
  return null;
}

// wa.me/message/CODE redireciona para api.whatsapp.com/message/CODE,
// cuja página contém o número do negócio.
async function resolveWaMessage(url) {
  const html = await fetchText(url.replace(/^http:/, "https:"));
  return phoneFromHtml(html);
}

async function resolveContacts(links) {
  const out = { whatsapp: null, email: null };

  for (const link of links) {
    if (out.whatsapp && out.email) break;

    if (/(?:wa\.me|api\.whatsapp\.com)\/message\//i.test(link)) {
      if (!out.whatsapp) out.whatsapp = await resolveWaMessage(link);

    } else if (/linktr\.ee\//i.test(link)) {
      const html = await fetchText(link);
      if (!html) continue;
      if (!out.whatsapp) {
        out.whatsapp = phoneFromHtml(html);
        if (!out.whatsapp) {
          const waMsg = html.match(/https?:\/\/(?:wa\.me|api\.whatsapp\.com)\/message\/[A-Za-z0-9]+/);
          if (waMsg) out.whatsapp = await resolveWaMessage(waMsg[0]);
        }
      }
      if (!out.email) {
        const em = html.match(EMAIL_RE);
        if (em && !/\.(png|jpg|svg|webp)$/i.test(em[0])) out.email = em[0];
      }
    }
  }
  return out;
}
