# Bússola Pages

Interface estática publicada no GitHub Pages. O login OAuth e a leitura privada do PERSONAL-OS são feitos pelo Worker `bussola.projetoalyson.workers.dev`; nenhum segredo é armazenado neste repositório público.

## Segurança e privacidade

- O site abre a autenticação do GitHub em uma janela separada. O Worker valida `state` e PKCE, troca o código usando o segredo armazenado no Cloudflare e envia o token à aba por `postMessage`, limitado à origem exata deste GitHub Pages.
- O token permanece somente na memória da aba. Não é salvo em `localStorage`, `sessionStorage`, cookies, URLs ou logs; recarregar/fechar a aba encerra a sessão local.
- O Worker aceita apenas a conta GitHub Althp, o repositório `Althp/PERSONAL-OS` e respostas de leitura. Ele devolve ao site uma projeção resumida e validada do painel; não altera arquivos.
- O Worker devolve, quando autorizada, a projeção financeira validada, além dos indicadores de inglês e carreira. O site exibe os dados recebidos apenas na aba aberta.
- O botão Sair tenta revogar o token no GitHub e sempre remove o token e o painel da aba.
- As permissões da GitHub App continuam somente leitura e sua instalação permanece limitada aos repositórios selecionados.
- O service worker do PWA guarda somente o shell estático (HTML, CSS, JS, configuração e ícones). Ele ignora chamadas à API; token e resposta do painel não entram no cache offline.

## Áreas do painel

- **Finanças:** seletor de competência com todos os meses disponíveis, resumo por moeda, fechamento, saldos, lançamentos, cartões, compras, faturas e parcelas. Tabelas têm busca, filtros e paginação; a projeção não corta os resultados por uma quantidade fixa de linhas.
- **Inglês:** indicadores de hoje e do dia anterior, histórico de sessões, temas, duração registrada e vocabulário com revisão. Respostas, evidências, exemplos e transcrições integrais não são enviados ao Pages.
- **Carreira:** oportunidades e empregadores acompanhados, busca por empresa e status, preparação de candidaturas, entrevistas, distribuição por visto/localização, retornos e métricas documentais. Currículos e documentos pessoais não são copiados para o Pages.
- **Organização:** abas para Visão geral, Finanças, Inglês, Carreira, Rotina e agenda e Sincronização; em celular e tablet vertical, a navegação fica fixa na parte inferior, com ícones e espaço reservado para não cobrir o conteúdo.
- **Atualização e integridade:** “Atualizar painel” consulta novamente as fontes e mostra horário e estado de verificação de cada área.
- **Instalação:** o site pode ser instalado como PWA em navegadores compatíveis; o modo offline abre somente a interface estática.

## Publicação

O GitHub Actions executa `npm test` e verificações de sintaxe, depois publica os arquivos estáticos. O endpoint permitido pelo Worker é fixado em `https://althp.github.io`.

## Desenvolvimento

Requer Node.js 22 ou superior. Execute `npm test` para validar o parser de repositório e a allowlist do painel.

## Organização e homologação responsiva

- Finanças: cartões separados por moeda, sem recomputar os totais; subabas Resumo, Contas, Lançamentos, Cartões (inclui compras), Faturas e Parcelas.
- Inglês: Hoje, Histórico e Vocabulário. Carreira: Resumo, Empresas, Candidaturas, Oportunidades e Documentos. A seleção é mantida somente em memória durante atualizações.
- Cabeçalho compacto após a leitura, navegação inferior preservada, tabelas extensas com rolagem interna.
- Carreira: o Worker confere metadados e HEAD de `Althp/Curriculos` com o token do usuário. A leitura pelo conector ChatGPT não valida essa autorização. Se o status for sem acesso, confira a instalação da App BussolaAlyson e os repositórios selecionados no GitHub (somente leitura), reautentique e atualize. O resumo do cache permanece identificado como não reconferido.
- Respostas de leituras iniciadas antes de logout ou ocultação da aba não podem repopular o painel. A sessão continua somente em memória.
- A homologação automatizada usa dados fictícios e perfis de navegadores móveis; autenticação real, Safari iOS e instalação PWA em dispositivos físicos exigem confirmação manual.

