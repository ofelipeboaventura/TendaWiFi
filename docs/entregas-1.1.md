# Tenda WiFi Desktop para Windows x64

## Primeiros passos

Encerre a versão anterior em **Sair** na bandeja. Baixe o executável da versão desejada e confira o SHA-256 em `SHA256SUMS.txt`. O portátil é independente, sem assinatura de editor. A demonstração permite explorar a interface sem credenciais. A referência de compatibilidade é o Tenda RX27 Pro V1.0 com V16.03.28.20_multi.

## Entregas e validação em 13/12/2026

| Versão | Mudança principal | Testes aprovados | Verificações no desktop |
| --- | --- | ---: | ---: |
| 0.5.5 | Topologia Mesh, filtro por nó, indicação de amostras antigas e horários | 279 | 33 |
| 0.6.0 | Painel por rede, temas, busca e gráficos | 280 | 34 |
| 0.7.0 | Diagnóstico local, histórico de quedas e relatórios PDF e CSV | 282 | 36 |
| 0.8.0 | Perfis de dispositivos, comparação, metas, planta e pontos de sinal | 284 | 36 |
| 0.9.0 | Medição de velocidade, franquia e notificações | 286 | 39 |
| 1.0.0 | Cofre opcional do Windows, bloqueio de sessão e backup protegido | 287 | 40 |
| 1.1.0 | Redes salvas, predefinições, comparação, QR de visitantes e painel permanente | 290 | 45 |
| 1.1.1 | Calendário de incidentes, impressão e intervalos de exportação | 293 | 46 |

Em cada rodada, um teste do firmware foi ignorado por ausência do arquivo original. Os testes de desktop usaram os ASARs empacotados com perfil isolado. As seis etapas anteriores à 1.1.0 têm binários próprios e compartilham a referência de código consolidado da 1.1.0. O código-fonte automático dessas tags não reproduz os binários intermediários. Os manifestos estão em [releases.json](releases.json).

## Uso e interpretação

- **Visão geral** — Ctrl + K localiza páginas. Personalize ordem, largura e visibilidade de dez cartões. Amplie o gráfico, ajuste o intervalo e compare o cursor de tráfego com o de latência. A privacidade visual oculta parte dos campos na tela. Revise capturas e exportações antes de compartilhar.
- **Diagnóstico** — O assistente usa regras locais. A nota considera os últimos 15 minutos e exige cobertura de pelo menos 80% e métricas disponíveis que somem 70 pontos de peso. Três falhas e dois retornos confirmam a interrupção e a recuperação da WAN. Lacunas não provam queda. A disponibilidade usa apenas o tempo observado. A qualidade externa exibida no relatório cobre os 15 minutos recentes, mesmo se o período do histórico for maior.
- **Histórico de quedas** — Selecione o período e o tipo de incidente. O calendário permite abrir os registros de cada dia e navegar entre os meses do filtro. Um incidente que cruza a meia-noite aparece nos dois dias, com uma única entrada na lista do período. O detalhe de um dia mostra até dez registros. O PDF e o CSV usam o período completo do filtro, mesmo com um dia aberto.
- **Dispositivos e Mesh** — Use nome, categoria, responsável, favoritos e meta para identificar clientes. Compare até quatro dispositivos. Na planta, registre manualmente os pontos de sinal em dBm. Limites de banda do roteador passam por revisão antes da aplicação.
- **Teste de velocidade** — A medição parte do computador por HTTPS para speed.cloudflare.com. O serviço recebe o IP público e o teste consome dados. As opções de 50 e 250 MB limitam a carga útil, com tráfego adicional de protocolo. Há autorização para o teste manual e autorização separada para o agendamento. A execução diária requer o aplicativo ativo na rede durante os cinco primeiros minutos da hora escolhida, no fuso America/Bahia. A demonstração não realiza essa medição. Não há teste UDP de perda nem certificação de velocidade da operadora.
- **Franquia e notificações** — Configure o dia de renovação e o volume em GB. O consumo calculado a partir de taxas é uma estimativa e pode divergir da operadora. Os alertas de 50%, 75%, 90% e 100% e as metas por dispositivo não bloqueiam tráfego. Configure horas de silêncio na central.
- **Minhas redes** — Uma rede fica ativa por vez. Salve o controlador autenticado e faça login para trocar de rede. As predefinições abrangem LED, botão Mesh e visitantes, com confirmação individual. O QR é gerado localmente com a senha informada. Ele some da tela após 60 segundos. Um PNG salvo continua contendo a credencial. O painel permanente alterna telas com restrições de escrita no processo principal.

## Segurança e dados

O aplicativo fala o protocolo local do roteador. Em uma rede não confiável, o HTTP do equipamento permite interceptação ou falsificação de respostas. Prefira uma rede administrada por você e mantenha o login automático desativado em redes desconhecidas.

O cofre usa safeStorage no Windows para uma credencial automática. A migração é opcional e preserva o arquivo legado `.env.local`, que pode conter a senha em texto. Após confirmar o acesso pelo cofre, remova manualmente credenciais antigas que não deseje manter. A variável de processo `TENDA_AUTO_LOGIN=false` desativa a tentativa automática. O bloqueio por inatividade aceita 5, 15, 30 ou 60 minutos. Alterações reais exigem revisão e nova confirmação de senha.

Em **Manutenção**, prefira o backup `.tbackup` com senha de pelo menos 12 caracteres. O programa usa scrypt e AES-256-GCM e confere modelo e firmware. Guarde a senha separadamente. Arquivos legados `.cfg` podem expor credenciais. Consultar nova versão requer consentimento e solicita metadados ao GitHub. A troca do executável é manual.

O banco de monitoramento permanece no esquema SQLite v5. Não foi aplicada migração. Os novos dados são arquivos JSON separados no diretório de dados do usuário do Electron, com validação de esquema, substituição por arquivo temporário e limite de 2.000.000 bytes por arquivo. São separados pela identidade da rede, exceto o catálogo compartilhado de redes. A demonstração mantém esses dados em memória. Os nomes derivados por hash não criptografam o conteúdo. Preferências, endereços, fotos e histórico local devem ser tratados como privados. O limite do SQLite não cobre esses arquivos.

## Limites e próximos testes

Faltam validar o equipamento físico, o ciclo real de bloqueio e cofre, a medição externa com consentimento, a execução de 24 horas e o consumo de CPU e memória em repouso. A matriz automatizada de escalas cobre a visão geral. A coleta automática de sinal do Windows, o reconhecimento de fabricante por OUI, a edição livre da árvore Mesh, a personalização de colunas, regras avançadas, o minipainel da bandeja e a atualização automática assinada continuam pendentes. O mapa usa posições manuais.

## Reproduzir em um ambiente local com as dependências instaladas

```powershell
npm.cmd test
npm.cmd run build
$env:TENDA_SMOKE_OUTPUT = "artifacts/reteste-$(Get-Date -Format yyyyMMdd-HHmmss)"
$env:TENDA_MATRIX = "1"
node scripts/run-smoke.mjs
```

Para conferir o pacote existente, use `node scripts/run-smoke.mjs --packaged-asar` com outra pasta de saída. A verificação `node scripts/verify-milestones.mjs` requer os pacotes, cópias e resultados locais de todas as etapas. Não use credenciais reais nesses testes.
