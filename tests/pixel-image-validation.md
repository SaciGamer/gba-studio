# Verificação do Editor de imagens

Rodada local de 20 de dezembro de 2026, a partir da revisão `4656d5a`. As cópias para os testes de integração usam o projeto de exemplo e perfis temporários do Electron. Cada jornada abre um projeto independente.

## O que deve ser preservado

- A preferência vazia abre o editor interno. Um editor externo configurado continua recebendo os arquivos planos. A ação **Editar no GBA Studio** abre a imagem internamente uma vez.
- Cada documento representa uma imagem. A edição de uma folha preserva os quadros, os recortes e as animações do editor de sprites. O UUID da imagem é independente do UUID do recurso que a utiliza.
- O formato `.gbaimage` mantém as camadas em `project/image-sources`. A primeira gravação desse formato eleva o formato do projeto de 2 para 3. Os contratos dos eventos e do monitor de execução continuam na versão 1.
- **Aplicar** atualiza a cópia de trabalho. **Salvar** inclui os desenhos pendentes, mesmo fora de foco. **Converter para BMP** substitui a fonte ao salvar. **Exportar cópia** preserva a fonte ativa.
- Play e Build compõem os desenhos necessários em arquivos temporários. Os geradores de gráficos recebem imagens planas e produzem os recursos e descritores do Butano.

## Jornadas no Electron

O arquivo [pixel-image.spec.js](electron/pixel-image.spec.js) cobre as seis jornadas do plano e as regressões de salvamento, desempenho e recuperação.

| Jornada | Verificação |
| --- | --- |
| Fundo novo | Criar duas imagens, alternar entre elas, salvar juntas e reabrir o projeto. Verificar o cadastro de cada fundo, as dimensões de 240 × 160 e nomes com acentos, espaços, `#` e `%`. |
| Folha compartilhada | Ver os três usos, editar a folha e criar uma cópia exclusiva. Confirmar quais peças continuam na original. |
| Tileset | Definir linhas e colunas, desenhar entre as células e usar a folha no editor de tiles. |
| Conversão | Ocultar uma camada e comparar os pixels da prévia e do BMP. Desfazer e refazer, converter de volta e validar a identidade ao salvar. |
| Criação em cenas | Usar um modelo pessoal de outro projeto, inserir texto com fonte instalada e conferir o vínculo ao fundo da cena. |
| Criação em Sprites | Criar a folha, atravessar quadros com o mesmo traço e retornar ao quadro selecionado. |
| Recuperação | Interromper a aplicação e recuperar ou descartar cada rascunho sem modificar a origem até salvar. |
| Preenchimento | Cancelar um preenchimento, salvar durante o seguinte e usar a varinha em 1024 × 1024. Conferir as respostas dos workers e o histórico. |
| Desenho contínuo | Conferir as atualizações da prévia, a continuidade do traço e a reversão quando o ponteiro perde a captura. |
| Criação desfeita | Desfazer a criação de um fundo já salvo, salvar a remoção e refazer. Reabrir a imagem e verificar o UUID do desenho e o do cadastro da cena. |

## Estado da rodada

Os builds `yarn build:main` e `yarn build:renderer` passaram. Passaram também 67 arquivos de teste, incluindo os testes de histórico, preferências, fontes, paletas, cache, migração, recuperação, exportação web e tradução. Esse total inclui os 14 testes de contrato definidos em `.github/workflows/ci.yml`. A interface foi exercitada em português, inglês, espanhol, francês e árabe, nos temas claro e escuro e com orientação da direita para a esquerda. A validação de atalhos com Meta no Chromium verifica o tratamento do evento. Os cenários anteriores de salvamento de animações e edição de tiles passaram no ambiente de desenvolvimento, em uma janela transparente com a renderização ativa.

Os executáveis de teste foram empacotados em diretórios com `electron-builder --dir`, sem assinatura e sem publicação, com o aplicativo carregando seus recursos locais. O teste exercita as versões de 32 e 64 bits do aplicativo no Windows de 64 bits. Para Linux foi usado Ubuntu no WSL2.

A verificação nativa no macOS está pendente, incluindo atalhos, fontes instaladas, jornadas no aplicativo empacotado e medidas de desempenho. Não há uma publicação pública associada a esta rodada.

