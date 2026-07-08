# CLAUDE.md — Gow Leads

Contexto completo do projeto para agentes de IA (Claude Code) e novos
desenvolvedores. Leia este arquivo inteiro antes de mexer no código.

## O que é

Extensão Chrome (Manifest V3) da Gow Agency que captura perfis do Instagram
como leads de prospecção B2B local. O usuário (dono de agência) navega no
Instagram normalmente; ao abrir um perfil de negócio, clica em "Capturar
lead" e a extensão extrai contato/segmento/endereço, analisa os últimos
posts e gera diagnóstico + recomendação de serviço (gestão de redes, tráfego
pago, Reels, otimização de bio).

**Estado atual: v1.1.0 — 100% local, sem backend.** Dados em
`chrome.storage.local`. Próxima fase (ver Roadmap): backend, banco, auth,
multiusuário.

## Idioma e convenções

- Todo texto de UI, comentários novos, commits e PRs em **português do
  Brasil**. Identificadores de código em inglês.
- Sem framework, sem build, sem dependências: JS vanilla, HTML/CSS puros.
  Carrega direto via "Carregar sem compactação". Manter assim até o backend
  exigir tooling.
- DOM construído com `createElement`/`textContent` (nunca `innerHTML` com
  dados do lead) — os dados vêm de perfis de terceiros, tratar como não
  confiáveis.

## Arquitetura e arquivos

```
manifest.json    MV3; permissões: storage; hosts: instagram.com, wa.me,
                 api.whatsapp.com, linktr.ee; service worker + content script
content.js       Coração da extensão. Roda em instagram.com:
                 - detecta página de perfil (SPA: polling de pathname a 700ms)
                 - injeta FAB "Capturar lead" (topo direito) + painel, em
                   Shadow DOM (host #gow-prospect-host)
                 - captura via APIs internas do Instagram (ver Endpoints)
                 - extração de contatos, detecção de nicho, análise/nota,
                   recomendação de serviços, salvamento
background.js    Service worker. Uma função: resolver contatos cross-origin
                 (wa.me/message/CODE e páginas Linktree) via mensagem
                 {type:"resolveContacts", links:[...]}  → {whatsapp, email}
dashboard.html/.js  Painel de leads (página da extensão): tabela com busca,
                 filtros (status, segmento), ordenações, detalhe expansível
                 com diagnóstico e anotações, exportação CSV (separador ";",
                 BOM UTF-8 para Excel BR)
popup.html/.js   Popup do ícone: contadores + últimos 5 + botão para abrir
                 o dashboard
icons/           Logotipo Gow (G branco sobre preto) em 16/48/128px
```

## Endpoints do Instagram (pontos frágeis — manutenção provável aqui)

Todas as chamadas saem do content script (origem instagram.com), com
`credentials: "include"` (sessão logada do usuário) e header
`x-ig-app-id: 936619743392459` (id público usado pelo próprio site).

1. **Perfil**: `GET /api/v1/users/web_profile_info/?username=X`
   → `json.data.user`: full_name, biography, bio_links[], external_url,
   category_name, business_category_name, business_address_json (string
   JSON), business_email, business_phone_number, is_business_account,
   is_private, profile_pic_url, edge_followed_by.count, edge_follow.count,
   edge_owner_to_timeline_media.{count,edges}.
2. **Posts**: os `edges` do web_profile_info **costumam vir vazios**
   (mudança do Instagram em 2025). Fallback implementado:
   `GET /api/v1/feed/user/{username}/username/?count=12`
   → `items[]`: taken_at, like_count, comment_count, media_type (1=foto,
   2=vídeo, 8=carrossel).
3. Se ambos quebrarem um dia, alternativas conhecidas: GraphQL
   `doc_id`-based queries (instáveis) ou a rota oficial **Instagram Graph
   API / Business Discovery** (ver Roadmap).

## Extração de WhatsApp (ordem de tentativa)

1. `business_phone_number` do perfil
2. Link `wa.me/<número>` ou `whatsapp.com/send?phone=` na bio
3. Telefone escrito na bio (regex BR, com ou sem +55/DDD)
4. **Link curto `wa.me/message/CODE`** (não contém o número!) → o
   background.js faz fetch da página (segue redirect para
   api.whatsapp.com/message/CODE) e procura o número no HTML — melhor
   esforço, pode falhar se o WhatsApp não renderizar o número server-side
5. **Linktree** → background.js baixa a página e procura wa.me/telefone/
   e-mail; se achar outro wa.me/message, resolve recursivamente (1 nível)

Números são normalizados para dígitos `55DDDNÚMERO` (campo `whatsappRaw`,
usado no link wa.me) e formatados `+55 (27) 99999-9999` (campo `whatsapp`,
exibição). Sem DDI e com 10–11 dígitos → assume Brasil (prefixa 55).

## Detecção de nicho

`NICHES` em content.js: lista de segmentos macro com palavras-chave
(normalizadas sem acento) procuradas em nome + @ + bio + categoria.
Primeira ocorrência vence; a ordem da lista importa (Ótica antes de Moda,
por ex.). Categoria do Instagram genérica ("Empresa local", "None",
"Empreendedor(a)"…, ver `GENERIC_CATS`) é substituída pelo nicho detectado;
a categoria original fica em `igCategory`.

