// © 2026 GK Soluções Empresariais LTDA (CNPJ 60.180.675/0001-91) · Todos os direitos reservados. Veja LICENSE e AUTORIA.md.
// Coletor Jarvis › a atualização automática (desde a 2.6.0, pedido do dono em 14/12/2026: "faz a atualização automática
// do Coletor"). O Coletor olha, de tempos em tempos, o manifesto.json do site de onde o pacote veio (config.json › "site",
// o mesmo /coletor/ que o Jarvis Reforma usa para montar o pacote: ops/coletor-xml/pacote.mjs). Versão mais nova:
//   1. baixa cada arquivo para .atualizacao/ e confere o tamanho e o SHA-256 do manifesto (lista fechada de nomes: nada de
//      config.json, segredo, estado, .pfx ou log; nada fora da pasta);
//   2. roda "node .atualizacao/coletor.mjs --versao": o código novo tem de abrir e dizer a versão do manifesto;
//   3. guarda os arquivos de agora em .anterior/ e troca;
//   4. o coletor.mjs religa com o código novo (supervisionar) e, se ele cair nos primeiros 2 minutos, volta o .anterior/ e
//      não tenta mais aquela versão (atualizacao.json › recusadas).
// Nunca volta para uma versão mais velha. "atualizar": false no config.json desliga. A cópia de desenvolvimento (a pasta do
// repositório, que tem o pacote.mjs) não se atualiza. Testado em testes/coletor_atualizar.test.mjs (sem rede: o site de
// mentira).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

export const PASTA_NOVA = '.atualizacao';
export const PASTA_ANTERIOR = '.anterior';
export const ARQ_SITUACAO = 'atualizacao.json';
/** O código de saída do processo filho que acabou de se atualizar: o processo de cima religa com o código novo. */
export const CODIGO_ATUALIZOU = 75;
/** Os primeiros segundos do código novo: se ele cair antes disso, a atualização é desfeita. */
export const SEGUNDOS_DE_PROVA = 120;
const LIMITES = Object.freeze({ arquivos: 100, porArquivo: 5 * 1024 * 1024, total: 20 * 1024 * 1024 });

/** "2.10.1" > "2.9.9": -1, 0 ou 1 (o que não é versão vale 0.0.0). */
export function compararVersoes(a, b) {
  const p = (v) => (/^\d+\.\d+\.\d+$/.test(String(v || '')) ? String(v).split('.').map(Number) : [0, 0, 0]);
  const x = p(a), y = p(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}

/** Os nomes que podem chegar pelo manifesto: os arquivos da raiz do Coletor e lib/*.mjs. Nunca os da empresa. */
const NUNCA = /^(config\.json|segredo-sefaz\.json|estado-[\w-]*\.json|atualizacao\.json|.*\.pfx|.*\.p12|.*\.log(\.\d+)?)$/i;
export function caminhoSeguro(c) {
  const s = String(c ?? '');
  if (!s || s.length > 120 || s.includes('..') || s.includes('\\') || s.startsWith('/') || /[\u0000-\u001f:*?"<>|]/.test(s)) return false;
  if (!/^(?:[A-Za-z0-9][A-Za-z0-9 ._-]*|lib\/[a-z0-9_]+\.mjs)$/.test(s)) return false;
  return !NUNCA.test(path.posix.basename(s));
}

/** O endereço do site (a pasta /coletor/), só https (http só para 127.0.0.1/localhost, os testes). '' quando não serve. */
export function enderecoDoSite(site) {
  try {
    const u = new URL(String(site || ''));
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && /^(127\.0\.0\.1|localhost)$/.test(u.hostname))) return '';
    if (u.username || u.password) return '';
    return u.href.replace(/\/?$/, '/');
  } catch { return ''; }
}

/** Confere o manifesto (o formato do pacote.mjs). → o manifesto limpo ou um erro. */
export function validarManifesto(m) {
  if (!m || m.produto !== 'Coletor Jarvis') throw new Error('o manifesto não é do Coletor Jarvis');
  if (!/^\d+\.\d+\.\d+$/.test(String(m.versao || ''))) throw new Error('o manifesto não traz a versão');
  const lista = Array.isArray(m.arquivos) ? m.arquivos.filter((a) => !a?.raiz) : [];
  if (!lista.length || lista.length > LIMITES.arquivos) throw new Error('o manifesto não traz a lista dos arquivos');
  let total = 0;
  const vistos = new Set();
  const arquivos = lista.map((a) => {
    if (!caminhoSeguro(a.caminho)) throw new Error(`nome de arquivo não aceito no manifesto: ${String(a.caminho).slice(0, 80)}`);
    if (vistos.has(a.caminho.toLowerCase())) throw new Error(`arquivo repetido no manifesto: ${a.caminho}`);
    vistos.add(a.caminho.toLowerCase());
    if (!/^[0-9a-f]{64}$/.test(String(a.sha256 || ''))) throw new Error(`o manifesto não traz o SHA-256 de ${a.caminho}`);
    const t = Number(a.tamanho);
    if (!Number.isInteger(t) || t < 0 || t > LIMITES.porArquivo) throw new Error(`tamanho fora do esperado em ${a.caminho}`);
    total += t;
    return { caminho: a.caminho, tamanho: t, sha256: a.sha256 };
  });
  if (total > LIMITES.total) throw new Error('o pacote passou do tamanho esperado');
  if (!arquivos.some((a) => a.caminho === 'coletor.mjs')) throw new Error('o manifesto não traz o coletor.mjs');
  return { versao: m.versao, arquivos };
}

/** A situação guardada (atualizacao.json): { versao, de, em, erro, erro_em, recusadas: [] }. */
export function lerSituacao(pasta) {
  try { const s = JSON.parse(fs.readFileSync(path.join(pasta, ARQ_SITUACAO), 'utf8')); return { recusadas: [], ...s }; } catch { return { recusadas: [] }; }
}
export function gravarSituacao(pasta, s) {
  const arq = path.join(pasta, ARQ_SITUACAO), tmp = `${arq}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(s, null, 2)}\n`);
  fs.renameSync(tmp, arq);
}

