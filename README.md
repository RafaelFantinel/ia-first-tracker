# Fluxo IA-first

Mede o fluxo de uma squad, da demanda à aprovação do QA. Cada transição é registrada com um clique e as métricas saem dos eventos, sem planilha.

Next.js 16 + TypeScript, PostgreSQL, Drizzle e Tailwind, em um monólito.

## Rodar localmente

### Com Docker (mais simples)

```bash
docker compose up --build     # http://localhost:3000
```

Sobe banco e site, aplica as migrações e cria a demonstração na primeira vez. Os dados ficam no volume `db` e sobrevivem a reinícios.

| Para | Comando |
|---|---|
| Rodar em segundo plano | `docker compose up --build -d` |
| Ver logs | `docker compose logs -f app` |
| Parar, mantendo os dados | `docker compose down` |
| Restaurar a demonstração | `docker compose exec app npm run db:seed` |
| Parar e **apagar todos os dados locais** | `docker compose down -v` |

Porta ocupada? `APP_PORT=3001 DB_PORT=5433 docker compose up --build`. Depois de mudar o código, rode com `--build` de novo; para desenvolver com recarga automática, use a opção abaixo.

### Com Node

Requisitos: Node 22+ e PostgreSQL 16 (ou Docker só para o banco).

```bash
npm install
cp .env.example .env
docker compose up -d db   # pule se já tiver PostgreSQL e ajuste DATABASE_URL
npm run db:migrate
npm run db:seed           # dados fictícios
npm run dev               # http://localhost:3000
```

### Usuários de demonstração (senha `demo1234`)

| E-mail | Papel |
|---|---|
| lead@demo.local | Tech lead |
| bruno@demo.local, carla@demo.local | Dev |
| qa@demo.local | QA |

`npm run db:seed` também **restaura** a demonstração: recria só a squad `[DEMO]` e não toca nas demais. O comando é bloqueado com `NODE_ENV=production`, porque a senha é pública.

No site publicado, a aba **Squad** tem um botão que cria uma squad `[DEMO]` separada, com pessoas, períodos e histórias fictícias, e outro que a remove. As contas fictícias não permitem login.

### Usar com uma squad real

```bash
USER_PASSWORD='uma-senha-forte' npm run user:create -- "Seu Nome" voce@empresa.com
```

Entre no sistema, crie a squad (você vira o tech lead) e, na aba **Squad**, convide as pessoas e cadastre os períodos de linha de base e piloto. Em produção use `npm run build && npm start` atrás de HTTPS: o cookie de sessão é `Secure`.

## Publicar de graça (Vercel + Neon)

1. Em https://vercel.com/new, importe este repositório. Antes do deploy, defina `ADMIN_EMAIL`, `ADMIN_NAME` e `ADMIN_PASSWORD` (8 a 72 caracteres).
2. O primeiro build falha pedindo `DATABASE_URL`: é esperado. No projeto, abra **Storage**, crie um banco **Neon** no plano gratuito, região São Paulo, e conecte-o ao projeto. A Vercel define `DATABASE_URL` sozinha.
3. Em **Deployments**, faça **Redeploy**. O build aplica as migrações e cria o primeiro usuário.
4. Entre com esse usuário, crie a squad e apague `ADMIN_PASSWORD` das variáveis.

Só o deploy de produção altera o banco. O plano gratuito da Vercel (Hobby) é para uso pessoal, não comercial.

## Testes

```bash
npm run test:unit
npm run test:integration   # precisa do PostgreSQL
npm test                   # os dois
```

Os testes de integração **apagam e recriam** o banco de `TEST_DATABASE_URL`, cujo nome precisa terminar em `_test`. O usuário do banco precisa da permissão `CREATEDB`.

## Como as métricas são calculadas

| Métrica | Definição | n |
|---|---|---|
| Demanda → PR | primeiro `pr_opened` − `entered_dev` | histórias com PR |
| Fila QA | soma de `qa_started` − `entered_qa` em todas as passagens da história | histórias sem passagem em aberto |
| QA → aprovação | `qa_approved` − primeiro `qa_started` | aprovadas |
| Lead time total | `qa_approved` − `entered_dev` | aprovadas |
| Tempo por etapa | tempo em cada coluna, somando as passagens; as cinco etapas somam o lead time | aprovadas que passaram pela etapa |
| Voltas e % sem volta | eventos `qa_returned` | aprovadas |
| % com defeito escapado | histórias com `defect_escaped` | aprovadas |
| % evidência e % plano revisado | marcação na história | iniciadas |

