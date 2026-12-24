<!-- © 2026 GK Soluções Empresariais LTDA (CNPJ 60.180.675/0001-91) · Todos os direitos reservados. Veja LICENSE e AUTORIA.md. -->
# Coletor Jarvis

O Coletor é um programa pequeno que fica **num computador da empresa** (o servidor da loja, o computador do fiscal) e
trabalha 24 horas, sem o navegador aberto. Ele tem dois modos, que podem ficar ligados juntos:

- **Busca na SEFAZ** (desde 26/11/2026): busca na SEFAZ as notas emitidas contra a empresa (NF-e e, se ligado, CT-e), com
  o **certificado A1 que fica só neste computador**, e manda o que chegou para o Jarvis (**Baixar notas da SEFAZ**), que
  grava e confere com as regras do Jarvis Reforma. Faz também a **manifestação do destinatário** (ciência, confirmação…),
  assinada aqui com o certificado.
- **Pasta** (Jarvis Reforma › Ligar uma pasta): olha a pasta dos XML e as subpastas e manda cada XML novo (ou o XML de
  dentro de um ZIP) para o Jarvis conferir.

```
SEFAZ ◀──certificado A1──▶ Coletor (este computador) ──HTTPS + token jvc_──▶ Jarvis (função reforma-coletor)
pasta dos XML ───────────▶ Coletor ────────────────────────────────────────▶ conferência do Jarvis Reforma
```

**Por que a busca na SEFAZ é pelo Coletor:** a SEFAZ só pede o certificado da empresa no meio da conexão (renegociação
TLS), e o servidor do Jarvis não consegue fazer isso ("Connection reset by peer"). O Node.js deste computador consegue.
A NFS-e nacional (ADN) continua sendo buscada pelo servidor do Jarvis.

## Instalar (Windows): um botão e um duplo clique (desde 26/11/2026)
1. **No Jarvis Reforma**, escolha a empresa e, em **Ligar uma pasta › Coletor Jarvis** (ou em Cadastros › Empresas e
   certificados › Captura da SEFAZ, ou na janela **Buscar na SEFAZ**), clique em **Baixar o Coletor Jarvis para
   Windows**. O Jarvis cria o coletor (se a empresa já tem um, pergunta se troca — o token antigo para de valer — ou se
   cria mais um) e baixa `Coletor Jarvis - <empresa>.zip`, **já configurado**: o endereço, o token `jvc_` (entregue só
   dentro do pacote, uma vez; o Jarvis guarda só o hash) e a empresa, com a busca na SEFAZ ligada.
