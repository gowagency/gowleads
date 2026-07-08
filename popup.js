document.getElementById("abrir").addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html") });
});

chrome.storage.local.get("leads").then(({ leads = {} }) => {
  const list = Object.values(leads);
  document.getElementById("total").textContent = list.length;
  document.getElementById("novos").textContent = list.filter((l) => l.status === "novo").length;

  if (list.length) {
    const box = document.getElementById("recentes");
    box.textContent = "";
    list
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .slice(0, 5)
      .forEach((l) => {
        const d = document.createElement("div");
        d.className = "recent";
        d.textContent = `${l.name} `;
        const s = document.createElement("span");
        s.textContent = `@${l.username}`;
        d.appendChild(s);
        box.appendChild(d);
      });
  }
});