## Preferências locais

Somente a URL canônica do repositório autorizado é salva em `localStorage`, após uma leitura validada. O link é restaurado ao reabrir o app, inclusive após sair; o login continua obrigatório. Tokens e registros privados não são persistidos. Limpar os dados do site remove a preferência. O navegador pode bloquear ou apagar o armazenamento. O viewport limita zoom por gesto onde suportado e campos de toque usam fonte de 16px para evitar zoom automático; Safari e recursos de acessibilidade podem ignorar a restrição.

## V1.1.0 — Estabilidade e segurança

- Atualização automática a cada 120 segundos após a primeira leitura validada, apenas em primeiro plano; uma leitura em andamento não é duplicada pelo temporizador. Retomar a conexão tenta atualizar novamente. O limite por leitura é 35 segundos.
- Falhas de rede, cache inconsistente ou respostas inválidas ocultam e limpam o painel anterior; o aviso mostra a última hora válida e permite tentar novamente. Expiração do token encerra a sessão local mesmo sem nova leitura. Sair ou ocultar a página cancela requisições em andamento.
- A área Carreira orienta a conferência da instalação GitHub App quando a fonte privada não é autorizada. Não altera permissões ou registros; a leitura direta depende da autorização real no GitHub.
- Alvos de toque, áreas seguras em paisagem e preferência por movimento reduzido foram revisados. O link continua sendo a única preferência persistida. O shell PWA v8 recusa consultas em recursos de cache e navegações fora do shell.
- Homologação: os testes usam dados fictícios. Conferir a versão real do Worker em `https://bussola.projetoalyson.workers.dev/api/version`, login real, permissões de leitura e fontes na aba Sincronização; testar instalação física, suspensão, retomada e zoom no iPhone/Android/tablet. Não considerar CI prova de OAuth real ou implantação do Worker.

A publicação executa também uma sondagem pública separada do deploy: versão esperada do Worker (0.2.4), rejeição de acesso anônimo, origem não autorizada, cabeçalho `no-store` e identificação da versão publicada da interface. Nenhuma credencial ou dado pessoal é fornecido ou impresso. Se a sondagem falhar, o deploy pode ter ocorrido, mas a homologação permanece pendente. Os testes de interface cobrem rotação simulada, falhas, recuperação, expiração e cache offline exclusivamente estático no Chromium.

## V1.2.0 — Versão e atualização da interface

O cabeçalho exibe a versão real do código em execução, inclusive no celular e antes do login. A versão dos dados PERSONAL-OS aparece separadamente. O app consulta `version.json` público ao abrir, voltar ao primeiro plano, recuperar a conexão e a cada cinco minutos enquanto visível. Também é possível tocar em **Verificar versão**. Se houver versão superior, o botão **Atualizar app** verifica se o HTML publicado corresponde à versão anunciada e abre a nova interface. A atualização encerra a sessão local, mediante confirmação quando autenticado, preservando somente o link autorizado. Não reinstala a PWA nem modifica os dados pessoais. Se estiver offline ou o deploy estiver incompleto, o app informa a falha e não anuncia sucesso. Os assets têm a versão na URL e o cache v9 guarda apenas o shell estático; metadados de versão nunca são cacheados pelo service worker. Atualizações futuras devem manter coerentes package.json, version.json, meta HTML, APP_VERSION e URLs dos assets, com bump do cache. A auditoria pública valida o HTML e os metadados após o deploy.

## V1.3.0 — Build, integridade e diagnóstico

A versão é definida em `package.json`. Execute `npm run build` para gerar `_site/` a partir dos fontes (marcadores de versão e commit são substituídos automaticamente). `release-notes.json` mantém notas e referência do backend; o build gera `version.json` público com histórico, commit e SHA-256 de todos os arquivos publicados, exceto o próprio manifesto. O GitHub Pages recebe somente o build. Não abrir os fontes diretamente como app. O SHA-256 verifica consistência da publicação, não é uma assinatura contra comprometimento do próprio host.

