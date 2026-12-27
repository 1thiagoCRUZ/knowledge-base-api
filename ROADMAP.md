# Roadmap — Base de Conhecimento

Objetivo: transformar a API em uma **base de conhecimento no estilo Obsidian**: notas em Markdown ligadas por `[[wikilinks]]`, com backlinks, **grafo visual** (a API entrega os dados; o front desenha), captura rápida, histórico, busca boa e, mais adiante, revisão espaçada e um assistente que responde só com as suas notas.

Decisão de modelo: **nota e aula são a mesma entidade** (`Article`). Uma aula gerada pelo n8n é uma nota com `source = n8n` que nasce na inbox.

Legenda: ✅ feito · 🚧 em andamento · ⬜ pendente

## Fase 1 — Fundação do cérebro

| # | Item | Estado |
|---|---|---|
| 1 | **Inbox / captura rápida**: `POST /articles/capture` só com `content`; título deriva da primeira linha; nasce em `inbox` | ✅ |
| 2 | **Categoria opcional** nas notas | ✅ |
| 3 | **Wikilinks e backlinks**: `[[Título]]`, `[[Título\|alias]]`, `[[Título#seção]]`; `GET /articles/:id/backlinks` e `/links`; links quebrados ficam guardados | ✅ |
| 3b | **Dados do grafo**: `GET /graph` (nós, arestas, órfãs, links não resolvidos) e grafo local (`?center=&depth=`) | ✅ |
| 4 | **Lixeira**: soft delete, listar, restaurar, excluir de vez, esvaziar, limpeza automática após 30 dias | ✅ |
| 5 | **Histórico de versões**: listar, ver e restaurar | ✅ |
| 6 | **Fixar e favoritar** notas | ✅ |
| 7 | **Ciclo de vida** `inbox → active → archived` no lugar de `isPublished` | ✅ |

## Fase 2 — Recuperar e conectar

| # | Item | Estado |
|---|---|---|
| 8 | Busca melhor: trecho destacado (`ts_headline`) e `GET /search` que cobre notas e tópicos de estudo | ✅ |
| 9 | Busca semântica (`pgvector` + embeddings). **Falta decidir o provedor de embeddings e como rodar pgvector** | ⬜ |
| 10 | Notas relacionadas por similaridade | ⬜ |
| 11 | Notas diárias: `POST /daily/today`, `POST /daily/:date`, calendário do mês | ✅ |
| 12 | Resumo (TL;DR + pontos-chave) por IA | ⬜ |
| 13 | Importar `.md`/`.txt` e vault do Obsidian (zip), com frontmatter e `#tags` | ✅ |
| 13b | Tags hierárquicas (`estudo/sql`) com árvore e filtro por prefixo, aliases de nota | ✅ |
| 13d | Links para blocos (`[[nota#^id]]`) e transclusão resolvida no servidor (hoje `![[nota]]` já conta como link; quem renderiza é o front) | ⬜ |
| 13c | Resolver links por índice no banco (`titleKey` / `aliasKeys`), sem varrer todas as notas | ✅ |

## Fase 3 — Reter o que você estuda

| # | Item | Estado |
|---|---|---|
| 14 | Flashcards com revisão espaçada (SM-2 adaptado, 4 botões), cartões `Pergunta :: Resposta` direto da nota, limite diário de novos | ✅ |
| 14b | Cartões cloze (`{{c1::...}}`), cartões reversos, imagem no cartão, migrar para FSRS | ⬜ |
| 15 | `GET /review/today`: cartões vencidos + notas na rotação de revisão periódica | ✅ |
| 16 | Pomodoro ligado a tópicos (`topicId`); o plano mostra as horas reais (`focusMinutes`) ao lado das estimadas | ✅ |
| 17 | `GET /stats/study`: sequência de dias, foco/revisões/tópicos por dia, tempo por plano e por tag | ✅ |
| 18 | Gerar tópicos do plano por IA + botão "Gerar aula" por tópico (n8n). **Precisa de um LLM** | ⬜ |

## Fase 4 — Assistente

| # | Item | Estado |
|---|---|---|
| 19 | Chat RAG sobre as suas notas, com fontes citadas (depende do 9) | ⬜ |
| 20 | Perguntar a uma nota / resumir uma série inteira | ⬜ |
| 21 | Sugerir tags, categoria e links ao entrar na inbox | ⬜ |

## Ideias anotadas (ainda sem fase)

| Ideia | Detalhe |
|---|---|
| Aulas como artefato HTML | A IA gera a aula seguindo a skill [`/lesson`](https://ganeko.dev/skills/lesson): um conceito por aula, problema antes do nome técnico, diagramas, perguntas com resposta escondida e fontes primárias. A saída é um único `.html` |
| Gravar áudio e transcrever | Para anotações do dia a dia. **Precisa de um serviço ou modelo de transcrição** |

Para a ideia dos artefatos, falta decidir:

- Onde guardar e como exibir o HTML. A nota hoje é Markdown; HTML gerado por IA deve abrir isolado (`iframe` com `sandbox`, sem acesso à sessão).
- Como o n8n envia: o webhook só aceita Markdown em `content`.
- Licença da skill: a página não informa; conferir no [repositório](https://github.com/YudiG12/ganeko-skills) antes de copiar.

## Fase 5 — Robustez e operação

| # | Item | Estado |
|---|---|---|
| 22 | Testes e2e com Postgres real (supertest + service container no CI): busca, IDOR, links | ✅ (47 testes; roda no CI com Postgres) |
| 23 | Export completo (zip de `.md` com frontmatter) e backup agendado | ✅ (backup em `BACKUP_DIR`, 4h) |
| 24 | Anexos e imagens (S3/R2 ou disco) | ✅ (disco; trocar por S3/R2 = implementar `FileStorage`) |
| 25 | Auth: refresh token, logout, JWT curto | ✅ |
| 26 | Dockerfile, deploy, logs estruturados, request-id, `/health` completo | ✅ (Dockerfile **não foi buildado** — sem Docker na máquina de desenvolvimento) |
| 27 | Histórico de entregas do n8n com reenvio | ✅ |

## Deferido (só se a plataforma abrir para outras pessoas)

Comentários, likes, follow, explorar, roadmap com votos, script executor, QA sandbox, player de música, Hub Request. Spotify segue bloqueado (Development Mode exige Premium).

## O front (visual)

O repositório é só backend. Para o visual estilo Obsidian, o front deve consumir:

- `GET /graph` → grafo global (cores por categoria/tag, tamanho por `linkCount`, fantasmas para links quebrados).
- `GET /graph?center=ID&depth=2` → grafo local da nota aberta.
- `GET /articles/:id/backlinks` → painel de backlinks, com o trecho em que a nota foi citada.
- Renderizadores sugeridos: `react-force-graph`, `d3-force` ou `cytoscape.js`; editor com `CodeMirror 6` (autocomplete de `[[`).
