// © 2026 GK Soluções Empresariais LTDA (CNPJ 60.180.675/0001-91) · Todos os direitos reservados. Veja LICENSE e AUTORIA.md.
// Coletor Jarvis › o programa no MODO CONTADOR (config.json › "modo": "contador", desde a 2.7.0): o coletor.mjs passa para
// cá logo depois de ler o config.json. Os comandos são os mesmos do modo da empresa, para o instalador (instalar.ps1):
//   node coletor.mjs [config.json]                  liga (uma volta agora e depois de 5 em 5 minutos)
//   node coletor.mjs --uma-vez                      uma volta e sai
//   node coletor.mjs --testar                       confere o token
//   node coletor.mjs --contador                     o contador (nome e CPF) e as empresas pelo Jarvis, numa linha JSON
//   node coletor.mjs --certificado [--pfx=<arquivo> --senha-stdin --cpf=<CPF>]  aponta o e-CPF (fica só aqui, cifrado)
//   node coletor.mjs --diagnostico                  o token, o certificado (o CPF do contador) e a conexão com a SEF-SC
// O certificado fica no mesmo segredo-sefaz.json do modo da empresa (DPAPI do Windows; lib/segredo.mjs). A atualização
// automática (lib/atualizar.mjs) vale igual.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { VERSAO } from './envio.mjs';
import { abrirPfx, ErroCertificado } from './certificado.mjs';
import { lerSegredo, gravarSegredo } from './segredo.mjs';
import { redeSefaz } from './sefaz.mjs';
import { testarTls, textoDiagnostico } from './diagnostico.mjs';
import { intervalo } from './varredura.mjs';
import { atualizarSePreciso, desfazerAtualizacao, CODIGO_ATUALIZOU, SEGUNDOS_DE_PROVA } from './atualizar.mjs';
import * as SC from './sefaz_sc.mjs';
import { TOKEN, PADROES, umaVoltaContador, cpfDoCertificado, resumoCertificado, explicarFalhaSefsc } from './contador.mjs';

const PASTA_DO_CODIGO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const so = (v) => String(v ?? '').replace(/\D/g, '');
const mascarar = (cpf) => { const d = so(cpf); return d.length === 11 ? `${d.slice(0, 3)}.***.***-${d.slice(9)}` : d; };

/**
 * O diagnóstico do modo contador: [{ nome, ok, mensagem }]. dep: { enviar, certificado(), testarTls(url) }.
 * Não consulta a SEF-SC de verdade (a consulta gasta a vez da empresa: quem consulta é a volta).
 */
export async function diagnosticoContador(dep) {
  const passos = [];
  let estado = null;
  try {
    const r = await dep.enviar({ acao: 'coletor_estado' });
    if (r.status === 200) { estado = r.corpo || {}; passos.push({ nome: 'Token do Coletor do contador', ok: true, mensagem: `aceito ("${estado.coletor}"; ${Number(estado.empresas) || 0} empresa(s) de SC na conta).` }); }
    else passos.push({ nome: 'Token do Coletor do contador', ok: false, mensagem: `o Jarvis respondeu ${r.status}: ${r.corpo?.error || 'erro'}. Baixe o Coletor do contador de novo no Jarvis Reforma.` });
  } catch (e) { passos.push({ nome: 'Token do Coletor do contador', ok: false, mensagem: `sem conexão com o Jarvis (${e?.message || e}).` }); }
  let cert = null;
  try { cert = dep.certificado(); } catch (e) { passos.push({ nome: 'Certificado do contador', ok: false, mensagem: String(e?.message || e) }); }
  if (cert) {
    const venceu = cert.validade.getTime() < Date.now();
    const cpf = cpfDoCertificado(cert);
    const doContador = estado?.contador?.cpf ? so(estado.contador.cpf) === cpf : null;
    const ok = !venceu && !!cpf && doContador !== false;
    passos.push({ nome: 'Certificado do contador', ok, mensagem: venceu ? `${cert.titular}: venceu em ${cert.validade.toLocaleDateString('pt-BR')}.`
      : !cpf ? `${cert.titular}: não é um e-CPF (a SEF-SC atende o contabilista pelo CPF dele).`
      : doContador === false ? `${cert.titular} (CPF ${mascarar(cpf)}) não é o contador responsável cadastrado no Jarvis (${estado.contador.nome}, CPF ${mascarar(estado.contador.cpf)}).`
      : `${cert.titular} (CPF ${mascarar(cpf)}), válido até ${cert.validade.toLocaleDateString('pt-BR')}.` });
  }
  for (const a of estado?.avisos || []) passos.push({ nome: 'Aviso do Jarvis', ok: null, mensagem: a });
  try {
    const t = await dep.testarTls(SC.ENDERECO);
    passos.push({ nome: 'Conexão com a SEF-SC', ok: true, mensagem: `${t.protocolo} com o servidor da SEF-SC (certificado de ${t.emissor || 'AC conhecida'}).` });
  } catch (e) { passos.push({ nome: 'Conexão com a SEF-SC', ok: false, mensagem: explicarFalhaSefsc(e) }); }
  return passos;
}

