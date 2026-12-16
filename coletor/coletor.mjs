#!/usr/bin/env node
// © 2026 GK Soluções Empresariais LTDA (CNPJ 60.180.675/0001-91) · Todos os direitos reservados. Veja LICENSE e AUTORIA.md.
// Coletor Jarvis: o programa do computador da empresa, com dois modos (os dois podem ficar ligados juntos):
//   • PASTA (Jarvis Reforma › Ligar uma pasta): vigia a pasta dos XML recebidos e emitidos (com as subpastas), abre os ZIP
//     aqui mesmo e manda só os XML novos para a função reforma-coletor, que confere com as regras do Jarvis Reforma;
//   • SEFAZ (desde 26/11/2026): busca na SEFAZ as notas destinadas à empresa (Distribuição DF-e da NF-e e do CT-e), com o
//     certificado A1 que fica SÓ neste computador, e manda o que chegou ao Jarvis (Notas da SEFAZ); faz também a
//     manifestação do destinatário (assinada aqui). Pelo servidor do Jarvis a SEFAZ não aceita o certificado (ela pede por
//     renegociação TLS, que só o Node daqui faz).
// Sem dependências: só o Node.js 20 ou mais novo. Leia o README.md desta pasta.
// Uso:  node coletor.mjs [config.json]                 liga (uma volta agora e depois de N em N minutos)
//       node coletor.mjs --testar [config.json]        só confere o token e o endereço
//       node coletor.mjs --uma-vez [config.json]       uma volta e sai (para o Agendador de Tarefas, se preferir)
//       node coletor.mjs --certificado [config.json]   aponta o .pfx da empresa e a senha (guardados só aqui, cifrados)
//       node coletor.mjs --diagnostico [config.json]   testa o token, o certificado, a conexão com a SEFAZ e uma consulta
//       node coletor.mjs --certificado --pfx=<arquivo> --senha-stdin [--cnpj=<CNPJ>]   o mesmo, sem perguntas (o
//                                                      instalador de um duplo clique, instalar.ps1; a senha pela entrada)
//       node coletor.mjs --empresa [config.json]       a empresa e o CNPJ pelo Jarvis, numa linha JSON (o instalador)
//       node coletor.mjs --descobrir [config.json]     procura neste computador as pastas com XML da empresa (pelo
//                                                      CNPJ), numa linha JSON (o instalador mostra e pergunta uma vez)
// Desde a 2.5.0: "pastas" (lista: entradas numa, saídas noutra…), "pastas_auto" (procura pastas novas da empresa uma vez
// por dia), o XML que veio da SEFAZ e não estava nas pastas fica gravado em "<primeira pasta>/Baixados da SEFAZ" e os
// furos de numeração das notas emitidas vão para o log (lib/pastas.mjs). Desde a 2.5.1 o resumo (pastas, furos e o último
// confronto) vai também para a tela Ligar uma pasta › Coletor Jarvis (ação pasta_resumo).
// Desde a 2.7.0 há o MODO CONTADOR ("modo": "contador" no config.json, o pacote baixado em Jarvis Reforma › Parâmetros ›
// Certificado do contador): as notas de SAÍDA das empresas de SC pelo download da SEF-SC, com o e-CPF do contador, que o
// servidor do Jarvis não consegue usar (lib/contador.mjs e lib/modo_contador.mjs; node coletor.mjs --contador dá o contador).
// Desde a 2.6.0 o Coletor se atualiza sozinho pelo site de onde o pacote veio (config.json › "site"; lib/atualizar.mjs):
// confere o SHA-256 de cada arquivo, prova o código novo antes de trocar e desfaz se ele cair logo ao ligar.
//       node coletor.mjs --versao                      só diz a versão (a prova do código novo antes de trocar)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { spawnSync } from 'node:child_process';
import { lerEstado, gravarEstado, intervalo } from './lib/varredura.mjs';
import { umaVolta, espera, VERSAO } from './lib/envio.mjs';
import { abrirPfx, ErroCertificado, mesmaEmpresa } from './lib/certificado.mjs';
import { lerSegredo, gravarSegredo } from './lib/segredo.mjs';
import { umaVoltaSefaz, redeSefaz, estadoVazio, PADROES } from './lib/sefaz.mjs';
import { diagnostico, textoDiagnostico } from './lib/diagnostico.mjs';
import { atualizarSePreciso, desfazerAtualizacao, resumoDaAtualizacao, CODIGO_ATUALIZOU, SEGUNDOS_DE_PROVA } from './lib/atualizar.mjs';
import { fileURLToPath } from 'node:url';
import { pastasDoConfig, pastasNovas, descobrir, salvarDocumentos, textoFuros, confrontar, montarResumo, PASTA_BAIXADOS } from './lib/pastas.mjs';