O botão Sobre mostra versões, histórico, cache, commit e diagnóstico da API sem persistir credenciais. O estado de fontes é baseado na resposta autenticada do Worker: referência e HEAD atual, data e divergências. A autorização da App continua somente leitura. A verificação do conector ChatGPT não substitui o login real.

O service worker prepara o shell após verificar todos os hashes, mantém a versão ativa até confirmação e preserva o cache anterior se a instalação falhar. A atualização exige rede, confere os arquivos e ativa a nova versão antes de navegar. O teste de transição usa dois builds completos distintos e service worker ativo; testa corrupção, recuperação, preservação do link e offline. Migração da V1.2.0 continua sujeita ao mecanismo da versão anterior. A versão de backend exibida é a referência auditada na publicação, não uma leitura direta em tempo real.

## V1.4.0 — Painéis e JSON modular

Finanças: gráficos separados por moeda, filtros de tipo/moeda, comparação sob demanda de até três competências recentes no mesmo commit (sem inferir saldo ou somar moedas), metas e orçamento V2.1. Inglês: meta diária, minutos por dia de sessão registrada, revisão e avaliações V2.1. Carreira: referências salvas, candidaturas e contagem de documentos, nunca seus corpos. Rotina: tarefas, lembretes, manutenção e objetivos. Notificações internas derivam apenas dos campos disponíveis; não são push nem criam registros. O endpoint privado `GET /api/details?area=...` consulta os módulos V2.1 sob demanda; respostas sem autorização/contrato são rotuladas como fallback legado. A implantação do endpoint no Worker precisa ser verificada separadamente. Nenhum dado pessoal entra no build ou armazenamento offline.

Desempenho: consultas adicionais são explícitas, canceladas ao ocultar/sair/atualizar, com timeout; renderização do painel é reaproveitada se a projeção e referências não mudarem. Comparação financeira usa o endpoint existente com limite de três competências. O teste de transição PWA usa builds completos, não releases públicas. Não há benchmark de desempenho real.

## V1.5.0 — Catálogo e linha do tempo
Na aba Status, a Central de integridade oferece quatro catálogos (16+7+7+10 módulos) e consultas individuais. A aba Rotina inclui a linha do tempo filtrável por data/tipo. SHA, cobertura e HEAD são exibidos quando fornecidos pelo backend. Respostas unchanged reaproveitam somente a projeção em memória após nova conferência autenticada; sessão encerrada, aba oculta ou painel substituído descarta as projeções. Conteúdo indexado/metadata-only não é materializado. A central Sobre consulta /api/version sem credenciais; Worker 0.2.5 informa versão, commit de build, implantação e capacidades. Se o endpoint não estiver implantado, a interface mantém fallback rotulado. A auditoria pública reporta separadamente a homologação do Worker e do shell, sem publicar dados pessoais. Os testes usam dados fictícios e builds completos.

## V1.6.0 — Finanças
Painel financeiro: resultado registrado (não saldo), cartões de contas e cartões de crédito, histórico de observações no mês, gráficos de categorias e fluxo, filtros de datas/contas/moedas, compras/faturas/parcelas filtradas pela competência, compromissos e planejamento pelo catálogo, calendário e qualidade. O Worker 0.2.6 verifica SHA dos CSVs, corrige virada D+1 e fornece estados distintos para vazio/indisponível. Datas recorrentes não são inferidas; limites ausentes não são zero. A comparação continua limitada a três competências por custo de leitura. Os dados não são conciliados com bancos; nenhuma mutação canônica. Fallback para Worker anterior sinaliza ausência de campos novos.

## V1.6.1 — Cadastro completo de contas
Resumo e Contas usam o cadastro canônico verificado pelo Worker 0.2.7, não a lista de observações. Todas as contas cadastradas são exibidas, incluindo saldo inicial zero e ausência de observação. O saldo atual não é consultado nem inferido. Cache divergente ou indisponível é identificado; observações sem cadastro aparecem separadamente. O histórico é da competência selecionada. O fallback anterior é explicitamente incompleto. Fixtures públicas exclusivamente sintéticas; nenhuma conta real é codificada no frontend.