/** A pasta do repositório (tem o pacote.mjs) não se atualiza: lá quem muda o código é o git. */
export const ehCopiaDeDesenvolvimento = (pasta) => fs.existsSync(path.join(pasta, 'pacote.mjs'));

const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');

/**
 * Olha o site e, se houver versão mais nova, baixa, confere, prova e troca. → { aplicada: false, motivo } ou
 * { aplicada: true, de, versao }. dep: { buscar (fetch), node (o executável), log, agora }.
 */
export async function atualizarSePreciso({ pasta, site, versaoAtual }, { buscar = globalThis.fetch, node = process.execPath, log = () => {}, agora = () => new Date() } = {}) {
  const base = enderecoDoSite(site);
  if (!base) return { aplicada: false, motivo: 'sem_site' };
  if (ehCopiaDeDesenvolvimento(pasta)) return { aplicada: false, motivo: 'desenvolvimento' };
  const situacao = lerSituacao(pasta);
  const pedir = async (u) => {
    const r = await buscar(u, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error(`o site respondeu ${r.status} em ${u.slice(base.length) || 'manifesto.json'}`);
    return r;
  };
  let manifesto;
  try { manifesto = validarManifesto(await (await pedir(`${base}manifesto.json`)).json()); }
  catch (e) { throw new Error(`não consegui ler a versão publicada: ${e.message}`); }
  if (compararVersoes(manifesto.versao, versaoAtual) <= 0) return { aplicada: false, motivo: 'em_dia', publicada: manifesto.versao };
  if ((situacao.recusadas || []).includes(manifesto.versao)) return { aplicada: false, motivo: 'recusada', publicada: manifesto.versao };

  const nova = path.join(pasta, PASTA_NOVA);
  const falhou = (msg) => {
    fs.rmSync(nova, { recursive: true, force: true });
    gravarSituacao(pasta, { ...situacao, erro: msg, erro_em: agora().toISOString(), erro_versao: manifesto.versao });
    return new Error(msg);
  };
  fs.rmSync(nova, { recursive: true, force: true });
  log(`Atualização: a versão ${manifesto.versao} está publicada (esta é a ${versaoAtual}); baixando ${manifesto.arquivos.length} arquivo(s).`);
  // 1. baixa e confere cada arquivo
  for (const a of manifesto.arquivos) {
    let d;
    try { d = Buffer.from(await (await pedir(`${base}${a.caminho.split('/').map(encodeURIComponent).join('/')}?v=${a.sha256.slice(0, 12)}`)).arrayBuffer()); }
    catch (e) { throw falhou(`não consegui baixar ${a.caminho}: ${e.message}`); }
    if (d.length !== a.tamanho || sha256(d) !== a.sha256) throw falhou(`${a.caminho} veio diferente do publicado (o SHA-256 não confere): nada foi trocado`);
    const para = path.join(nova, ...a.caminho.split('/'));
    fs.mkdirSync(path.dirname(para), { recursive: true });
    fs.writeFileSync(para, d);
  }
  // 2. o código novo tem de abrir e dizer a versão do manifesto
  const prova = spawnSync(node, [path.join(nova, 'coletor.mjs'), '--versao'], { encoding: 'utf8', timeout: 60000, cwd: nova });
  const disse = String(prova.stdout || '').trim().split(/\r?\n/).pop();
  if (prova.status !== 0 || disse !== manifesto.versao) throw falhou(`o código novo não abriu neste computador (${String(prova.stderr || disse || prova.error?.message || 'sem resposta').trim().slice(0, 200)}): nada foi trocado`);
  // 3. guarda os de agora e troca
  const anterior = path.join(pasta, PASTA_ANTERIOR);
  fs.rmSync(anterior, { recursive: true, force: true });
  const trocados = [];
  try {
    for (const a of manifesto.arquivos) {
      const atual = path.join(pasta, ...a.caminho.split('/'));
      if (fs.existsSync(atual)) { const g = path.join(anterior, ...a.caminho.split('/')); fs.mkdirSync(path.dirname(g), { recursive: true }); fs.copyFileSync(atual, g); }
      else trocados.push({ caminho: a.caminho, novo: true });
    }
    fs.writeFileSync(path.join(anterior, 'versao.txt'), `${versaoAtual}\n`);
    for (const a of manifesto.arquivos) {
      const para = path.join(pasta, ...a.caminho.split('/'));
      fs.mkdirSync(path.dirname(para), { recursive: true });
      fs.copyFileSync(path.join(nova, ...a.caminho.split('/')), para);
      trocados.push({ caminho: a.caminho });
    }
  } catch (e) {
    // no meio da troca (disco cheio, arquivo preso): volta o que já tinha trocado
    restaurar(pasta, trocados.filter((t) => t.novo).map((t) => t.caminho));
    throw falhou(`não consegui trocar os arquivos (${e.message}): a versão ${versaoAtual} continua`);
  }
  fs.rmSync(nova, { recursive: true, force: true });
  const novos = manifesto.arquivos.filter((a) => !fs.existsSync(path.join(anterior, ...a.caminho.split('/')))).map((a) => a.caminho);
  gravarSituacao(pasta, { versao: manifesto.versao, de: versaoAtual, em: agora().toISOString(), novos, recusadas: situacao.recusadas || [] });
  return { aplicada: true, de: versaoAtual, versao: manifesto.versao };
}

/** Põe de volta o que está em .anterior/ e apaga os arquivos que a atualização trouxe e não existiam antes. */
function restaurar(pasta, novos = []) {
  const anterior = path.join(pasta, PASTA_ANTERIOR);
  const andar = (dir, rel = '') => {
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      const r = rel ? `${rel}/${d.name}` : d.name;
      if (d.isDirectory()) andar(path.join(dir, d.name), r);
      else if (r !== 'versao.txt' && caminhoSeguro(r)) fs.copyFileSync(path.join(dir, d.name), path.join(pasta, ...r.split('/')));
    }
  };
  if (fs.existsSync(anterior)) andar(anterior);
  for (const c of novos) if (caminhoSeguro(c)) fs.rmSync(path.join(pasta, ...c.split('/')), { force: true });
}

