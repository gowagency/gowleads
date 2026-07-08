# Gow Leads

Extensão do Chrome da **Gow Agency** que transforma perfis do Instagram em
leads de prospecção. Ao abrir um perfil (ex.: uma loja local), um botão
**"Capturar lead"** aparece no topo da tela. Um clique captura tudo que o
perfil expõe publicamente, gera um diagnóstico automático de presença digital
e salva no painel de leads.

> Documentação técnica completa (arquitetura, endpoints, modelo de dados,
> roadmap): veja [CLAUDE.md](CLAUDE.md).

## O que ela captura

- Link do perfil, nome da loja e @usuário
- Segmento — categoria do Instagram **ou nicho inferido** pela leitura de
  nome + @ + bio (Alimentação, Ótica, Moda, Beleza, Saúde, Pet, Automotivo…)
- Endereço comercial (contas business com endereço cadastrado)
- WhatsApp — link `wa.me/<número>`, telefone na bio, campo comercial, e
  **resolução de links curtos** `wa.me/message/CODE` e páginas do Linktree
- E-mail, site e demais links da bio (classificados por tipo)
- Seguidores, posts, foto de perfil e bio completa

## Diagnóstico automático

A partir dos últimos 12 posts (endpoint de feed, com fallback):

- Posts por mês e dias desde a última publicação
- Engajamento médio (curtidas + comentários ÷ seguidores)
- Proporção de vídeo/Reels
- **Nota de presença digital 0–100** — nota baixa = maior oportunidade
- **Serviços recomendados** — tráfego pago, gestão de redes, Reels,
  otimização de bio — conforme os pontos fracos detectados

## Painel de leads

Ícone da extensão → "Abrir painel de leads":

- Busca por nome, @, segmento, cidade ou anotação
- Filtros por status (novo → contatado → negociando → fechado → descartado)
  e por segmento
- Ordenação: A–Z, Z–A, data, nota (maior oportunidade primeiro), posts/mês,
  seguidores
- Anotações por lead (coluna na tabela + edição no detalhe)
- Exportação CSV (pronto para Excel / Google Sheets)

## Instalação (desenvolvimento)

1. Clone este repositório
2. Abra `chrome://extensions` no Chrome
3. Ative o **Modo do desenvolvedor**
4. **Carregar sem compactação** → selecione a pasta do repositório
5. Abra qualquer perfil no instagram.com (logado) e clique em **Capturar lead**

## Limitações e cuidados

- Requer estar **logado no Instagram** — usa as mesmas requisições internas
  da página, com a sessão do usuário.
- Uso em ritmo humano (perfil por perfil). A extensão propositalmente **não**
  automatiza visitas nem faz captura em massa.
- O Instagram muda as APIs internas periodicamente — pontos de ajuste
  documentados no [CLAUDE.md](CLAUDE.md).
- Dados salvos localmente (`chrome.storage.local`). Exporte CSV como backup.
  Backend na nuvem está no roadmap.
