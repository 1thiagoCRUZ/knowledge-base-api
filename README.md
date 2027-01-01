# Base de Conhecimento API

API da minha **base de conhecimento**: notas/aulas em **Markdown** ligadas por `[[wikilinks]]` (com backlinks e dados para um **grafo** estilo Obsidian), captura rápida em uma **inbox**, lixeira, histórico de versões, **categorias**, **tags** e **séries**, com **busca full-text** em português, uma **Tabela de Estudos** (planos divididos em tópicos) e um **timer Pomodoro** com estatísticas de estudo. As aulas podem ser geradas por um workflow do **n8n** e chegam via webhook na inbox para revisão. O plano de evolução está em [ROADMAP.md](ROADMAP.md).

Por enquanto é **monousuário**. Não há cadastro público: o único usuário é criado por um script (`npm run seed:admin`), e todas as rotas exigem login, exceto `/auth/login`, `/health` e o webhook do n8n (que usa chave de API).

## Tecnologias

- [NestJS 11](https://nestjs.com/) + TypeScript (modo `strict`)
- [TypeORM](https://typeorm.io/) + [PostgreSQL](https://www.postgresql.org/) (migrations, sem `synchronize`)
- JWT (Passport) + bcrypt
- Swagger, helmet, rate limit no login (`@nestjs/throttler`)
- Jest

## Estrutura

```
src/
  common/        # decorators (@Public, @CurrentUser), guard JWT global, filtro de erros, paginação, slugify
  config/        # validação das variáveis de ambiente
  database/      # data-source, migrations, seeds
  modules/
    auth/        # POST /auth/login
    users/       # /users/me
    articles/    # /articles (notas, inbox, lixeira, versões)
    links/       # [[wikilinks]], backlinks e /graph
    daily/       # /daily (notas diárias)
    search/      # /search (notas + tópicos de estudo)
    flashcards/  # /flashcards (cartões, fila e revisão espaçada)
    review/      # /review (revisar hoje, revisão periódica de notas)
    stats/       # /stats/study (sequência, foco, revisões)
    categories/  # /categories
    tags/        # /tags
    integrations/n8n/  # POST /integrations/n8n/lessons (webhook)
    pomodoro/    # /pomodoro (configurações, sessões, estatísticas)
    study-plans/ # /study-plans (Tabela de Estudos)
    health/      # GET /health
```

## Endpoints

| Método | Rota | Descrição |
|---|---|---|
| POST | `/auth/login` | Retorna `access_token` (15 min) e `refresh_token` (30 dias). Limite de 5 tentativas/min |
| POST | `/auth/refresh` | Troca o `refresh_token` por um par novo. Cada um vale **uma vez**; reutilizar um já trocado encerra a sessão inteira |
| POST | `/auth/logout` · `/auth/logout-all` | Encerra a sessão do refresh token / todas as sessões (trocar a senha também encerra todas) |
| GET / PATCH | `/users/me` | Ver/editar nome e e-mail |
| PATCH | `/users/me/password` | Trocar senha (exige a atual) |
| GET | `/articles` | Lista paginada. Filtros: `search`, `categoryId`, `tag` (slug), `series`, `source` (`manual`/`n8n`), `status` (`inbox`/`active`/`archived`; sem filtro, as arquivadas ficam de fora), `pinned`, `favorite`, `page`, `limit`. Fixadas vêm primeiro |
| POST | `/articles/capture` | **Captura rápida**: só `content` é obrigatório. Título vem da primeira linha; nasce na `inbox`, sem categoria |
| GET | `/articles/:id` · `/articles/slug/:slug` | Detalhe com categoria e tags |
| POST / PATCH | `/articles[/:id]` | `slug` é gerado do título se omitido; `tagIds` define as tags; `categoryId` é opcional (`null` no PATCH remove); `status`, `isPinned`, `isFavorite` |
| DELETE | `/articles/:id` | Manda para a **lixeira** |
| GET / DELETE | `/articles/trash` | Lista a lixeira / esvazia (`{ deleted: n }`) |
| POST | `/articles/:id/restore` | Tira da lixeira (se o slug foi tomado nesse meio-tempo, ganha sufixo) |
| DELETE | `/articles/:id/permanent` | Exclui de vez (só se já estiver na lixeira) |
| GET | `/articles/:id/backlinks` · `/articles/:id/links` | Quem cita esta nota (com a linha do trecho) / links que saem dela |
| GET | `/articles/:id/versions[/:versionId]` | Histórico de versões (lista / uma versão completa) |
| POST | `/articles/:id/versions/:versionId/restore` | Volta a uma versão (o estado atual vira uma versão nova) |
| POST | `/articles/import` | Importa `.md`/`.txt` ou `.zip` (vault do Obsidian). Multipart, campo `files`; opcional `status`. Ver [Importação](#importação) |
| GET | `/search?q=` | Busca única: notas (com `snippet`) e tópicos da Tabela de Estudos |
| GET | `/daily?month=2026-12` | Dias do mês que têm nota diária |
| POST | `/daily/today` · `/daily/:date` | Abre a nota do dia (cria com o modelo se não existir: 201, senão 200). `today` usa o fuso das configurações do Pomodoro |
| GET | `/daily/:date` | Só lê a nota do dia (404 se não existir) |
| GET | `/tags/tree` | Tags em árvore (`estudo/sql` dentro de `estudo`) com contagem de notas |
| CRUD | `/flashcards[/:id]` | Cartões de revisão espaçada. Filtros: `articleId`, `state` (`new`/`learning`/`review`), `suspended`, `due`, `search` |
| POST | `/flashcards/bulk` · `/flashcards/from-note/:articleId` | Vários de uma vez / cria das linhas `Pergunta :: Resposta` da nota |
| GET | `/flashcards/queue` | Fila de hoje (`limit`, `newLimit`), com `preview` dos intervalos de cada botão |
| POST | `/flashcards/:id/review` | `{ "grade": "again" \| "hard" \| "good" \| "easy" }`; devolve o cartão reagendado |
| GET | `/flashcards/stats?days=30` | Revisões por dia, retenção, cartões por estado e previsão dos próximos 14 dias |
| GET | `/review/today` | Tudo que pede revisão hoje: cartões vencidos + notas na rotação |
| PUT | `/review/notes/:id` | `{ "enabled": true }` coloca a nota na rotação de revisão periódica (ou tira) |
| POST | `/review/notes/:id/done` | `{ "rating": "again" \| "good" \| "easy" }` marca a nota como revisada e agenda a próxima |
| GET | `/stats/study?days=30` | Sequência de dias, foco/revisões/tópicos por dia, tempo por plano e por tag |
| GET | `/graph` | Nós e arestas do grafo. `center` + `depth` (1–5) dão o grafo local; `includeArchived`, `includeUnresolved` |
| CRUD | `/categories`, `/tags` | `slug` gerado do nome se omitido. Categoria com artigos não pode ser excluída (409) |
| POST | `/integrations/n8n/lessons` | Webhook do n8n (header `X-API-Key`). Ver abaixo |
| GET / POST | `/study-plans` | Lista os planos com progresso / cria um plano (já pode vir com `topics`) |
| GET / PATCH / DELETE | `/study-plans/:id` | Plano com progresso e tópicos na ordem / editar / excluir |
| POST | `/study-plans/:id/topics` | Adiciona tópicos ao fim (`{ "topics": [...] }`) |
| PATCH / DELETE | `/study-plans/:id/topics/:topicId` | Edita uma linha (status, prioridade, módulo, carga horária, aula vinculada) / remove |
| PUT | `/study-plans/:id/topics/order` | Reordena (`{ "topicIds": [...] }` com todos os IDs, na nova ordem) |
| GET / PATCH | `/pomodoro/settings` | Durações de foco/pausas, ciclos até a pausa longa, auto-start, fuso horário |
| POST | `/pomodoro/sessions` | Registra um bloco encerrado (`focus`, `short_break`, `long_break`), concluído ou não. `articleId` e `topicId` (tópico da Tabela de Estudos) são opcionais |
| GET / DELETE | `/pomodoro/sessions[/:id]` | Histórico paginado (`from`, `to`) / apagar registro |
| GET | `/pomodoro/stats?days=7` | Foco por dia, total do período, "hoje" e aulas mais estudadas |
| GET | `/health` | Verifica a conexão com o banco |

A busca usa `websearch_to_tsquery('portuguese', ...)`, então aceita `"frase exata"`, `-palavra` e `OR`, e os resultados vêm ordenados por relevância. Em `GET /articles?search=` e `GET /search`, cada nota traz `snippet`: trechos do conteúdo com os termos entre `⟪` e `⟫` (não é HTML; escape o texto e troque os delimitadores por `<mark>` no front).

Documentação interativa: **http://localhost:3000/api**. Use o botão *Authorize* com o token do login.

## Integração com n8n

Quando o workflow termina de gerar uma aula, ele envia para a API, que salva na **inbox**. Você revisa e move para `active` com `PATCH /articles/:id` (`{ "status": "active" }`).

1. Gere uma chave e coloque em `N8N_API_KEY` no `.env` (mínimo de 32 caracteres). Sem ela, o webhook responde 503.
2. No n8n, adicione um nó **HTTP Request** no fim do workflow:
   - **Method:** `POST`
   - **URL:** `https://<sua-api>/integrations/n8n/lessons`
   - **Header:** `X-API-Key: <N8N_API_KEY>` (de preferência via credencial *Header Auth*)
   - **Body (JSON):**

```json
{
  "externalId": "{{ $json.slug_do_assunto }}",
  "title": "Entendendo JOINs no SQL",
  "content": {{ JSON.stringify($json.conteudo_markdown) }},
  "category": "Banco de Dados",
  "tags": ["sql", "postgres"],
  "series": "SQL do zero",
  "seriesPosition": 3,
  "metadata": { "workflowId": "{{ $workflow.id }}", "executionId": "{{ $execution.id }}" }
}
```

> **Dica:** o Markdown tem quebras de linha e aspas, que quebram o JSON se forem interpoladas direto (`"{{ $json.x }}"`). Use `{{ JSON.stringify(...) }}` sem aspas em volta, como no `content` acima, ou monte o body com a opção *Using Fields Below* do nó.

### Roteiro e aula por dia

Crie um plano de estudos com **aiEnabled** (no front, "deixar a IA montar o roteiro"). O n8n então usa, com a mesma chave:

| Rota | Para quê |
|---|---|
| `GET /integrations/n8n/roadmaps/pending` | plano da IA ainda sem tópicos (`plan: null` se não houver) |
| `POST /integrations/n8n/roadmaps/:planId` | grava o roteiro: `{ "topics": [{ "title", "module", "estimatedMinutes", "notes" }] }`; `409` se o plano já tiver tópicos |
| `GET /integrations/n8n/lessons/next` | próximo tópico sem aula (`topic: null` se acabou) |
| `POST /integrations/n8n/lessons` com `topicId` | recebe a aula e liga ao tópico |

**Aviso na hora (opcional).** Sem isto, o roteiro espera o próximo horário do agendamento. Com `N8N_WEBHOOK_URL` no `.env`, a API faz um `POST` nesse endereço quando um assunto com IA é criado (ou a IA é ligada num plano sem tópicos), com `{ "event": "roadmap.pending", "planId" }` e o header `X-API-Key: <N8N_API_KEY>`. No n8n, é um nó **Webhook** (POST, autenticação *Header Auth* com a mesma credencial) ligado ao início do fluxo do roteiro. O workflow precisa estar ativo. Se o aviso falhar, o agendamento continua valendo.

Regras:
- `category` e `tags` vão **por nome**; as que não existirem são criadas.
- `externalId` identifica a aula. Reenviar o mesmo ID (ex.: retry do n8n) **atualiza** a aula da inbox em vez de duplicar. Use algo estável, como o slug do assunto. Não use o ID da execução, que muda a cada vez.
- Se a aula já foi **revisada** (saiu da inbox), a API responde `409` e não sobrescreve a sua versão.
- `series` e `seriesPosition` são opcionais e servem para agrupar aulas de um curso (`GET /articles?series=SQL do zero` lista em ordem).
- Respostas: `201` (criada) ou `200` (atualizada), com `{ status, id, slug, noteStatus }`.

## Servidor MCP

`POST /mcp` deixa uma IA (Claude Code, por exemplo) usar a base, com a chave `MCP_API_KEY` no header `X-API-Key`. Ferramentas:

| Ferramenta | O que faz |
|---|---|
| `search_notes` | busca nas notas; se nenhuma tiver todas as palavras, aceita qualquer uma |
| `read_note` | lê uma nota inteira |
| `capture_note` | cria uma nota na caixa de entrada; com `kind: "aula"`, ela entra em "Aulas da IA" |

Não há como editar nem apagar por aqui. Tudo é feito em nome do dono da base, e o que a IA ler é enviado ao provedor dela.

Para usar no Claude Code: rode `npm run start:dev`, abra uma sessão nova nesta pasta e aprove o servidor `base-de-conhecimento` (configurado em `.mcp.json`). Para apontar para outra chave, defina a variável de ambiente `MCP_API_KEY`.

## Notas, links e grafo

**Ciclo de vida** (`status`): `inbox` (ainda não revisada; é onde caem a captura rápida e o n8n) → `active` (nota em uso) → `archived` (guardada, fora das listagens e do grafo por padrão). Criar uma nota completa com `POST /articles` já a deixa `active`.

**Wikilinks.** No Markdown, `[[Título]]`, `[[Título|apelido]]`, `[[Título#seção]]` e `![[Título]]` ligam a outra nota. A API casa o texto com o **slug** e depois com o **título** (sem acento e sem diferenciar maiúsculas); em empate, vale a nota mais antiga. Links dentro de blocos de código são ignorados, e links para a própria nota também. Se o alvo ainda não existe, o link fica guardado como **não resolvido** e se liga sozinho quando a nota for criada ou renomeada.

**Grafo.** `GET /graph` devolve `{ nodes, edges }`. Cada nó tem `id`, `title`, `slug`, `status`, `isPinned`, `categoryId`, `tags` (slugs) e `linkCount` (0 = nota órfã). Com `includeUnresolved=true` entram nós "fantasma" (`unresolved: true`, id `unresolved:<chave>`) para as notas que ainda não existem. `?center=<id>&depth=2` devolve só a vizinhança de uma nota (o grafo local).

**Apelidos.** `aliases` (ex.: `["Index", "Índice"]`) fazem `[[Index]]` levar até a nota. A ordem de resolução é slug, título e depois apelido.

**Tags hierárquicas.** Uma barra no nome cria níveis: `estudo/sql` fica dentro de `estudo`. `GET /articles?tag=estudo` traz as notas de `estudo` **e** de todas as filhas. `GET /tags/tree` devolve a árvore com `count` (notas da própria tag) e `total` (com as filhas, sem repetir nota).

**Notas diárias.** Uma por dia, com título `YYYY-MM-DD` e a tag `diário`; por isso `[[2026-12-22]]` em qualquer nota leva até ela.

**Lixeira.** `DELETE /articles/:id` não apaga: a nota some das listagens e do grafo e fica 30 dias na lixeira, quando uma rotina diária (3h) a exclui de vez. O slug dela fica livre enquanto isso.

**Versões.** Cada edição de título ou conteúdo guarda o estado anterior (no máximo uma por 5 minutos, para o autosave não encher o histórico; até 50 por nota).

### Importação

`POST /articles/import` (multipart, campo `files`, até 500 notas) aceita `.md`, `.markdown`, `.txt` e `.zip`. Dentro do zip, `.obsidian/`, pastas ocultas e arquivos que não são texto são ignorados.

- **Frontmatter YAML:** `title`, `tags`, `aliases` e `created`/`date` (vira a data de criação). Sem `title`, vale o primeiro `# Título` e depois o nome do arquivo.
- **Tags:** as do frontmatter e as `#tags` do corpo (fora de blocos de código); `#a/b` vira hierarquia.
- **Pastas:** a pasta de primeiro nível vira categoria. Se tudo está dentro de uma única pasta (a raiz do vault), ela é descartada.
- **Links:** `[[pasta/Nota]]` aponta para "Nota", como no Obsidian.
- **Reimportar** o mesmo caminho não duplica: o arquivo vem como `skipped` ("já importado"). Um arquivo com erro também vai para `skipped` sem derrubar os outros.
- Resposta: `{ imported, skipped: [{ file, reason }], notes: [{ id, title, slug }] }`.

## Tabela de Estudos

Cada **plano** (ex.: "SQL do zero") tem **tópicos**, que são as linhas da tabela:

| Campo | Valores |
|---|---|
| `title` | Nome do tópico |
| `module` | Texto livre para agrupar (ex.: "Módulo 2 — Consultas") |
| `status` | `todo`, `in_progress`, `done`. Ao virar `done`, `completedAt` é preenchido |
| `priority` | `low`, `medium`, `high` |
| `estimatedMinutes` | Carga horária em **minutos**; o front converte para horas |
| `articleId` | Aula vinculada ao tópico (`null` desvincula) |
| `notes` | Anotações |

As **horas reais** vêm do Pomodoro: informe `topicId` ao registrar o bloco e `GET /study-plans/:id` devolve `focusMinutes` em cada tópico e em `progress`, para comparar com `estimatedMinutes`. Na edição (`PATCH`), campos opcionais aceitam `null` para limpar. O plano retorna `progress` com total de tópicos, concluídos, em andamento, minutos totais e concluídos, e percentual.

## Flashcards e revisão espaçada

**Cartões.** Cada cartão tem `front` e `back` (Markdown) e, opcionalmente, a nota de origem. Escreva `Pergunta :: Resposta` numa linha da nota (também em itens de lista) e chame `POST /flashcards/from-note/:articleId`: as perguntas que já viraram cartão são puladas. Linhas dentro de código e `:::` são ignoradas.

**Agendamento (SM-2 adaptado, 4 botões).** Cada resposta (`POST /flashcards/:id/review`) reagenda o cartão:

| Botão | Efeito |
|---|---|
| `again` | Errou: zera os acertos seguidos, soma um lapso, baixa a facilidade (−0,2) e o cartão volta **hoje** |
| `hard` | Intervalo cresce pouco (×1,2), facilidade −0,15 |
| `good` | 1 dia → 6 dias → intervalo × facilidade (SM-2 clássico) |
| `easy` | Intervalo maior (×1,3 de bônus), facilidade +0,15 |

A facilidade começa em 2,5 e nunca fica abaixo de 1,3; um acerto nunca encurta o intervalo, que tem teto de 5 anos. A data de retorno (`dueOn`) é um **dia** no fuso das configurações do Pomodoro, então os cartões do dia aparecem todos de manhã, e não "24h depois" da última revisão.

**Fila.** `GET /flashcards/queue` traz primeiro os vencidos (os mais atrasados antes) e depois os novos, até o limite diário (`newLimit`, padrão 10; os novos já vistos hoje descontam). `counts` mostra quantos faltam, e cada cartão traz `preview` com os dias de cada botão (`{ again: 0, hard: 1, good: 1, easy: 4 }`) para rotular os botões. Um cartão errado continua vencido hoje: o front deve recolocá-lo no fim da fila e reler a fila até esvaziar.

**Estado do cartão** (`state`): `new` (nunca revisado), `learning` (errou e está recomeçando) ou `review` (na escada de intervalos). Cada revisão fica registrada e alimenta `GET /flashcards/stats` (retenção = % de respostas diferentes de `again`).

## Revisar hoje

`GET /review/today` junta o que pede atenção: os números da fila de flashcards e as **notas na rotação de revisão periódica**. Para uma nota entrar na rotação, use `PUT /review/notes/:id` com `{ "enabled": true }`. Depois de reler, `POST /review/notes/:id/done` agenda a próxima revisão numa escada de 1, 3, 7, 14, 30, 60, 120 e 240 dias: `good` sobe um degrau, `easy` sobe dois e `again` recomeça. Só notas `active` aparecem.

## Estatísticas de estudo

`GET /stats/study?days=30` devolve a **sequência de dias** (`streak.current` e `streak.longest`), as séries diárias (`focusMinutes`, `flashcardReviews`, `topicsCompleted`, `notesReviewed`), os totais, o tempo de foco por **plano** (blocos do Pomodoro com `topicId`) e por **tag** (blocos com `articleId`; um bloco conta para cada tag da nota). Um dia conta para a sequência se teve bloco de foco concluído, revisão de flashcard, tópico concluído ou nota revisada. A sequência só quebra quando um dia termina sem atividade, então hoje sem estudo ainda não zera.

## Pomodoro

O timer roda no **front**, que é quem conta o tempo. A API guarda as configurações e o histórico:

1. Ao abrir o timer, o front lê `GET /pomodoro/settings` (criado com 25/5/15 min e 4 ciclos no primeiro acesso).
2. Ao fim de cada bloco, concluído, pulado ou interrompido, o front envia `POST /pomodoro/sessions` com `startedAt`, `endedAt`, `plannedSeconds`, `completed` e, opcionalmente, o `articleId` da aula estudada.
3. "Ciclos concluídos hoje" vem de `GET /pomodoro/stats` (`today.completedSessions`). O "hoje" usa o `timezone` das configurações.

## Anexos

`POST /attachments` (multipart, campo `file`, opcional `articleId`). Aceita PNG, JPEG, GIF, WebP, PDF, TXT, MD e CSV, **conferidos pelo conteúdo** (não pelo tipo que o cliente declara); SVG é recusado de propósito. A resposta traz `markdown` pronto (`![foto.png](attachment:12)`) para colar na nota.

- `GET /attachments/:id/file` baixa com o token. Para `<img src>`, que não manda cabeçalho, use `POST /attachments/:id/url` e abra o link assinado `/files/:id?exp=&sig=` (vale 5 min por padrão, máx. 1 h).
- Os arquivos ficam em `UPLOADS_DIR` (limite `MAX_UPLOAD_MB`). **Faça backup dessa pasta** (ou use um volume): o backup agendado guarda só as notas e dados. Para S3/R2, implemente `FileStorage`.

## Export e backup

`GET /export` baixa um zip: notas em `Pasta-da-categoria/Título.md` com frontmatter YAML (abre no Obsidian e volta pela importação) e `_data/*.json` com flashcards (com o estado da repetição espaçada), planos de estudo, Pomodoro, tags e categorias. `?attachments=true` inclui os arquivos e reescreve `attachment:ID` para o caminho relativo.

Com `BACKUP_DIR` definido, todo dia às 4h é gerado um zip por usuário em `BACKUP_DIR/user-<id>/`, mantendo os `BACKUP_KEEP` mais recentes. `POST /export/backup` faz na hora. Aponte `BACKUP_DIR` para um disco ou serviço de sincronização **diferente** do banco.

## Histórico do webhook do n8n

Toda chamada ao webhook (criada, atualizada, conflito, erro) fica registrada por 90 dias. Com o login normal: `GET /integrations/n8n/deliveries` (filtros `outcome`, `externalId`), `GET .../:id` (com o corpo recebido) e `POST .../:id/replay` para reprocessar. A chave do n8n não é guardada. Requisições com corpo inválido (400) não entram no histórico.

## Operação

- Cada resposta traz `X-Request-Id`; o log de acesso (JSON em produção) registra método, rota, status, duração e usuário — nunca query string, corpo ou cabeçalhos.
- `GET /health/live` (sem banco, para o healthcheck do container) e `GET /health` (banco com latência; `status: degraded` se faltam migrations; 503 se o banco cair).
- Atrás de proxy, defina `TRUST_PROXY`. `SWAGGER_ENABLED=false` esconde `/api`.
- **Docker**: `docker compose --profile app up -d --build` sobe banco e API (as migrations rodam na entrada; `RUN_MIGRATIONS=false` desliga). Depois: `docker compose exec api npm run seed:admin:prod`. *O Dockerfile ainda não foi buildado em um ambiente com Docker; se algo falhar, me avise.*

## Isolamento por usuário (IDOR)

Por enquanto só há um usuário, mas o código já está pronto para vários. Ao criar uma feature nova, siga a mesma convenção:

- Toda tabela com dono tem `userId`. Métodos de service recebem `userId` como **primeiro parâmetro**.
- O filtro de dono vai **na própria consulta** (`where: { id, userId }`), nunca como uma checagem depois de buscar. Recurso de outro usuário responde **404**, sem revelar que existe.
- IDs que chegam **dentro do corpo** (ex.: `articleId` num tópico ou numa sessão) são validados com `ArticlesService.assertOwned(userId, id)`.
- Slugs e IDs externos são únicos **por usuário**: `(userId, slug)`.
- `userId` é removido das respostas com `@Exclude()` e o `ClassSerializerInterceptor` global. Se for montar a resposta com spread de uma entidade, use `instanceToPlain()` antes.

## Rodando localmente

### Sem banco (desenvolvimento)

```bash
npm install
npm run start:dev             # API em http://localhost:3000/api
```

Não precisa de Postgres nem de `.env`. Os dados ficam em `dev/data/db.json` (criado na primeira vez, com exemplos). Login: `dev@local.test` / `dev12345`.

Por baixo, o arquivo é carregado num Postgres em memória (PGlite), então busca, links e flashcards se comportam como no banco de verdade. Cada mudança é regravada no JSON em cerca de 1 segundo. Para editar o arquivo à mão, pare o servidor antes. `npm run dev:reset` apaga e recria os exemplos. **É só para desenvolvimento.**

### Com Postgres

Pré-requisitos: Node.js 20+ e PostgreSQL. Com Docker, basta `docker compose up -d`.

```bash
npm install
cp .env.example .env          # preencha JWT_SECRET e ADMIN_*
npm run migration:run
npm run seed:admin            # cria seu usuário (rodar de novo redefine a senha)
npm run start:dev:pg
```

### Variáveis de ambiente

Veja `.env.example`. A aplicação não sobe se faltar alguma obrigatória. Em bancos na nuvem (Neon etc.) use `DB_SSL=true`.

## Scripts

| Script | O que faz |
|---|---|
| `start:dev` | Hot reload com os dados em `dev/data/db.json` (sem Postgres) |
| `start:dev:pg` | Hot reload usando o Postgres do `.env` |
| `dev:reset` | Apaga o `db.json` e recria os exemplos |
| `build` / `start:prod` | Compila e roda o build |
| `test` / `test:cov` | Testes unitários |
| `test:e2e` | Testes e2e contra Postgres real (`E2E_DB_*`; padrão = o `docker-compose`). Só roda em banco local |
| `migration:run:prod` / `seed:admin:prod` | Versões que usam o build (`dist/`), para produção |
| `lint` / `lint:check` | ESLint (com/sem `--fix`) |
| `format` | Prettier |
| `migration:generate -- src/database/migrations/<nome>` | Gera migration a partir das entidades |
| `migration:run` / `migration:revert` | Aplica / desfaz a última migration |
| `seed:admin` | Cria ou atualiza o usuário dono da base |

## Slides a partir de uma aula

`POST /articles/:id/slides` começa a geração (o andamento vem de `GET` na mesma rota): a aula vai para o Gemini e vira, na inbox, uma nota com os slides (o front mostra o botão **Gerar slides**). Precisa de `GEMINI_API_KEY` no `.env`; o modelo pode ser trocado em `GEMINI_MODEL`.

## Transcrição de áudio

`POST /transcriptions` (campo `audio`, WAV mono 16 kHz) devolve `{ text }`. Quem transcreve é o Whisper, dentro da própria API: não usa chave e o áudio não sai da máquina. No primeiro uso o modelo é baixado do Hugging Face (`Xenova/whisper-small`, cerca de 250 MB) para `models/`. `WHISPER_MODEL` troca o modelo (`Xenova/whisper-base` é menor e erra mais).