2. **No computador da empresa que fica ligado**: botão direito no .zip › **Extrair tudo** e dois cliques em
   **Instalar Coletor Jarvis.cmd** (aberto de dentro do ZIP sem extrair, ele procura o pacote em Downloads e extrai
   sozinho). O instalador (`instalar.ps1`, sem editar nada):
   - copia o Coletor para `%LOCALAPPDATA%ColetorJarvis`;
   - usa o **Node.js** do computador (20 ou mais novo) ou baixa o **Node portátil oficial** (versão fixa
     `22.23.5`, conferida pelo SHA-256 publicado no `SHASUMS256.txt` de nodejs.org) para
     `%LOCALAPPDATA%ColetorJarvis
ode` — nada é instalado no Windows;
   - confere o token com o Jarvis e pega o CNPJ da empresa;
   - **o certificado A1**: procura no Windows (`Cert:CurrentUserMy`, com a chave privada e na validade) os do mesmo
     CNPJ-base da empresa (matriz e filiais; o do mesmo CNPJ primeiro). Um só, usa; vários, pergunta qual (menu numerado).
     Exporta para `certificado.pfx` na pasta do Coletor (só o seu usuário lê) com uma **senha aleatória gerada pelo
     instalador**, guardada cifrada pela DPAPI no `segredo-sefaz.json` (o mesmo do `--certificado`). Sem certificado
     instalado no Windows, ou com a chave marcada como não exportável: abre a janela para escolher o arquivo **.pfx** e
     pede a senha (não aparece na tela). O certificado e a senha **nunca vão para o Jarvis**;
   - **procura sozinho as pastas com XML da empresa** neste computador (pelo CNPJ, na pasta do usuário e nos discos;
     até 2 minutos), mostra o que achou e pergunta uma vez: **Enter** usa essas pastas, **N** nenhuma, **E** usa essas e
     abre a janela para escolher mais uma. É pelas pastas que entram as **notas de saída** (a SEFAZ não devolve à
     empresa as NF-e que ela mesma emitiu; das empresas de **Santa Catarina**, o servidor do Jarvis também as busca na
     SEF-SC com o certificado do contador, em Parâmetros › Certificado do contador (SEF-SC), desde 15/12/2026 — veja
     `docs/modulos/reforma-sefsc.md`). Reinstalar mantém as pastas que já estavam ligadas (desde a 2.5.0) e procura do mesmo jeito: mostra só as
     pastas **novas** (a das saídas que faltava, por exemplo) e pergunta se acrescenta (desde 14/12/2026);
   - roda o diagnóstico e diz em linguagem simples: **"Tudo certo: o Coletor já está buscando as notas da EMPRESA"** (ou
     o que falta corrigir);
   - **várias empresas no mesmo computador** (desde 30/11/2026, versão 2.2.0): cada empresa fica na sua pasta
     (`%LOCALAPPDATA%\ColetorJarvis-<CNPJ>`), com a sua tarefa e o seu certificado; instalar uma empresa não desliga a
     outra. Até a 2.1.0 havia uma pasta só (`%LOCALAPPDATA%\ColetorJarvis`, tarefa "Coletor Jarvis") e cada instalação
     trocava a anterior: essa instalação antiga continua como está e só é atualizada pelo pacote da mesma empresa;
   - cria a tarefa **Coletor Jarvis &lt;CNPJ&gt;** no Agendador (liga quando você entra no Windows, volta se cair e, de
     hora em hora, religa se tiver parado) e já faz a primeira busca;
   - põe no menu Iniciar › Coletor Jarvis os atalhos **"Coletor Jarvis – &lt;empresa&gt; – ver situação"** (tarefa,
     diagnóstico e o fim do log) e **"Desinstalar Coletor Jarvis – &lt;empresa&gt;"** (tira a tarefa, os atalhos, os
     arquivos e o .pfx local daquela empresa; o certificado
     instalado no Windows continua como estava; revogue o coletor no Jarvis).
3. **Pronto**: em poucos minutos o coletor aparece como **Ligado** em Ligar uma pasta › Coletor Jarvis e as notas chegam
   em **Baixar notas da SEFAZ**.

> **Aviso do Windows (SmartScreen):** o instalador ainda **não tem assinatura digital de código**, então o Windows pode
> mostrar "O Windows protegeu o computador" ou "Não foi possível verificar o editor". Confira que o pacote veio do Jarvis
> e clique em **Mais informações › Executar assim mesmo** (ou **Executar**).

> Use um usuário do Windows que fique logado (ou o computador que fica ligado com o usuário de sempre): a tarefa roda com
> o usuário que instalou, que é o mesmo que abre o certificado cifrado.

Reinstalar (computador novo, token perdido) é sempre com um **pacote novo** (o token aparece uma vez só). No mesmo
computador e na mesma empresa, o certificado já guardado é mantido.

Teste do instalador sem mexer em nada: `powershell -ExecutionPolicy Bypass -File instalar.ps1 -Simular -Destino <pasta>
[-CertificadosSimulados <lista.json>] [-Escolha <n>]` (não baixa o Node, não exporta, não fala com o Jarvis, não cria
tarefa nem atalho; é o que `testes/coletor_instalador.test.mjs` roda).