## Análise e nota (0–100)

Calculada em `analyze()` sobre os últimos ≤12 posts:

- **posts/mês**: (n−1) posts ÷ dias entre o mais novo e o mais antigo × 30
- **engajamento**: média (likes+comentários) ÷ seguidores × 100 (posts com
  likes ocultos, `like_count` ausente/−1, ficam fora da média)
- **videoRatio**: proporção de vídeo/Reels
- Nota compõe: frequência (30), recência (15), engajamento (25), bio (5),
  categoria (3), link (7), contato (10), vídeo (10). Nota baixa = lead
  quente (vermelho no dashboard).

**Serviços recomendados** (regras em `analyze()`): negócio local (business/
endereço/nicho detectado) com <50k seguidores ou engajamento <1,5% →
"Tráfego pago (anúncios)"; perfil parado (ppm<8 ou >21 dias sem postar) →
"Gestão de redes sociais" (vem primeiro se muito parado); videoRatio<0,3 →
"Produção de Reels"; sem contato/link → "Otimização de bio". Dashboard
exibe os 2 primeiros.

## Modelo de dados (chrome.storage.local, chave "leads")

Objeto keyed por username:

```js
{
  username, profileUrl, name, segment, igCategory, bio, address,
  whatsapp,        // formatado "+55 (27) 99999-9999" ou null
  whatsappRaw,     // só dígitos "5527999999999" ou null
  email, site, links[], profilePic, isBusiness, isPrivate,
  followers, following, mediaCount, postsPerMonth, lastPostDays,
  engagement, videoRatio, score, diagnosis[], services[],
  notes, status,   // status: novo|contatado|negociando|fechado|descartado
  firstCapturedAt, updatedAt   // epoch ms
}
```

Recaptura do mesmo perfil atualiza os dados mas preserva notes, status e
firstCapturedAt.

## Decisões de design (não regredir)

- **Captura só por clique do usuário** — nada de crawling/visitas
  automáticas. Mantém padrão de uso humano e reduz risco de bloqueio da
  conta pelo Instagram. Não adicionar "capturar em massa".
- **Shadow DOM** para o widget: isola CSS do Instagram.
- **Eventos de teclado com stopPropagation no host**: os atalhos do
  Instagram (N = notificações etc.) escutam a página inteira e disparavam
  enquanto o usuário digitava anotações. Não remover.
- **Tema adaptativo**: luminância do background do body decide — página
  escura → FAB claro (contraste) e painel escuro; página clara → inverso.
- profilePic é URL do CDN do Instagram e **expira** — a UI tem fallback
  para inicial do nome. Num backend futuro, baixar/cachear a imagem.

## Bugs conhecidos / arestas

- Resolução de `wa.me/message` depende do HTML do WhatsApp expor o número;
  best effort.
- Regex de telefone na bio pode capturar falso positivo raro (CNPJ/CEP
  mitigado pelo filtro de 10–13 dígitos).
- Perfis privados: sem posts → sem diagnóstico completo.
- `setInterval` de rota (700ms) é simples e confiável; Navigation API seria
  mais elegante mas não vale a complexidade agora.

## Roadmap (fase 2 — backend; combinar com João antes)

1. **Backend + banco**: Supabase (Postgres + Auth + RLS) é o candidato.
   Extensão passa a sincronizar leads via API; dashboard vira web app
   (ex.: app.gowleads.com.br). Manter modo offline/local como fallback.
2. **Auth**: login Google/e-mail; leads por usuário/organização.
3. **API oficial**: modo opcional via Instagram Graph API "Business
   Discovery" (token da conta business da Gow) para análise de posts sem
   depender de endpoints internos — rota 100% dentro dos termos da Meta.
4. **Monetização** (se virar produto): Chrome Web Store não tem billing;
   usar Stripe/ExtensionPay + freemium (X leads grátis). Exige política de
   privacidade e atenção a LGPD (armazenar contato de terceiros em servidor
   próprio muda o enquadramento legal).
5. Ideias menores: mensagem de abordagem gerada por IA a partir do
   diagnóstico; sync com Google Sheets/Notion; import/export JSON;
   deduplicação por telefone.

## Como testar manualmente

1. `chrome://extensions` → modo desenvolvedor → "Carregar sem compactação"
   → esta pasta. Após editar: botão ↻ no card + F5 na aba do Instagram.
2. Perfis de teste usados: @chillibeanscolatina_ (ótica, com endereço),
   @docemariabiscoiteria (confeitaria, wa.me/message na bio),
   @nobecocomidacaseira (comida caseira).
3. Verificar: FAB aparece no topo ao abrir perfil e some fora dele; captura
   traz segmento/nicho, WhatsApp, posts/mês; digitar "n" nas anotações NÃO
   abre notificações do Instagram; lead salvo aparece no dashboard e no CSV.
4. Sintaxe: `node --check content.js background.js dashboard.js popup.js`
   e `python3 -c "import json; json.load(open('manifest.json'))"`.