O comando TypeScript isolado do frontend ainda falha. Foram registrados 256 diagnósticos, ante 276 na mesma verificação na revisão de referência. A comparação por arquivo e código de diagnóstico não encontrou aumento. Os novos módulos do editor não apresentaram diagnósticos. O Vite também alertou sobre o tamanho de alguns pacotes JavaScript.

### Pacotes verificados

| Pacote | Cenários aprovados | Duração | p95 do traço | p95 com espera pela atualização |
| --- | ---: | ---: | ---: | ---: |
| Windows x64 | 10/10 | 13,3 min | 0,7 ms | 0,8 ms |
| Windows x86 | 10/10 | 13,4 min | 0,6 ms | 0,7 ms |
| Linux x64 no WSL2 | 10/10 | 12,1 min | 0,9 ms | 1,0 ms |

Cada pacote passou pelos dez cenários em sequência. As duas últimas colunas registram o tempo de processamento de cada movimento do lápis em um traço de 96 movimentos. A segunda medida inclui a espera até a atualização do quadro no navegador. O teste não mede a latência física do monitor.

O cenário de desfazer a criação de um fundo após salvá-lo revelou uma falha ao refazer a operação. A correção preserva o cadastro e o UUID do fundo quando o histórico restaura a imagem. Repetimos esse cenário nos três pacotes, aguardando a conclusão do salvamento e conferindo o catálogo e a linha da biblioteca após a reabertura.

O teste de folha compartilhada usa `ControlOrMeta` para acionar Desfazer e Refazer com a tecla da plataforma. Repetimos o teste com esse ajuste nos três pacotes disponíveis.

## Desempenho

Referência local com AMD Ryzen 5 5600, Electron 34.5.8 e Node 20.19.1 do Electron. O Windows tinha 47,9 GiB de memória visível e o Ubuntu no WSL2, 23,4 GiB. As medições foram feitas em uma máquina compartilhada com outros testes. Servem como referência para regressões.

O teste [pixel-image-performance.mjs](pixel-image-performance.mjs) usa um processo por caso. Cruzamos 240 × 160, 512 × 512 e 2048 × 2048 com uma ou oito camadas, modo indexado de 16 cores ou RGBA e limites de histórico de 1, 50 e 500 ações. Foram 36 casos por plataforma e 108 no total.

| Plataforma | Pior p95 do lápis em 240 × 160 com oito camadas | Pico de memória do processo | Pico do heap JS amostrado |
| --- | ---: | ---: | ---: |
| Windows x64 | 0,099 ms | 376,1 MiB | 37,3 MiB |
| Windows x86 | 0,207 ms | 346,2 MiB | 35,0 MiB |
| Linux x64 no WSL2 | 0,196 ms | 398,4 MiB | 37,1 MiB |

O p95 acima mede a pintura e a composição dos pixels alterados antes da apresentação na tela. A meta de 16,7 ms também é verificada separadamente no Electron durante um traço de 1 px, com 96 movimentos e conferência da continuidade da linha.

O caso RGBA de 2048 × 2048 com oito camadas e 500 ações reservou 196 MiB para os planos, incluindo 36 MiB de máscaras e 32 MiB de vínculos. A composição usou mais 20 MiB. O Electron não informou o total dos `ArrayBuffer` em separado, por isso o teste registra `null` nesse campo.

| Plataforma | Abrir | Gravar | Preencher | Compor a imagem inteira | 500 alterações de um pixel |
| --- | ---: | ---: | ---: | ---: | ---: |
| Windows x64 | 1.446 ms | 1.711 ms | 868 ms | 3.325 ms | 78 ms |
| Windows x86 | 1.239 ms | 2.148 ms | 793 ms | 4.022 ms | 70 ms |
| Linux x64 no WSL2 | 1.287 ms | 1.810 ms | 622 ms | 2.889 ms | 128 ms |

O teste [history-snapshot-performance.mjs](history-snapshot-performance.mjs) conferiu que 500 alterações de um pixel criam 500 blocos de 32 × 32 e compartilham os demais blocos com as revisões anteriores.

## Butano, ROM e pacote web

O teste de integração usou uma cópia de `templateEngineGame/sample_project_example`. Nove imagens foram convertidas em documentos com camadas. Uma camada alterou o céu e outra alterou um glifo da fonte variável. As demais camadas adicionadas ficaram ocultas. O teste incluiu o fundo HD de 24.960 × 160, duas folhas de sprites, duas fontes, dois fundos regulares, um avatar e um emote.