// a prova do código novo (lib/atualizar.mjs): abre todos os módulos e diz a versão, antes de ler qualquer config.json
if (process.argv.includes('--versao')) { console.log(VERSAO); process.exit(0); }

const args = process.argv.slice(2);
const arquivo = path.resolve(args.find((a) => !a.startsWith('--') && /\.json$/i.test(a)) || 'config.json');
const pastaDoConfig = path.dirname(arquivo);
let cfg;
try { cfg = JSON.parse(fs.readFileSync(arquivo, 'utf8')); }
catch (e) { console.error(`Não consegui ler ${arquivo}: ${e.message}. Copie o config.exemplo.json para config.json (ou baixe o config.json no Jarvis) e preencha.`); process.exit(1); }

const LOG = path.join(pastaDoConfig, 'coletor.log');
function log(...m) {
  const linha = `${new Date().toISOString()} ${m.join(' ')}`;
  console.log(linha);
  try {
    if (fs.existsSync(LOG) && fs.statSync(LOG).size > 1024 * 1024) fs.renameSync(LOG, `${LOG}.1`); // guarda 1 MB e o anterior
    fs.appendFileSync(LOG, `${linha}\n`);
  } catch { /* sem disco para o log: segue */ }
}

// ── o MODO CONTADOR (2.7.0): as notas de saída das empresas de SC pela SEF-SC, com o e-CPF do contador (lib/modo_contador.mjs) ──
if (cfg.modo === 'contador') {
  const { ligarContador } = await import('./lib/modo_contador.mjs');
  await ligarContador({ cfg, arquivo, pastaDoConfig, args, log });
}