## Instalação manual (Linux, Mac ou sem o instalador)
1. No Jarvis: em **Ligar uma pasta › Coletor Jarvis › Instalação manual**, clique em **Criar só o token**, dê um nome e
   baixe o **config.json** (o token aparece uma vez só). Em Empresas e certificados, "Onde buscar" deve estar em **Pelo
   Coletor Jarvis** (o padrão).
2. Copie a pasta **coletor-xml** (de um pacote baixado no Jarvis, a pasta `coletor`, ou com a equipe) para
   `C:Jarviscoletor-xml` e instale o **Node.js** 20 ou mais novo (nodejs.org, LTS).
3. Ponha o config.json na pasta; a SEFAZ ligada é `"sefaz": { "ligado": true }`; a pasta dos XML é opcional (no Windows,
   a barra duas vezes: `"pasta": "D:\Notas fiscais",`).
4. `node coletor.mjs --certificado` (o .pfx e a senha, guardados só aqui, cifrados pela DPAPI), `node coletor.mjs
   --diagnostico` (tudo `[ok]` é o sinal verde) e, no Windows, dois cliques em `instalar-windows.cmd` (a tarefa).

### config.json (exemplo)
```json
{
  "url": "https://SEU-PROJETO.supabase.co/functions/v1/reforma-coletor",
  "token": "jvc_…",
  "sefaz": { "ligado": true, "intervalo_min": 5, "max_consultas_hora": 20 },
  "pasta": "C:\\XML",
  "intervalo_min": 10,
  "computador": ""
}
```
| Campo | O que é |
|---|---|
| `url` | O endereço da função: `https://<projeto>.supabase.co/functions/v1/reforma-coletor` (já vem no config.json baixado) |
| `token` | O token do coletor (`jvc_…`), mostrado uma vez ao criar o coletor |
| `sefaz.ligado` | Liga a busca na SEFAZ neste computador |
| `sefaz.intervalo_min` | De quantos em quantos minutos o Coletor pergunta ao Jarvis se há busca a fazer (padrão 5). Quem decide a hora da busca é a empresa no Jarvis (a cada 1 hora, ou o "Buscar agora" da tela) e a espera da SEFAZ |
| `sefaz.max_consultas_hora` | No máximo quantas consultas à SEFAZ por hora, por serviço (padrão 20) |
| `sefaz.cadeia` | (raro) Um arquivo `.pem` com a cadeia pública do servidor da SEFAZ, se o diagnóstico disser que este computador não reconheceu o certificado do servidor |
| `sefaz.segredo` / `sefaz.estado` | Onde ficam o certificado cifrado e o estado da busca (padrão `./segredo-sefaz.json` e `./estado-sefaz.json`) |
| `pastas` | As pastas dos XML (lista; as subpastas entram). Opcional se a SEFAZ estiver ligada. O `pasta` (uma só) das versões anteriores continua valendo |
| `intervalo_min` | De quantos em quantos minutos olhar a pasta (padrão 10; de 1 a 1440) |
| `computador` | O nome que aparece no Jarvis (vazio = o nome do computador) |
| `estado` | Onde o coletor anota o que já leu da pasta (padrão `./estado-coletor.json`; sem o conteúdo das notas) |

## A chave de acesso com letras (desde a 2.7.3, 24/12/2026)

A NFS-e do leiaute 1.02 e as notas de quem tem CNPJ alfanumérico trazem letras na chave. O Coletor reconhece essas notas nas pastas, no
confronto e nos números que faltam. Da 2.6.0 em diante a troca é sozinha.

## As NFS-e das filiais sem cadastro próprio e o ADN no diagnóstico (desde a 2.7.2, 18/12/2026)