/**
 * Desfaz a última atualização (o código novo caiu logo ao ligar): volta o .anterior/ e não tenta mais aquela versão.
 * → true quando desfez.
 */
export function desfazerAtualizacao(pasta, { log = () => {}, agora = () => new Date() } = {}) {
  const anterior = path.join(pasta, PASTA_ANTERIOR);
  const s = lerSituacao(pasta);
  if (!fs.existsSync(path.join(anterior, 'versao.txt')) || !s.versao || s.desfeita) return false;
  const voltou = fs.readFileSync(path.join(anterior, 'versao.txt'), 'utf8').trim();
  restaurar(pasta, s.novos || []);
  fs.rmSync(anterior, { recursive: true, force: true });
  gravarSituacao(pasta, { ...s, desfeita: true, versao: voltou, erro: `a versão ${s.versao} não ficou de pé neste computador e foi desfeita (voltou a ${voltou})`, erro_em: agora().toISOString(), erro_versao: s.versao, recusadas: [...new Set([...(s.recusadas || []), s.versao])] });
  log(`Atualização desfeita: a versão ${s.versao} caiu logo ao ligar; voltou a ${voltou} e ela não será tentada de novo.`);
  return true;
}

/** O que vai para a tela do Jarvis (o resumo): { versao, de, em } da última troca e o último erro, ou null. */
export function resumoDaAtualizacao(pasta) {
  const s = lerSituacao(pasta);
  const out = {};
  if (s.em && s.de && s.versao && !s.desfeita) Object.assign(out, { versao: String(s.versao), de: String(s.de), em: String(s.em) });
  if (s.erro) Object.assign(out, { erro: String(s.erro).slice(0, 300), erro_em: s.erro_em ? String(s.erro_em) : null });
  return Object.keys(out).length ? out : null;
}