if (!/^https:\/\//.test(cfg.url || '')) { console.error('config.json: "url" precisa ser o endereço https da função reforma-coletor (aparece no Jarvis ao criar o coletor).'); process.exit(1); }
if (!/^jvc_[0-9a-f]{64}$/.test(cfg.token || '')) { console.error('config.json: "token" precisa ser o token do coletor (jvc_…), mostrado uma vez no Jarvis ao criar o coletor.'); process.exit(1); }
const computador = String(cfg.computador || os.hostname()).slice(0, 80);

// ── o modo SEFAZ (config.json › "sefaz") ──
const sefazCfg = cfg.sefaz && cfg.sefaz.ligado !== false ? cfg.sefaz : null;
const arqSegredo = path.resolve(pastaDoConfig, sefazCfg?.segredo || './segredo-sefaz.json');
const arqEstadoSefaz = path.resolve(pastaDoConfig, sefazCfg?.estado || './estado-sefaz.json');
const cadeia = sefazCfg?.cadeia ? fs.readFileSync(path.resolve(pastaDoConfig, sefazCfg.cadeia), 'utf8') : null;
let certAberto = null;
function certificado() {
  if (certAberto) return certAberto;
  const s = lerSegredo(arqSegredo);
  if (!s) throw new ErroCertificado('O certificado ainda não foi apontado: rode "node coletor.mjs --certificado".');
  if (!fs.existsSync(s.pfx)) throw new ErroCertificado(`O arquivo do certificado não está mais em ${s.pfx}: aponte de novo com "node coletor.mjs --certificado".`);
  certAberto = abrirPfx(fs.readFileSync(s.pfx), s.senha);
  return certAberto;
}
const abrirRede = (cert) => redeSefaz(cert, { ca: cadeia });
const lerEstadoSefaz = () => { try { return { ...estadoVazio(), ...JSON.parse(fs.readFileSync(arqEstadoSefaz, 'utf8')) }; } catch { return estadoVazio(); } };
const gravarEstadoSefaz = (e) => { const tmp = `${arqEstadoSefaz}.tmp`; fs.writeFileSync(tmp, JSON.stringify(e)); fs.renameSync(tmp, arqEstadoSefaz); };

/** O .pfx antigo (RC2) só abre com o provedor antigo do OpenSSL: religa o Node com ele (uma vez). */
function religarSePreciso() {
  if (!sefazCfg || process.execArgv.includes('--openssl-legacy-provider') || !fs.existsSync(arqSegredo)) return;
  try { certificado(); } catch (e) {
    if (!/RC2/.test(String(e?.message))) return;
    log('O certificado usa criptografia antiga (RC2): religando o Coletor com --openssl-legacy-provider.');
    const r = spawnSync(process.execPath, ['--openssl-legacy-provider', ...process.argv.slice(1)], { stdio: 'inherit' });
    process.exit(r.status ?? 1);
  }
}

async function enviar(corpo) {
  const r = await fetch(cfg.url, { method: 'POST', headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ computador, maquina: os.hostname().slice(0, 80), versao: VERSAO, ...corpo }), signal: AbortSignal.timeout(120000) });
  return { status: r.status, corpo: await r.json().catch(() => ({})) };
}

/** Pergunta no terminal (a senha sem aparecer na tela). */
function perguntar(texto, { oculto = false } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (oculto) rl._writeToOutput = (s) => { if (s.includes(texto)) rl.output.write(texto); };
    rl.question(texto, (r) => { rl.close(); if (oculto) process.stdout.write('\n'); resolve(r); });
  });
}

// ── comandos de uma vez ──
/** A senha mandada pelo instalador (instalar.ps1) na entrada padrão: nunca na linha de comando nem no ambiente. */
function lerEntrada() {
  return new Promise((resolve) => { let t = ''; process.stdin.setEncoding('utf8'); process.stdin.on('data', (c) => { t += c; }); process.stdin.on('end', () => resolve(t.replace(/\r?\n$/, ''))); });
}
const opcao = (nome) => args.find((a) => a.startsWith(`--${nome}=`))?.slice(nome.length + 3) ?? null;