| Etapa | Preparação | Compilação | Tamanho da ROM |
| --- | ---: | ---: | ---: |
| Base antes de desenhar | 16.112 ms | 67.310 ms | 17.615.452 bytes |
| Alterações visíveis em `.gbaimage` | 4.941 ms | 7.517 ms | 17.615.484 bytes |
| Mesma revisão com cache | 512 ms | Reaproveitada a preparação, sem nova compilação | — |
| Mesmas alterações gravadas em BMP | 2.674 ms | 1.614 ms | 17.615.484 bytes |

As etapas foram executadas em sequência no mesmo diretório de saída. Os tempos incluem o reaproveitamento de trabalho anterior.

- Todos os 124 gráficos e descritores coincidiram entre os dois formatos editados. A saída de build não continha documentos `.gbaimage`.
- As duas ROMs editadas tiveram SHA-256 `77cfb1969ed06d23f76e833459c710169158852ae8e65b3b73cf5ea5d6b774b1` nessa execução. A identificação de eventos gerados para o teste pode variar entre execuções.
- O mGBA exibiu os mesmos pixels em 20 de 20 quadros de 240 × 160. Sete quadros diferiam da base anterior às mudanças visíveis.
- No ELF do exemplo editado sobraram 17,9 KiB de IWRAM e 34,4 KiB de EWRAM após os dados estáticos. Os mínimos do projeto são 8 KiB e 32 KiB, respectivamente. Essa medida exclui picos de pilha e alocações dinâmicas.
- O teste adicional do template compilou e executou o ciclo das imagens de interface no mGBA. As margens estáticas nesse caso foram 17,1 KiB e 33,3 KiB.
- [web-export.mjs](web-export.mjs) verificou a capa, o pacote de 70 arquivos e os bytes que o emulador carregou antes e depois da atualização. Também validou áudio, entrada por toque, saves isolados e execução sem requisições externas.

## Como repetir

A partir da raiz do repositório, com as dependências do projeto, o Chromium do Playwright e as ferramentas do GBA já disponíveis, execute os builds e os testes principais.

```sh
rtk yarn build:main
rtk yarn build:renderer
rtk node tests/pixel-image-paint.mjs
rtk node tests/pixel-image-viewport.mjs
rtk node tests/pixel-image-document.mjs
rtk node tests/pixel-image-raster.mjs
rtk node tests/pixel-image-project.mjs
rtk node tests/pixel-image-layout.mjs
rtk node tests/pixel-image-build.mjs
rtk node tests/background-file-removal.mjs
rtk node tests/history-provider-ui.mjs
rtk node tests/history-snapshot-performance.mjs
rtk node tests/image-editor-preferences-ui.mjs
rtk node tests/editor-screens-rtl-ui.mjs
rtk node tests/application-i18n.mjs
rtk node tests/arabic-i18n.mjs
rtk node tests/arabic-i18n-ui.mjs
rtk yarn test:e2e tests/electron/pixel-image.spec.js --workers=1
```

Sem `GBA_IMAGE_EXECUTABLE`, o Playwright inicia o servidor de desenvolvimento. Para testar uma distribuição, defina `GBA_IMAGE_EXECUTABLE` com o caminho absoluto do executável e `ELECTRON_IS_DEV=0` no ambiente dessa execução. Repita o último comando. O teste verifica `app.isPackaged` antes de abrir o projeto. No macOS, indique o binário dentro de `GBA Studio.app/Contents/MacOS`.

O comando abaixo grava os 36 casos de desempenho do runtime local. Para comparar arquiteturas, execute o mesmo arquivo com o binário do Electron da plataforma desejada em modo Node, usando `ELECTRON_RUN_AS_NODE=1` apenas para esse teste. O modo `--quick` limita o ensaio a 240 × 160.

```sh
rtk node tests/pixel-image-performance.mjs --report=build/pixel-image-performance.json
```

Para a compilação adicional, use `rtk node tests/pixel-image-build.mjs --compile --keep`. O teste imprime onde guardou a cópia da ROM. Passe o caminho do arquivo `.gba` como argumento a `rtk node tests/web-export.mjs` para executar os testes de emulação no navegador.