- Durações usam a mediana, em **horas corridas** (noites e fins de semana contam). Voltas mostram média e mediana, porque a mediana de 0, 1 e 2 quase não se move.
- Na comparação, "Plano revisado" não recebe melhor/pior: cair em demanda simples indica autonomia; em demanda complexa, risco.
- A história pertence ao período em que **entrou em dev** (ou foi criada, se ainda não entrou). Em um período recente, as histórias lentas ainda não terminaram; por isso o lead time dele tende a parecer melhor do que é.
- Canceladas ficam fora de tudo, menos da própria contagem. Eventos invalidados também.
- Os dias de períodos e semanas seguem `APP_TIMEZONE`; os horários na tela seguem o navegador.
- n menor que 5 recebe o aviso de amostra pequena.

## Quadro

- **Arrastar** um card para outra coluna registra a mesma transição dos botões (no celular, segure o card e arraste). Só vale o passo seguinte do fluxo: pular etapas gravaria tempos falsos. Soltar em "Retorno para dev" pede o motivo.
- **Desfazer**, logo após mover, invalida o evento com o motivo "Desfeito no quadro"; ele continua no histórico.
- **Clicar** no card abre a história em um popup, com campos que salvam sozinhos. O endereço ganha `?story=`, então o link pode ser compartilhado.

## Pessoas e acesso

- O tech lead gera um **convite**: link de uso único, válido por 7 dias. A pessoa cria a própria senha ou entra com a conta que já tem. O vínculo nasce do link, nunca do e-mail, porque o sistema não verifica quem é o dono de um e-mail.
- **Remover** alguém corta o acesso na hora; as histórias e os eventos dela ficam. Convites pendentes de um tech lead removido deixam de valer.
- **Trocar senha** exige a atual e desconecta os outros aparelhos.
- Tentativas com senha são limitadas a cada 15 minutos: 10 por e-mail e origem, 50 por origem e 100 por e-mail.

## Eventos

`story_events` é a fonte da verdade e `stories.status` é cache, recalculado na mesma transação, com a história travada.

- O horário é o do servidor. Um evento retroativo pode informar `occurredAt` no passado e fica marcado com `recorded_late`.
- Corrigir é invalidar (motivo obrigatório) e, se preciso, registrar o evento retroativo certo. Nada é apagado. Invalidar no meio da linha do tempo deixa uma lacuna, sinalizada na tela; até ela ser preenchida, as durações por etapa daquela história ficam fora das métricas.
- Só o tech lead ou quem registrou o evento pode invalidá-lo.

| Papel | Pode registrar |
|---|---|
| Dev | iniciar dev, abrir PR, enviar ao QA, defeito, cancelar |
| QA | iniciar QA, devolver, aprovar, defeito |
| Tech lead | tudo, além de gerenciar pessoas e períodos e marcar "Plano revisado" |

## API

Rotas em `src/app/api`. Além das previstas na especificação, existem `GET /api/squads/{id}/members`, `DELETE /api/squads/{id}/members/{userId}`, `GET/POST /api/squads/{id}/invites`, `DELETE /api/squads/{id}/invites/{inviteId}`, `POST /api/invites/preview`, `POST /api/invites/accept`, `POST /api/me/password`, `GET/POST /api/squads/{id}/periods`, `POST/DELETE /api/squads/demo` e `DELETE /api/squads/{id}/periods/{periodId}`.

- Filtros de dashboard, quadro e CSV: `from`, `to`, `developerId`, `level`, `demandType`, `complexity`, `skill` (`__none__` = sem skill). A comparação usa `baselineId` e `pilotId` no lugar das datas.
- Erros: `{ "error": { "code", "message", "details" } }`. Quem não é da squad recebe 404, para não revelar que ela existe.
- CSV em UTF-8, separado por vírgula. No Excel em português, importe por Dados > De Texto/CSV.

## Estrutura

```
src/domain      regras puras: transições e métricas
src/server      auth, casos de uso, CSV, seed
src/db          schema Drizzle (migrações em drizzle/)
src/app/api     rotas REST
src/components  telas
```

## Pontos de extensão

Nenhuma integração externa existe no MVP.

- **Issue tracker / Git (Jira, GitHub, GitLab etc.):** um webhook autenticado encontraria a história por `external_key` ou `pr_url` e chamaria `addEvent` (`src/server/stories.ts`) com um usuário de serviço membro da squad. As validações de transição já valem ali. `story_events.metadata` pode guardar a origem.
- **SSO:** trocar `login` em `src/server/auth.ts`; o resto só depende de `currentUser`.

## Limitações conhecidas

- Não há recuperação de senha esquecida (o sistema não envia e-mail) nem edição de papel ou nível: para mudar o papel, remova a pessoa e convide de novo.
- As métricas são calculadas em memória a cada consulta. Serve bem para milhares de histórias por squad, não para centenas de milhares.
