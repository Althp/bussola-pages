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