if (args.includes('--certificado')) {
  // Sem perguntas (o instalador de um duplo clique): --pfx=<arquivo> --senha-stdin [--cnpj=<da empresa>].
  const semPerguntas = opcao('pfx') !== null;
  if (!semPerguntas) console.log('Aponte o certificado A1 (.pfx) da empresa. O caminho e a senha ficam SÓ neste computador, cifrados com a proteção do Windows (DPAPI); nada disso vai para o Jarvis.');
  const caminho = (semPerguntas ? opcao('pfx') : String(await perguntar('Caminho do arquivo .pfx (ex.: C:\\Certificados\\empresa.pfx): '))).trim().replace(/^"|"$/g, '');
  if (!caminho || !fs.existsSync(caminho)) { console.error(`Não achei o arquivo "${caminho}".`); process.exit(1); }
  const senha = semPerguntas ? (args.includes('--senha-stdin') ? await lerEntrada() : '') : await perguntar('Senha do certificado (não aparece na tela): ', { oculto: true });
  try {
    const c = abrirPfx(fs.readFileSync(caminho), senha);
    const cnpj = opcao('cnpj');
    if (cnpj && !mesmaEmpresa(c.documento, cnpj)) { console.error(`O certificado é de ${c.titular} (${c.documento || 'sem CNPJ'}), e a empresa do Coletor é ${cnpj}: escolha o certificado da empresa certa.`); process.exit(3); }
    if (Date.now() > c.validade.getTime()) { console.error(`O certificado de ${c.titular} venceu em ${c.validade.toLocaleDateString('pt-BR')}: use o certificado novo.`); process.exit(4); }
    const forma = gravarSegredo(arqSegredo, { pfx: path.resolve(caminho), senha });
    console.log(`Certificado de ${c.titular} (${c.documento || 'sem documento'}), válido até ${c.validade.toLocaleDateString('pt-BR')}. Guardado em ${arqSegredo} (${forma === 'dpapi' ? 'cifrado com a DPAPI do Windows' : 'arquivo só do seu usuário'}).`);
    if (!sefazCfg) console.log('Para ligar a busca na SEFAZ, ponha no config.json:  "sefaz": { "ligado": true }');
    process.exit(0);
  } catch (e) {
    if (/RC2/.test(String(e?.message)) && !process.execArgv.includes('--openssl-legacy-provider')) {
      console.log('O certificado usa criptografia antiga (RC2): tentando de novo com o provedor antigo do OpenSSL…');
      // sem perguntas, a senha já foi lida da entrada: vai de novo para o processo novo pela entrada dele
      const r = spawnSync(process.execPath, ['--openssl-legacy-provider', ...process.argv.slice(1)], semPerguntas ? { stdio: ['pipe', 'inherit', 'inherit'], input: senha } : { stdio: 'inherit' });
      process.exit(r.status ?? 1);
    }
    console.error(e?.message || e); process.exit(1);
  }
}

if (args.includes('--empresa')) {
  // Para o instalador: a empresa e o CNPJ pelo Jarvis (o certificado tem de ser do mesmo CNPJ-base), numa linha JSON.
  try {
    const r = await enviar({ acao: 'sefaz_estado' });
    if (r.status !== 200) { console.error(`O Jarvis respondeu ${r.status}: ${r.corpo?.error || 'erro'}`); process.exit(1); }
    console.log(JSON.stringify({ empresa: r.corpo?.empresa || '', cnpj: String(r.corpo?.sefaz?.cnpj || '').replace(/\D/g, '') }));
    process.exit(0);
  } catch (e) { console.error(`Sem conexão com o Jarvis: ${e.message}`); process.exit(1); }
}

const cnpjEmpresa = String(cfg.empresa?.cnpj || '').replace(/\D/g, '');
/** O CNPJ da empresa: o do config.json (o pacote baixado traz) ou o que o Jarvis diz. */
async function cnpjDaEmpresa() {
  if (cnpjEmpresa.length === 14) return cnpjEmpresa;
  try { const r = await enviar({ acao: 'sefaz_estado' }); return String(r.corpo?.sefaz?.cnpj || '').replace(/\D/g, ''); } catch { return ''; }
}

if (args.includes('--descobrir')) {
  const cnpj = await cnpjDaEmpresa();
  if (cnpj.length !== 14) { console.error('Não sei o CNPJ da empresa: confira o token com "node coletor.mjs --testar".'); process.exit(1); }
  // só as pastas novas: as que já estão no config.json (a reinstalação) ficam de fora da procura e da resposta
  const ligadas = pastasDoConfig(cfg, pastaDoConfig).map((p) => p.caminho);
  const todas = await descobrir(cnpj, { ignorar: [pastaDoConfig, ...ligadas] });
  const novas = new Set(pastasNovas(todas, ligadas));
  const achadas = todas.filter((a) => novas.has(a.caminho));
  console.log(JSON.stringify({ cnpj, ligadas, pastas: achadas.map((a) => ({ caminho: a.caminho, xml: a.xml, recente: a.recente ? new Date(a.recente).toISOString() : null })) }));
  process.exit(0);
}

