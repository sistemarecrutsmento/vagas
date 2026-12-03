# Portais CERTUS — continuidade para homologação

Base de desenvolvimento `1649c63b2ef90392585894f6e9e5bae3e61253ff`. Candidata executável `85827e81d07d1b20322befce5564a75a35485211`. Entre essas revisões mudaram certus/index.html e certus/operacao-mobile.css. O presente checkpoint é documental.

A API executa os quatro portais no navegador via PR certusbyvagasio-create/certus-api#214. A CI 47053679658 reprovou Gestão móvel em 560 px para uma tela de 390 px. O servidor do teste servia CSS como application/octet-stream; correção no commit da API ebbdf8628efcdbfe68feb015bb0227ac95d44ab1. Manter a asserção de largura, conferir controles acessíveis com o CSS real e corrigir a primeira falha observada no próximo resultado. Conferir também Terminal, Colaborador e desktop.

Pendentes: registros em folga e após quatro marcas no fluxo do colaborador, fila offline, retorno da API para marca sem classificação e testes de reenvio. Confirmar contrato com o backend antes de publicar a alteração nos portais. Usar exclusivamente branches isoladas e dados sintéticos.

## Regressão de cache da Gestão — 03/12/2026
Nove arquivos de teste fixavam a geração 152 mesmo depois da publicação do código de cache 153 na branch isolada. As verificações de URL e comportamento permanecem e a geração deve ser pelo menos 152. Contra o portal de base b49f55b com esses ajustes, 133 de 138 testes passaram localmente. Cinco testes de navegador não iniciaram por ausência do executável Chromium. Reexecutar no runner com Playwright instalado. Este lote altera somente testes e o checkpoint.