O ADN da NFS-e nacional entrega a nota pelo CNPJ consultado. As filiais que a empresa incluiu em **Empresas e certificados ›
NFS-e das filiais sem cadastro próprio** chegam no `sefaz_estado` (`filiais`, cada uma com o seu NSU); o Coletor consulta o
CNPJ de cada uma com o mesmo certificado e manda o lote com o `cnpj` da filial. O Jarvis grava as notas na empresa e anda
só o NSU da filial. O `--diagnostico` ganhou o passo **NFS-e nacional (ADN)**, uma consulta de teste que não grava nada.
Da 2.6.0 em diante a troca para a 2.7.2 é sozinha; antes dela, o Jarvis avisa na tela e no e-mail diário para reinstalar.

## Reinstalar: o coletor antigo sai sozinho (desde a 2.7.1, 16/12/2026)

O Coletor manda em toda chamada o nome do Windows (`maquina`). Quando um coletor novo da empresa fala com o Jarvis, os
mais antigos da mesma empresa são revogados se rodam na mesma máquina, ou se estão sem contato há mais de 6 horas e não
falaram mais depois que o novo começou. Um segundo computador em uso não é mexido. Detalhes em `docs/modulos/auditor.md`.

## Modo contador: as notas de saída de SC pela SEF-SC (desde a 2.7.0, 16/12/2026)

Com `"modo": "contador"` no `config.json`, o Coletor busca na SEF-SC (web service `NfeDownloadContab`, BT SC-2026/003)
as **notas emitidas** pelas empresas de Santa Catarina da conta, com o **e-CPF do contador responsável**, e manda para o
Jarvis (função `reforma-sefsc`, token `jvs_`). É o mesmo motivo da SEFAZ nacional: a SEF-SC pede o certificado no meio
da conexão e o servidor do Jarvis não consegue.

- **Instalar:** Jarvis Reforma › Parâmetros › Certificado do contador (SEF-SC) › **Baixar o Coletor do contador para
  Windows**, no computador onde o e-CPF do contador está instalado. Extrair e dar dois cliques em **Instalar Coletor
  Jarvis**: ele acha o certificado pelo CPF do contador (ou pede o .pfx), guarda cifrado pelo Windows e liga a tarefa
  "Coletor Jarvis Contador <CPF>" (pasta `ColetorJarvis-Contador-<CPF>`, separada do Coletor da empresa).
- **Como roda:** de 5 em 5 minutos pede ao Jarvis a fila (até 6 empresas vencidas, reservadas por 20 minutos), consulta
  cada uma em lotes de 50, manda as NF-e e os cancelamentos e registra o retorno. As esperas da SEF-SC (12 horas depois de
  sincronizar, 1 hora no 110…) são garantidas também pelo Jarvis. Para a volta com 3 respostas `8002` ou 2 falhas de
  conexão seguidas.
- **Comandos:** `node coletor.mjs --certificado --pfx=<arquivo> --senha-stdin --cpf=<CPF>`, `--contador` (o contador e as
  empresas, numa linha JSON), `--diagnostico` (token, e-CPF do contador, conexão com a SEF-SC), `--uma-vez`.

## Comandos
```sh
cd C:\Jarvis\coletor-xml
node coletor.mjs --certificado   # aponta o .pfx e a senha (guardados só aqui, cifrados)
node coletor.mjs --certificado --pfx=<arquivo> --senha-stdin [--cnpj=<CNPJ>]   # o mesmo, sem perguntas (o instalador)
node coletor.mjs --empresa       # a empresa e o CNPJ pelo Jarvis, numa linha JSON (o instalador)
node coletor.mjs --diagnostico   # testa token, certificado, conexão com a SEFAZ e uma consulta em homologação
node coletor.mjs --testar        # só confere o token e o endereço
node coletor.mjs --uma-vez       # uma volta (pasta e SEFAZ) e sai
node coletor.mjs --versao        # só diz a versão (a prova do código novo antes de trocar)
node coletor.mjs                 # liga
powershell -ExecutionPolicy Bypass -File instalar-windows.ps1 -Remover   # tira a tarefa do Agendador
powershell -ExecutionPolicy Bypass -File instalar.ps1 -Situacao         # a situação (o atalho do menu Iniciar)
powershell -ExecutionPolicy Bypass -File instalar.ps1 -Desinstalar      # desinstala tudo (o atalho do menu Iniciar)
```
No Linux ou no Mac: `node coletor.mjs config.json` num serviço do systemd ou no `launchd` (a pasta com `/`). Fora do
Windows, o `segredo-sefaz.json` **não é cifrado**: fica só com a permissão do seu usuário (600).