if (args.includes('--testar')) {
  try {
    const r = await enviar({ acao: 'testar' });
    const ps = pastasDoConfig(cfg, pastaDoConfig);
    if (r.status === 200) log(`Tudo certo: coletor "${r.corpo.coletor}" da empresa ${r.corpo.empresa}.${ps.length ? ` Pasta(s): ${ps.map((p) => `${p.caminho}${p.existe ? '' : ' (NÃO EXISTE)'}`).join('; ')}` : ''}${sefazCfg ? ` SEFAZ: ${fs.existsSync(arqSegredo) ? 'certificado apontado' : 'falta apontar o certificado (node coletor.mjs --certificado)'}.` : ''}`);
    else log(`O Jarvis respondeu ${r.status}: ${r.corpo?.error || 'erro'}`);
    process.exit(r.status === 200 ? 0 : 1);
  } catch (e) { log(`Sem conexão com o Jarvis: ${e.message}`); process.exit(1); }
}

if (args.includes('--diagnostico')) {
  religarSePreciso();
  const estado = lerEstadoSefaz();
  const passos = await diagnostico({ enviar, certificado, abrirRede, estado });
  try { gravarEstadoSefaz(estado); } catch { /* ok */ }
  const texto = textoDiagnostico(passos);
  console.log(`Diagnóstico do Coletor Jarvis ${VERSAO} (${computador}):\n${texto}`);
  try { fs.appendFileSync(LOG, `${new Date().toISOString()} Diagnóstico:\n${texto}\n`); } catch { /* ok */ }
  process.exit(passos.some((p) => p.ok === false) ? 1 : 0);
}

// ── o modo PASTA (uma ou várias pastas) ──
// todas as pastas do config.json entram na volta (a desconectada, um disco de rede, volta sozinha e a ordem no estado não
// muda); a que não existe só fica vazia até voltar
let pastas = [];
const existentes = () => pastasDoConfig(cfg, pastaDoConfig).filter((x) => x.existe).map((x) => x.caminho);
function lerPastas({ avisar = true } = {}) {
  const todas = pastasDoConfig(cfg, pastaDoConfig);
  if (avisar) for (const p of todas.filter((x) => !x.existe)) log(`A pasta "${p.caminho}" do config.json não existe (ou está desconectada): fica de fora até voltar.`);
  pastas = todas.map((x) => x.caminho);
  return todas;
}
const configuradas = lerPastas();
const pastasAuto = cfg.pastas_auto === true;
if (configuradas.length && !configuradas.some((p) => p.existe) && !sefazCfg && !pastasAuto) { console.error(`config.json: nenhuma das pastas existe (${configuradas.map((p) => p.caminho).join('; ')}). Troque "pastas" pelas pastas onde ficam os XML (ou ligue a SEFAZ).`); process.exit(1); }
if (!configuradas.length && !sefazCfg && !pastasAuto) { console.error('config.json: ligue as pastas ("pastas": ["C:\\XML\\Entradas", "C:\\XML\\Saidas"]) ou a SEFAZ ("sefaz": { "ligado": true }).'); process.exit(1); }
religarSePreciso();
const estadoArq = path.resolve(pastaDoConfig, cfg.estado || './estado-coletor.json');
const minutos = intervalo(cfg.intervalo_min);
const minutosSefaz = intervalo(sefazCfg?.intervalo_min ?? PADROES.intervaloMin);

// o que já está nas pastas (chaves das notas, do estado) e o que o próprio Coletor gravou lá vindo da SEFAZ
let chavesNaPasta = new Set(Object.values(lerEstado(estadoArq).arquivos).flatMap((a) => a.chaves || []));
let furosAvisados = '';

