# Bússola Pages

Interface estática publicada no GitHub Pages. O login OAuth e a leitura privada do PERSONAL-OS são feitos pelo Worker `bussola.projetoalyson.workers.dev`; nenhum segredo é armazenado neste repositório público.

## Segurança e privacidade

- O site abre a autenticação do GitHub em uma janela separada. O Worker valida `state` e PKCE, troca o código usando o segredo armazenado no Cloudflare e envia o token à aba por `postMessage`, limitado à origem exata deste GitHub Pages.
- O token permanece somente na memória da aba. Não é salvo em `localStorage`, `sessionStorage`, cookies, URLs ou logs; recarregar/fechar a aba encerra a sessão local.
- O Worker aceita apenas a conta GitHub Althp, o repositório `Althp/PERSONAL-OS` e respostas de leitura. Ele devolve ao site uma projeção resumida e validada do painel; não altera arquivos.
- O botão Sair tenta revogar o token no GitHub e sempre remove o token e o painel da aba.
- As permissões da GitHub App continuam somente leitura e sua instalação permanece limitada aos repositórios selecionados.

## Publicação

O GitHub Actions executa `npm test` e verificações de sintaxe, depois publica os arquivos estáticos. O endpoint permitido pelo Worker é fixado em `https://althp.github.io`.

## Desenvolvimento

Requer Node.js 22 ou superior. Execute `npm test` para validar o parser de repositório e a allowlist do painel.