## Como a busca na SEFAZ funciona
- A cada volta o Coletor pergunta ao Jarvis o que fazer: o CNPJ, a UF, o ambiente, o **NSU de onde parou** (guardado no
  Jarvis), a hora da próxima consulta permitida, as **manifestações na fila** e as notas que pedem o **XML completo**.
- Busca pela **Distribuição DF-e** (`distNSU`) a partir do último NSU, em lotes de até 50 documentos, enquanto houver
  fila (até 20 lotes por volta). Cada lote vai para o Jarvis **na hora** (o Jarvis lê cada XML, grava em Baixar notas da
  SEFAZ e confere os completos). O mesmo lote mandado duas vezes não entra duas vezes.
- **Regra da SEFAZ:** depois de "nenhum documento" (137), do fim da fila ou de "consumo indevido" (656), a próxima consulta
  só depois de **1 hora** — o Coletor espera sozinho. E no máximo 20 consultas por hora por serviço.
- **Manifestação do destinatário:** quando alguém manifesta uma nota no Jarvis, ela vai para a fila; o Coletor monta o
  evento, **assina aqui** com o certificado (XMLDSig) e manda para a SEFAZ; o retorno (registrado ou rejeitado) volta ao
  Jarvis. Se o Jarvis estiver fora do ar nessa hora, o retorno fica guardado e vai na próxima volta.
- **XML completo:** depois da ciência, o Coletor pede o XML completo pela chave (`consChNFe`).
- **Situação das chaves citadas** (desde a 2.3.0, 01/12/2026): o Jarvis Reforma pede a situação das chaves de NF-e que as
  notas da empresa citam e que não estão no Jarvis (referenciadas, pagamento antecipado, compra governamental); o Coletor
  consulta cada uma na **SEFAZ autorizadora da UF da chave** (`consSitNFe`, NFeConsultaProtocolo4; até 20 por volta) e
  devolve só a resposta: autorizada, cancelada, denegada ou que não consta. Depois de "consumo indevido" (656) o resto
  fica para a próxima volta. Desde a 2.4.0 (04/12/2026), também as chaves de **CT-e** (57, 67 e 64): `consSitCTe`
  (CTeConsultaV4) no autorizador do CT-e da UF da chave; depois do "consumo indevido" do CT-e (678), o resto fica para a
  próxima volta. Diário: [docs/modulos/sefaz-situacao.md](../../docs/modulos/sefaz-situacao.md).
- O certificado antigo cifrado com RC2 abre sozinho (o Coletor se religa com `--openssl-legacy-provider`).

## Como saber se está funcionando
- No Jarvis, em **Cadastros › Empresas e certificados**, a empresa mostra **"Busca pelo Coletor Jarvis neste computador:
  última busca dd/mm hh:mm"** (e o último retorno da SEFAZ). Em **Ligar uma pasta › Coletor Jarvis**, o coletor aparece como
  **Ligado**, com o último contato.
- No computador, o `coletor.log` tem uma linha por volta, por exemplo
  `SEFAZ: NF-e: 12 documento(s) em 1 lote(s), cStat 138 Documento localizado.` ou
  `SEFAZ: NF-e: esperando a SEFAZ até 15:42.` O log nunca tem o conteúdo das notas nem a senha.
- **Sem contato** no Jarvis quer dizer que o Coletor não fala com o Jarvis há mais de 30 minutos: confira se o computador
  está ligado e com internet, e veja o `coletor.log`.