/** Onde gravar o XML que veio da SEFAZ: "sefaz.salvar_em" (false desliga) ou "<primeira pasta>/Baixados da SEFAZ". */
function pastaDeBaixados() {
  if (sefazCfg?.salvar_em === false) return null;
  if (sefazCfg?.salvar_em) return path.resolve(pastaDoConfig, String(sefazCfg.salvar_em));
  const [primeira] = existentes();
  return primeira ? path.join(primeira, PASTA_BAIXADOS) : path.join(pastaDoConfig, PASTA_BAIXADOS);
}

/** Procura pastas novas da empresa neste computador e acrescenta no config.json ("pastas_auto": true). */
async function procurarPastasNovas() {
  const cnpj = await cnpjDaEmpresa();
  if (cnpj.length !== 14) return;
  const achadas = await descobrir(cnpj, { ignorar: [pastaDoConfig, ...pastas] });
  const novas = pastasNovas(achadas, pastas);
  if (!novas.length) return;
  cfg.pastas = [...pastasDoConfig(cfg, pastaDoConfig).map((p) => p.caminho), ...novas];
  delete cfg.pasta;
  try { fs.writeFileSync(arquivo, `${JSON.stringify(cfg, null, 2)}\n`); } catch (e) { log(`Achei pastas novas, mas não consegui gravar o config.json: ${e.message}`); }
  lerPastas({ avisar: false });
  log(`Pastas novas com XML da empresa, ligadas sozinhas: ${novas.join('; ')}.`);
}

/**
 * O confronto (de "confronto_horas" em "confronto_horas", padrão 6; 0 desliga): o que o Jarvis tem (da SEFAZ, do ADN, de
 * arquivo ou da API) e as pastas não têm vai para a pasta de baixados. "confronto_meses" (padrão 3) é o período.
 */
const horasConfronto = Number(cfg.confronto_horas ?? 6);
async function voltaConfronto({ agora = false } = {}) {
  const destino = pastaDeBaixados();
  if (!(horasConfronto > 0) || !destino || !existentes().length || parado) return;
  const est = lerEstadoSefaz();
  if (!agora && est.confronto_em && Date.now() - Date.parse(est.confronto_em) < horasConfronto * 3600_000) return;
  const r = await confrontar({ chavesNaPasta, destino, meses: Number(cfg.confronto_meses) || 3 }, { enviar });
  const depois = lerEstadoSefaz();
  depois.confronto_em = new Date().toISOString();
  depois.salvos = [...(depois.salvos || []), ...r.hashes].slice(-20000);
  try { gravarEstadoSefaz(depois); } catch (e) { log(`Confronto: não gravei o estado: ${e.message}`); }
  depois.confronto = { em: depois.confronto_em, gravados: r.gravados, faltam: r.faltam, so_resumo: r.soResumo, erro: r.parou || null };
  try { gravarEstadoSefaz(depois); } catch { /* ok */ }
  if (r.parou) { log(`Confronto com o Jarvis: ${r.parou}`); return; }
  const partes = [];
  if (r.gravados) partes.push(`${r.gravados} XML que estavam no Jarvis e faltavam nas pastas foram gravados em ${destino}`);
  if (r.faltam) partes.push(`ainda faltam ${r.faltam} (vêm na próxima volta)`);
  if (r.soResumo) partes.push(`${r.soResumo} NF-e de entrada a SEFAZ listou só com o resumo: o XML completo vem depois da ciência da operação (no Jarvis: Notas da SEFAZ, ou a ciência automática em Empresas e certificados › Captura)`);
  log(`Confronto das pastas com o Jarvis: ${partes.length ? partes.join('; ') : 'nada faltando'}.`);
}

