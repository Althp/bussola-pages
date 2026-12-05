# Bússola Pages

Painel estático e somente leitura para GitHub Pages. O site não usa Worker, banco de dados ou servidor próprio. O token de acesso fica apenas na memória da aba e é removido ao sair ou fechar a página.

## Configuração

1. Registre uma GitHub App com permissões de repositório Contents: Read-only e Metadata: Read-only.
2. Ative Device Flow nas configurações da GitHub App. O fluxo de dispositivo é o modo sem Client Secret deste site estático; confira o nome da App na página do GitHub antes de autorizar cada sessão.
3. Instale a App somente nos repositórios que devem ser consultados.
4. Copie o Client ID público da App para githubAppClientId em config.js.
5. Em Settings → Pages, selecione GitHub Actions como fonte de publicação.
6. A cada sessão, entre com GitHub, informe owner/repository ou o link HTTPS do repositório e carregue o painel.

Não coloque Client Secret, chave privada, token de usuário ou dados pessoais nos arquivos deste projeto. O Client ID é identificador público, não um segredo. Nunca salve o token em localStorage, sessionStorage, URL ou logs.

## Fonte lida

O app consulta somente:

- VERSION
- estado/PAINEL_CACHE.json
- a árvore do commit que contém esses arquivos, para validar as referências de integridade

As leituras são fixadas ao mesmo commit e usam apenas requisições HTTP GET. O repositório informado precisa conter um cache do dia atual e os hashes centrais correspondentes. Nenhum arquivo é criado, atualizado ou removido.

## Desenvolvimento e testes

Requer Node.js 22 ou superior. Execute npm test para os testes locais do parser de repositório.

## Privacidade

O código deste repositório é público e não contém os dados dos repositórios consultados. O site pode exibir conteúdo privado na tela enquanto a sessão está aberta; fechar ou recarregar a página remove o token da memória. A GitHub App precisa estar instalada no repositório privado e ter somente permissões de leitura.