### Problemas comuns
| O que aparece | O que fazer |
|---|---|
| `Senha do certificado errada.` | Rode `node coletor.mjs --certificado` de novo |
| `O certificado venceu em …` | Instale o certificado novo e rode `--certificado` |
| `O certificado é de …, e a empresa no Jarvis é …` | Aponte o .pfx da empresa certa (o mesmo CNPJ-base) |
| `A SEFAZ fechou a conexão` | Confira se é o e-CNPJ A1 da empresa (não o e-CPF) e se está na validade |
| `Este computador não reconheceu o certificado do servidor da SEFAZ` | Atualize o Windows e o Node.js; se continuar, ponha a cadeia em `sefaz.cadeia` |
| `esperando a SEFAZ até …` | Normal: a SEFAZ pede 1 hora entre as consultas sem documento novo |
| `Token do coletor inválido ou revogado` | Crie outro coletor no Jarvis e troque o token no config.json |
| A janela do terminal com o Coletor abre sozinha (instalação anterior à 2.2.1) | Abra o atalho "Coletor Jarvis – … – ver situação": ele passa a tarefa para rodar escondida (o `conhost.exe --headless`), sem reinstalar. Não feche a janela no X: o Coletor para e a tarefa o religa 5 minutos depois |
| `Situação das chaves: a SEFAZ (…) acusou consumo indevido (656)` | Normal: as chaves que faltam vão na próxima volta |
| `a SEFAZ acusou consumo indevido (656)` | Normal: consulta antes de 1 hora sem documento novo; o Coletor espera sozinho |
| `O certificado usa criptografia antiga (RC2)` | Normal: o Coletor se religa com o `--openssl-legacy-provider` |

## Várias pastas e o Coletor que se completa sozinho (desde a 2.5.0, 14/12/2026)
- **`pastas`**: uma lista (por exemplo, as entradas numa pasta e as saídas noutra, ou duas pastas de ERP); as subpastas
  entram. O `pasta` das versões anteriores continua valendo. A pasta que estiver desconectada (um disco de rede) fica de
  fora até voltar, sem atrapalhar as outras. Não precisa separar entrada de saída: o Jarvis separa pelo CNPJ.
- **`pastas_auto`**: `true` faz o Coletor procurar, ao ligar e depois uma vez por dia, pasta nova com XML da empresa (o
  ERP que passou a salvar noutro lugar) e acrescentá-la sozinho no `config.json` (o log diz qual).