/** Manda o resumo à tela do Jarvis quando mudou ou de hora em hora (o Jarvis antigo, sem a ação, só não mostra). */
let resumoEnviado = '', resumoEm = 0;
async function enviarResumo(furosLista) {
  const est = lerEstadoSefaz();
  const resumo = montarResumo({ pastas: pastasDoConfig(cfg, pastaDoConfig), chaves: chavesNaPasta, furos: furosLista, confronto: est.confronto || null, atualizacao: resumoDaAtualizacao(PASTA_DO_CODIGO) });
  const texto = JSON.stringify(resumo);
  if (texto === resumoEnviado && Date.now() - resumoEm < 3600_000) return;
  try {
    const r = await enviar({ acao: 'pasta_resumo', resumo });
    if (r.status === 200) { resumoEnviado = texto; resumoEm = Date.now(); }
  } catch { /* sem rede: vai na próxima volta */ }
}

let cnpjConhecido = cnpjEmpresa;
let falhas = 0, rodando = false, parado = false;
async function voltaPasta() {
  if (!pastas.length || rodando || parado) return;
  rodando = true;
  const estado = lerEstado(estadoArq);
  try {
    const r = await umaVolta({ pastas, computador, cnpj: cnpjConhecido, salvos: lerEstadoSefaz().salvos || [] }, estado, { enviar, log });
    gravarEstado(estadoArq, estado);
    if (r.chaves) chavesNaPasta = r.chaves;
    log(r.resumo);
    const f = r.furos?.length ? textoFuros(r.furos) : '';
    if (f && f !== furosAvisados) log(`Furos de numeração nas notas emitidas (a SEFAZ não devolve as notas de saída: confira no sistema de emissão se foram inutilizadas ou se o XML não foi salvo na pasta): ${f}.`);
    furosAvisados = f;
    if (!r.parou) { try { await voltaConfronto(); } catch (e) { log(`Confronto: ${e.message}`); } }
    if (!r.parou) await enviarResumo(r.furos || []);
    if (r.parou?.acao === 'parar') { parado = true; log('O coletor parou. Corrija o config.json e ligue de novo.'); if (!args.includes('--uma-vez')) process.exit(1); }
    else if (r.parou) { falhas++; const s = r.parou.segundos || espera(falhas); log(`Nova tentativa em ${s} s.`); setTimeout(() => { rodando = false; voltaPasta(); }, s * 1000); return; }
    else falhas = 0;
  } catch (e) { log(`Erro na volta: ${e.message}`); try { gravarEstado(estadoArq, estado); } catch { /* ok */ } }
  rodando = false;
}

let rodandoSefaz = false;
async function voltaSefaz() {
  if (!sefazCfg || rodandoSefaz || parado) return;
  rodandoSefaz = true;
  const estado = lerEstadoSefaz();
  try {
    const destino = pastaDeBaixados();
    const salvar = destino ? (docs) => {
      const s = salvarDocumentos(destino, docs, chavesNaPasta);
      estado.salvos = [...(estado.salvos || []), ...s.salvos.map((x) => x.hash)].slice(-20000);
      return s.salvos.length;
    } : null;
    const r = await umaVoltaSefaz({ computador, versao: VERSAO, max_consultas_hora: sefazCfg.max_consultas_hora }, estado, { enviar, certificado: () => { certAberto = null; return certificado(); }, abrirRede, log, salvar });
    log(r.resumo);
    if (r.parou?.acao === 'parar') { parado = true; log('O coletor parou (token). Corrija o config.json e ligue de novo.'); }
  } catch (e) { log(`SEFAZ: erro na volta: ${e.message}`); }
  // o confronto pode ter gravado o estado no meio desta volta: junta os XML gravados na pasta e a hora dele
  const atual = lerEstadoSefaz();
  estado.salvos = [...new Set([...(atual.salvos || []), ...(estado.salvos || [])])].slice(-20000);
  if (atual.confronto_em && !(estado.confronto_em >= atual.confronto_em)) estado.confronto_em = atual.confronto_em;
  try { gravarEstadoSefaz(estado); } catch (e) { log(`SEFAZ: não gravei o estado: ${e.message}`); }
  rodandoSefaz = false;
}