/** Pergunta no terminal (a senha sem aparecer na tela). */
function perguntar(texto, { oculto = false } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (oculto) rl._writeToOutput = (s) => { if (s.includes(texto)) rl.output.write(texto); };
    rl.question(texto, (r) => { rl.close(); if (oculto) process.stdout.write('\n'); resolve(r); });
  });
}
function lerEntrada() {
  return new Promise((resolve) => { let t = ''; process.stdin.setEncoding('utf8'); process.stdin.on('data', (c) => { t += c; }); process.stdin.on('end', () => resolve(t.replace(/\r?\n$/, ''))); });
}

/** O programa inteiro do modo contador. Não volta: sai (os comandos) ou fica ligado (a volta de N em N minutos). */
export async function ligarContador({ cfg, arquivo, pastaDoConfig, args, log }) {
  if (!/^https:\/\//.test(cfg.url || '')) { console.error('config.json: "url" precisa ser o endereço https da função reforma-sefsc (vem no pacote baixado no Jarvis).'); process.exit(1); }
  if (!TOKEN.test(cfg.token || '')) { console.error('config.json: "token" precisa ser o token do Coletor do contador (jvs_…), que vem no pacote baixado no Jarvis Reforma › Parâmetros › Certificado do contador.'); process.exit(1); }
  const computador = String(cfg.computador || os.hostname()).slice(0, 80);
  const opcao = (nome) => args.find((a) => a.startsWith(`--${nome}=`))?.slice(nome.length + 3) ?? null;
  const arqSegredo = path.resolve(pastaDoConfig, cfg.segredo || './segredo-sefaz.json');
  const cadeia = cfg.cadeia ? fs.readFileSync(path.resolve(pastaDoConfig, cfg.cadeia), 'utf8') : null;
  const cpfContador = so(cfg.contador?.cpf);

  const enviar = async (corpo) => {
    const r = await fetch(cfg.url, { method: 'POST', headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ computador, maquina: os.hostname().slice(0, 80), versao: VERSAO, ...corpo }), signal: AbortSignal.timeout(120000) });
    return { status: r.status, corpo: await r.json().catch(() => ({})) };
  };
  const certificado = () => {
    const s = lerSegredo(arqSegredo);
    if (!s) throw new ErroCertificado('O e-CPF do contador ainda não foi apontado: rode o instalador de novo (ou "node coletor.mjs --certificado").');
    if (!fs.existsSync(s.pfx)) throw new ErroCertificado(`O arquivo do certificado não está mais em ${s.pfx}: rode o instalador de novo.`);
    return abrirPfx(fs.readFileSync(s.pfx), s.senha);
  };
  const religarComLegado = (entrada = null) => {
    const r = spawnSync(process.execPath, ['--openssl-legacy-provider', ...process.argv.slice(1)], entrada == null ? { stdio: 'inherit' } : { stdio: ['pipe', 'inherit', 'inherit'], input: entrada });
    process.exit(r.status ?? 1);
  };

  if (args.includes('--certificado')) {
    const semPerguntas = opcao('pfx') !== null;
    if (!semPerguntas) console.log('Aponte o certificado A1 (e-CPF) do contador, .pfx. O caminho e a senha ficam SÓ neste computador, cifrados pelo Windows (DPAPI); nada disso vai para o Jarvis.');
    const caminho = (semPerguntas ? opcao('pfx') : String(await perguntar('Caminho do arquivo .pfx: '))).trim().replace(/^"|"$/g, '');
    if (!caminho || !fs.existsSync(caminho)) { console.error(`Não achei o arquivo "${caminho}".`); process.exit(1); }
    const senha = semPerguntas ? (args.includes('--senha-stdin') ? await lerEntrada() : '') : await perguntar('Senha do certificado (não aparece na tela): ', { oculto: true });
    try {
      const c = abrirPfx(fs.readFileSync(caminho), senha);
      const cpf = cpfDoCertificado(c);
      const esperado = so(opcao('cpf')) || cpfContador;
      if (!cpf) { console.error(`O certificado de ${c.titular} não é um e-CPF: a SEF-SC atende o contabilista pelo CPF dele. Escolha o e-CPF do contador.`); process.exit(3); }
      if (esperado.length === 11 && cpf !== esperado) { console.error(`O certificado é de ${c.titular} (CPF ${mascarar(cpf)}), e o contador responsável cadastrado no Jarvis é o CPF ${mascarar(esperado)}: escolha o e-CPF do contador.`); process.exit(3); }
      if (Date.now() > c.validade.getTime()) { console.error(`O certificado de ${c.titular} venceu em ${c.validade.toLocaleDateString('pt-BR')}: use o novo.`); process.exit(4); }
      const forma = gravarSegredo(arqSegredo, { pfx: path.resolve(caminho), senha });
      console.log(`Certificado de ${c.titular} (CPF ${mascarar(cpf)}), válido até ${c.validade.toLocaleDateString('pt-BR')}. Guardado em ${arqSegredo} (${forma === 'dpapi' ? 'cifrado com a DPAPI do Windows' : 'arquivo só do seu usuário'}).`);
      process.exit(0);
    } catch (e) {
      if (/RC2/.test(String(e?.message)) && !process.execArgv.includes('--openssl-legacy-provider')) { console.log('O certificado usa criptografia antiga (RC2): tentando de novo com o provedor antigo do OpenSSL…'); religarComLegado(semPerguntas ? senha : null); }
      console.error(e?.message || e); process.exit(1);
    }
  }

  // o .pfx antigo (RC2) só abre com o provedor antigo do OpenSSL: religa uma vez
  if (fs.existsSync(arqSegredo) && !process.execArgv.includes('--openssl-legacy-provider')) {
    try { certificado(); } catch (e) { if (/RC2/.test(String(e?.message))) { log('O certificado usa criptografia antiga (RC2): religando o Coletor com --openssl-legacy-provider.'); religarComLegado(); } }
  }
  const certParaJarvis = () => { try { return resumoCertificado(certificado()); } catch { return null; } };

  if (args.includes('--contador') || args.includes('--testar')) {
    try {
      const r = await enviar({ acao: 'coletor_estado', certificado: certParaJarvis() });
      if (r.status !== 200) { console.error(`O Jarvis respondeu ${r.status}: ${r.corpo?.error || 'erro'}`); process.exit(1); }
      if (args.includes('--contador')) console.log(JSON.stringify({ coletor: r.corpo.coletor || '', contador: r.corpo.contador || null, empresas: Number(r.corpo.empresas) || 0, conta: r.corpo.conta_tipo || '' }));
      else log(`Tudo certo: Coletor do contador "${r.corpo.coletor}" (${Number(r.corpo.empresas) || 0} empresa(s) de SC). ${fs.existsSync(arqSegredo) ? 'Certificado apontado.' : 'Falta apontar o e-CPF do contador.'}${(r.corpo.avisos || []).map((a) => ` ${a}`).join('')}`);
      process.exit(0);
    } catch (e) { console.error(`Sem conexão com o Jarvis: ${e.message}`); process.exit(1); }
  }

  if (args.includes('--diagnostico')) {
    const passos = await diagnosticoContador({ enviar: (c) => enviar({ ...c, certificado: certParaJarvis() }), certificado, testarTls });
    const texto = textoDiagnostico(passos);
    console.log(`Diagnóstico do Coletor do contador ${VERSAO} (${computador}):\n${texto}`);
    log(`Diagnóstico:\n${texto}`);
    process.exit(passos.some((p) => p.ok === false) ? 1 : 0);
  }

  // ── a volta ──
  const minutos = intervalo(cfg.intervalo_min ?? PADROES.intervaloMin);
  let rodando = false, parado = false, estadoEm = 0;
  const volta = async () => {
    if (rodando || parado) return;
    rodando = true;
    try {
      // o certificado em uso vai para a tela do Jarvis ao ligar e de 6 em 6 horas
      if (Date.now() - estadoEm > 6 * 3600_000) {
        const e = await enviar({ acao: 'coletor_estado', certificado: certParaJarvis() }).catch(() => null);
        if (e?.status === 200) { estadoEm = Date.now(); for (const a of e.corpo?.avisos || []) log(`Aviso do Jarvis: ${a}`); }
      }
      const r = await umaVoltaContador({ enviar, certificado, abrirRede: (c) => redeSefaz(c, { ca: cadeia }), log });
      log(r.resumo);
      if (r.parou?.acao === 'parar') { parado = true; log('O Coletor do contador parou (o Jarvis recusou o token). Baixe o pacote de novo no Jarvis Reforma › Parâmetros › Certificado do contador.'); }
    } catch (e) { log(`SEF-SC: erro na volta: ${e?.message || e}`); }
    rodando = false;
  };

  // a atualização automática (a mesma do modo da empresa)
  const site = cfg.atualizar === false ? '' : String(cfg.site || '');
  let atualizando = false;
  const voltaAtualizacao = async () => {
    if (!site || atualizando || args.includes('--uma-vez')) return;
    atualizando = true;
    try {
      const r = await atualizarSePreciso({ pasta: PASTA_DO_CODIGO, site, versaoAtual: VERSAO }, { log });
      if (r.aplicada) {
        log(`Coletor atualizado sozinho de ${r.de} para ${r.versao}: religando com a versão nova.`);
        if (process.env.COLETOR_SUPERVISIONADO === '1') process.exit(CODIGO_ATUALIZOU);
        for (;;) {
          const inicio = Date.now();
          const filho = spawnSync(process.execPath, [...process.execArgv, ...process.argv.slice(1)], { stdio: 'inherit', env: { ...process.env, COLETOR_SUPERVISIONADO: '1' } });
          if (filho.status === CODIGO_ATUALIZOU) continue;
          if (filho.status !== 0 && Date.now() - inicio < SEGUNDOS_DE_PROVA * 1000 && desfazerAtualizacao(PASTA_DO_CODIGO, { log })) continue;
          process.exit(filho.status ?? 1);
        }
      }
    } catch (e) { log(`Atualização: ${e.message}`); }
    atualizando = false;
  };

  log(`Coletor Jarvis ${VERSAO} ligado no MODO CONTADOR (${computador}): notas de saída das empresas de SC pela SEF-SC, de ${minutos} em ${minutos} minuto(s) (a espera de 12 horas da SEF-SC vale por empresa). Config: ${arquivo}`);
  await volta();
  if (args.includes('--uma-vez')) process.exit(parado ? 1 : 0);
  setInterval(() => { volta(); }, minutos * 60000);
  if (site) {
    setTimeout(() => { voltaAtualizacao(); }, Math.max(1, Number(cfg.atualizar_espera_s) || 120) * 1000);
    setInterval(() => { setTimeout(() => { voltaAtualizacao(); }, Math.floor(Math.random() * 30 * 60000)); }, Math.max(1, Number(cfg.atualizar_horas) || 6) * 3600_000);
  }
  await new Promise(() => {}); // fica ligado (os intervalos seguram o processo)
}