- **Baixados da SEFAZ**: o XML completo que chega da SEFAZ e ainda não está em nenhuma pasta é gravado em
  `<primeira pasta>\Baixados da SEFAZ\AAAA-MM\` (ou em `sefaz.salvar_em`; `"salvar_em": false` desliga). O que já está
  numa pasta não é gravado de novo, e o que o Coletor gravou não volta para o Jarvis.
- **O confronto** (de 6 em 6 horas, `confronto_horas`; 0 desliga): o Coletor manda ao Jarvis as chaves das notas que estão
  nas pastas (dos últimos 3 meses, `confronto_meses`) e o Jarvis devolve o XML completo que ele tem e as pastas não (o que
  veio da SEFAZ, da NFS-e do portal nacional, de um arquivo ou da API), que vai para a pasta de baixados. As NF-e de
  entrada que a SEFAZ listou **só com o resumo** aparecem no log: o XML completo delas só vem depois da **ciência da
  operação**, que continua sendo decisão da empresa (o clique em Notas da SEFAZ ou a ciência automática em Empresas e
  certificados › Captura).
- **Furos de numeração**: com as chaves das notas EMITIDAS pela empresa que estão nas pastas (por CNPJ, modelo e série,
  nos 12 meses mais recentes), o log aponta os números que faltam. A SEFAZ não devolve as notas de saída: o furo é a nota
  que o ERP não salvou na pasta, uma inutilização ou uma nota que não chegou a ser emitida. Confira no sistema de emissão.

| Campo | O que é |
|---|---|
| `pastas` | As pastas dos XML (lista; as subpastas entram) |
| `pastas_auto` | Procura pastas novas da empresa uma vez por dia (o instalador liga quando você aceita as pastas achadas) |
| `sefaz.salvar_em` | Onde gravar o XML que veio da SEFAZ e faltava nas pastas (padrão `<primeira pasta>\Baixados da SEFAZ`; `false` desliga) |
| `confronto_horas` | De quantas em quantas horas confrontar as pastas com o Jarvis (padrão 6; 0 desliga) |
| `confronto_meses` | Quantos meses o confronto olha (padrão 3) |

Comando: `node coletor.mjs --descobrir` mostra as pastas com XML da empresa neste computador (numa linha JSON).

**Na tela do Jarvis** (desde a 2.5.1): em Jarvis Reforma › Ligar uma pasta › Coletor Jarvis, logo abaixo de cada coletor,
aparecem as pastas vigiadas (e a desconectada), quantas notas há nelas, o último confronto com o Jarvis e os furos de
numeração das notas emitidas. O Coletor manda esse resumo (sem XML e sem chaves) quando ele muda, e de hora em hora.

## O Coletor se atualiza sozinho (desde a 2.6.0, 14/12/2026)
Não é mais preciso baixar e reinstalar a cada versão nova. De 6 em 6 horas (e 2 minutos depois de ligar) o Coletor olha o
`manifesto.json` do site de onde o pacote veio (`site` no `config.json`, que o pacote baixado no Jarvis já traz) e, se a
versão publicada for mais nova:
1. baixa cada arquivo para a pasta `.atualizacao` e confere o tamanho e o **SHA-256** de cada um com o manifesto (um
   arquivo diferente do publicado e nada é trocado);
2. roda o código novo só para ele dizer a versão (`node coletor.mjs --versao`): se não abrir neste computador, nada é
   trocado;
3. guarda os arquivos de agora em `.anterior` e troca. **Nunca** mexe no `config.json`, no certificado, no
   `segredo-sefaz.json`, nos `estado-*.json` nem no log;
4. religa com a versão nova sem esperar o Agendador. Se a versão nova cair nos primeiros 2 minutos, o Coletor volta
   sozinho para a de antes e não tenta mais aquela versão.

Nunca volta para uma versão mais velha. O resultado aparece no log e na tela Ligar uma pasta › Coletor Jarvis (a versão
de cada coletor, se é a mais nova, e a última atualização ou o erro dela). A cópia de desenvolvimento (a pasta do
repositório) não se atualiza.

| Campo | O que é |
|---|---|
| `site` | A pasta `/coletor/` do site (o pacote baixado no Jarvis já traz; só https) |
| `atualizar` | `false` desliga a atualização automática (a reinstalação respeita) |
| `atualizar_horas` | De quantas em quantas horas olhar o site (padrão 6, com um sorteio de até 30 minutos) |

Quem instalou uma versão anterior à 2.6.0 precisa baixar e reinstalar **uma última vez**; a tela avisa ("reinstale").

## O que ele faz com cada arquivo da pasta
- Lê só `.xml` e `.zip` (o ZIP é aberto aqui mesmo, inclusive ZIP dentro de ZIP); pula os ocultos, os temporários do
  Office (`~$…`) e os downloads pela metade (`.crdownload`, `.part`, `.tmp`).
- Sabe o que mudou pelo tamanho e pela data do arquivo; de cada XML, guarda só o **hash** (SHA-256) e pergunta ao Jarvis
  se ele já tem aquele arquivo antes de mandar (reinstalar o coletor não manda tudo de novo).
- Pasta com mais de 50.000 arquivos XML/ZIP (a pasta do ERP com anos de notas): desde a 2.4.1 (10/12/2026) ficam os
  **50.000 mais recentes** pela data do arquivo, e o log e o resumo da volta dizem quantos a pasta tem. Até a 2.4.0 a
  leitura parava no 50.000º arquivo na ordem do Windows e as subpastas mais novas (2026 depois de 2019…) ficavam de fora sem
  aviso. Para as notas mais antigas, importe-as em Coletor XML.
- Manda em lotes de até 50 arquivos e 5 MB. Sem internet, guarda como "pendente" e tenta de novo (30 s, 1 min, 2 min…
  até 30 min). Com o token revogado, para e avisa no log.
- No Jarvis: a nota emitida ou recebida pela empresa (pelo CNPJ do cadastro) é conferida e o XML fica guardado no Jarvis
  (para "Analisar de novo" quando as regras mudarem); a mesma nota em dois arquivos entra uma vez; a nota de **outra
  empresa** (a pasta misturada) não entra; o evento da nota fica registrado, mas é conferido em **Eventos da nota**.

## Segurança
- O certificado A1 e a senha **nunca saem deste computador** pelo Coletor: no Windows ficam cifrados com a DPAPI do
  usuário; o Jarvis recebe só os documentos que a SEFAZ entregou e o resultado das manifestações.
- O token vale só para **uma empresa**: manda os XML e os lotes da SEFAZ e lê só o que a busca precisa (NSU, fila de
  manifestações). Guarde o `config.json` só neste computador.
- Perdeu ou trocou o computador? **Revogue** o coletor no Jarvis: o token para de valer na hora.
- O coletor age em nome de quem o criou: se essa pessoa sair da empresa no Jarvis, o coletor para (crie outro).
- Nada do conteúdo das notas, nem a senha, vai para o log.
- A atualização automática só aceita o que o site publicou: os nomes de uma lista fechada (os arquivos do Coletor e
  `lib/*.mjs`), cada um conferido pelo SHA-256 do manifesto, por https. Ela nunca troca o `config.json`, o certificado,
  o segredo nem o estado.

## Para a equipe Jarvis
- A parte pura da Distribuição DF-e (`lib/sefaz_dfe.mjs`) é uma **cópia** de `supabase/functions/_shared/sefaz_dfe.js`
  (o mesmo código da função captura-nfe). Mudou lá: `node ops/coletor-xml/copiar-sefaz.mjs` (o teste acusa a diferença).
- **O pacote baixado no Jarvis Reforma**: o site publica em `/coletor/` a lista FECHADA de `pacote.mjs` (sem config.json,
  segredo, estado, .pfx ou log) e o `manifesto.json` com o SHA-256 de cada arquivo (`site/gerar.mjs`); a tela
  (`web/escritorio/modulos/auditor/coletor_baixar.js`, parte pura em `coletor_pacote.js`) baixa, confere o SHA-256, cria o
  token, monta o ZIP no navegador com o config.json e confere que nada sensível além do token foi junto. Arquivo novo em
  `lib/` entra sozinho; arquivo novo na raiz, ponha na lista de `pacote.mjs`. O `.cmd` só com ASCII; o `.ps1` com BOM (o
  PowerShell 5.1); o pacote converte os dois para CRLF.
- Testes na raiz do Jarvis, sem rede e sem certificado real: `testes/coletor_instalador.test.mjs` (o pacote, a tela, o
  `--certificado` sem perguntas e o `instalar.ps1 -Simular` no PowerShell), `testes/aud_coletor_programa.test.mjs` (pasta),
  `testes/coletor_sefaz.test.mjs` (SEFAZ: montar e ler, o certificado de teste, a DPAPI, a **renegociação TLS** contra um
  servidor local que imita o IIS, a volta inteira com o Jarvis e a SEFAZ de mentira, o diagnóstico) e
  `testes/coletor_sefaz_sql.test.mjs` (o servidor no PGlite).