// ── a atualização automática (2.6.0) ──
const PASTA_DO_CODIGO = path.dirname(fileURLToPath(import.meta.url));
const siteColetor = cfg.atualizar === false ? '' : String(cfg.site || '');
const horasAtualizar = Math.max(1, Number(cfg.atualizar_horas) || 6);
let atualizando = false;
/** Olha o site; com versão nova, troca e religa com o código novo. */
async function voltaAtualizacao() {
  if (!siteColetor || atualizando || args.includes('--uma-vez')) return;
  atualizando = true;
  try {
    const r = await atualizarSePreciso({ pasta: PASTA_DO_CODIGO, site: siteColetor, versaoAtual: VERSAO }, { log });
    if (r.aplicada) religarAtualizado(r);
  } catch (e) { log(`Atualização: ${e.message}`); }
  atualizando = false;
}
/** Religa com o código novo: o processo filho já supervisionado sai com o código combinado; senão, este passa a supervisionar. */
function religarAtualizado(r) {
  log(`Coletor atualizado sozinho de ${r.de} para ${r.versao}: religando com a versão nova.`);
  if (process.env.COLETOR_SUPERVISIONADO === '1') process.exit(CODIGO_ATUALIZOU);
  for (;;) {
    const inicio = Date.now();
    const filho = spawnSync(process.execPath, [...process.execArgv, ...process.argv.slice(1)], { stdio: 'inherit', env: { ...process.env, COLETOR_SUPERVISIONADO: '1' } });
    if (filho.status === CODIGO_ATUALIZOU) continue; // atualizou de novo: religa com o mais novo
    if (filho.status !== 0 && Date.now() - inicio < SEGUNDOS_DE_PROVA * 1000 && desfazerAtualizacao(PASTA_DO_CODIGO, { log })) continue;
    process.exit(filho.status ?? 1);
  }
}

log(`Coletor Jarvis ${VERSAO} ligado (${computador}):${pastas.length ? ` ${pastas.length > 1 ? `pastas ${pastas.join('; ')}` : `pasta ${pastas[0]}`}, de ${minutos} em ${minutos} minuto(s);` : ''}${pastasAuto ? ' procura pastas novas da empresa uma vez por dia;' : ''}${sefazCfg ? ` SEFAZ de ${minutosSefaz} em ${minutosSefaz} minuto(s) (a espera da SEFAZ e a frequência da empresa no Jarvis valem).` : ''}`);
// o config.json antigo não traz o CNPJ (os furos de numeração precisam dele): pergunta ao Jarvis uma vez
if (cnpjConhecido.length !== 14 && (pastas.length || pastasAuto)) cnpjConhecido = await cnpjDaEmpresa();
if (pastasAuto && !args.includes('--uma-vez')) { try { await procurarPastasNovas(); } catch (e) { log(`Procurar pastas: ${e.message}`); } }
await voltaPasta();
await voltaSefaz();
if (args.includes('--uma-vez')) process.exit(parado ? 1 : 0);
if (pastas.length || pastasAuto) setInterval(() => { voltaPasta(); }, minutos * 60000);
if (pastasAuto) setInterval(() => { procurarPastasNovas().catch((e) => log(`Procurar pastas: ${e.message}`)); }, 24 * 3600_000);
if (sefazCfg) setInterval(() => { voltaSefaz(); }, minutosSefaz * 60000);
// a primeira olhada 2 minutos depois de ligar ("atualizar_espera_s"); depois de "atualizar_horas" em "atualizar_horas" (padrão 6), com um sorteio
// de até 30 minutos para os coletores não irem ao site todos juntos
if (siteColetor) {
  setTimeout(() => { voltaAtualizacao(); }, Math.max(1, Number(cfg.atualizar_espera_s) || 120) * 1000);
  setInterval(() => { setTimeout(() => { voltaAtualizacao(); }, Math.floor(Math.random() * 30 * 60000)); }, horasAtualizar * 3600_000);
}
