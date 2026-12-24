// © 2026 GK Soluções Empresariais LTDA (CNPJ 60.180.675/0001-91) · Todos os direitos reservados. Veja LICENSE e AUTORIA.md.
// Coletor Jarvis 2.5.0 › várias pastas e o Coletor mais automático (pedido do dono em 14/12/2026: "buscar as entradas de
// uma pasta e as saídas de outra, e as de serviço continuar do portal" e "se não tiver na pasta, confrontar com a SEFAZ e
// baixar"). Sem rede (testes/coletor_pastas.test.mjs):
//   • pastasDoConfig: "pastas" (lista) e o "pasta" antigo, sem repetir e sem a subpasta de outra pasta da lista;
//   • chavesDoXml / indice: a chave de cada nota lida (NF-e, NFC-e, CT-e, NFS-e), guardada no estado; o evento não conta;
//   • salvarDocumentos: o XML completo que veio da SEFAZ e ainda não está em nenhuma pasta é gravado na pasta de baixados
//     (<primeira pasta>/Baixados da SEFAZ/AAAA-MM/), e o hash dele não é mandado de novo pela pasta;
//   • furos: os números que faltam nas notas EMITIDAS pela empresa (por CNPJ, modelo e série), lidos das chaves da pasta —
//     a SEFAZ não devolve as notas de saída, então a nota que o ERP não salvou na pasta só aparece assim;
//   • descobrir: procura neste computador as pastas com XML da empresa (pelo CNPJ-base), para o instalador não perguntar.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

export const PASTA_BAIXADOS = 'Baixados da SEFAZ';
const MODELOS = { 55: 'NF-e', 65: 'NFC-e', 57: 'CT-e', 67: 'CT-e OS' };
const semPontos = (s) => String(s ?? '').toUpperCase().replace(/[^0-9A-Z]/g, ''); // o CNPJ e a chave podem ter letras
const igualOuDentro = (filha, mae) => {
  const a = path.resolve(filha).toLowerCase(), b = path.resolve(mae).toLowerCase();
  return a === b || a.startsWith(b.endsWith(path.sep) ? b : b + path.sep);
};

/**
 * As pastas do config.json, absolutas: "pastas" (lista ou texto) e o "pasta" antigo (até a 2.4). Sem repetir; a subpasta de
 * outra pasta da lista sai (as subpastas já entram). → [{ caminho, existe }].
 */
export function pastasDoConfig(cfg = {}, base = process.cwd()) {
  const brutas = [].concat(cfg.pastas ?? [], cfg.pasta ?? []).map((p) => String(p ?? '').trim()).filter(Boolean);
  const abs = [];
  for (const p of brutas) { const c = path.resolve(base, p); if (!abs.some((x) => x.toLowerCase() === c.toLowerCase())) abs.push(c); }
  const fora = abs.filter((c) => !abs.some((o) => o !== c && igualOuDentro(c, o)));
  return fora.map((caminho) => { let existe = false; try { existe = fs.statSync(caminho).isDirectory(); } catch { /* não existe */ } return { caminho, existe }; });
}

/** A chave do arquivo no estado: uma pasta só guarda o caminho relativo (como até a 2.4); várias, "<n>|relativo". */
export const chaveDoArquivo = (indicePasta, total, rel) => (total > 1 ? `${indicePasta + 1}|${rel}` : rel);

/**
 * A nota do XML: { chave, tipo: 'nfe'|'cte'|'nfse', modelo, cnpjEmitente, serie, numero, aamm } ou null (evento, resumo,
 * outro XML). A chave de 44 posições traz o CNPJ do emitente, o modelo, a série e o número; a da NFS-e tem 50 e, desde o
 * leiaute 1.02, pode ter letras.
 */
export function notaDoXml(texto) {
  const t = String(texto ?? '').slice(0, 200000);
  if (/<\s*(?:\w+:)?(?:resNFe|resEvento|procEventoNFe|procEventoCTe|eventoCTe|evento)\b/.test(t.slice(0, 600)) && !/<\s*(?:\w+:)?inf(?:NFe|Cte)\b/.test(t)) return null;
  let m = /<\s*(?:\w+:)?inf(NFe|Cte)\b[^>]*\bId\s*=\s*["'](?:NFe|CTe)(\d{6}[0-9A-Z]{12}\d{26})["']/.exec(t);
  if (m) return daChave(m[2], m[1] === 'NFe' ? 'nfe' : 'cte');
  m = /<\s*(?:\w+:)?infNFSe\b[^>]*\bId\s*=\s*["']NFS([0-9A-Z]{50})["']/.exec(t);
  if (m) return { chave: m[1], tipo: 'nfse', modelo: null, cnpjEmitente: null, serie: null, numero: null, aamm: null };
  return null;
}
/** Os campos da chave de 44 dígitos (NT: cUF 2, AAMM 4, CNPJ 14, mod 2, série 3, nNF 9, tpEmis 1, cNF 8, DV 1). */
export function daChave(chave, tipo = null) {
  const c = semPontos(chave);
  if (!/^\d{6}[0-9A-Z]{12}\d{26}$/.test(c)) return null;
  const modelo = Number(c.slice(20, 22));
  return { chave: c, tipo: tipo || (modelo === 57 || modelo === 67 ? 'cte' : 'nfe'), modelo, cnpjEmitente: c.slice(6, 20), serie: Number(c.slice(22, 25)), numero: Number(c.slice(25, 34)), aamm: c.slice(2, 6) };
}

/**
 * Os números que faltam nas notas emitidas pela empresa (CNPJ-base), por CNPJ, modelo e série, entre o menor e o maior
 * número que estão na pasta. Os 12 meses mais recentes das chaves (o ERP costuma guardar anos; furo antigo é história).
 * → [{ cnpj, modelo, nome, serie, de, ate, faltam: [números] (até 20), total }], do maior furo para o menor.
 */
export function furos(chaves, cnpjEmpresa, { meses = 12, maxPorSerie = 20 } = {}) {
  const base = semPontos(cnpjEmpresa).slice(0, 8);
  if (base.length !== 8) return [];
  const notas = [...chaves].map((c) => daChave(c)).filter((n) => n && n.cnpjEmitente.startsWith(base) && MODELOS[n.modelo]);
  if (!notas.length) return [];
  const ultimo = notas.reduce((m, n) => (n.aamm > m ? n.aamm : m), '0000');
  const limite = mesesAntes(ultimo, meses - 1);
  const grupos = new Map();
  for (const n of notas) {
    if (n.aamm < limite || n.numero <= 0) continue;
    const k = `${n.cnpjEmitente}|${n.modelo}|${n.serie}`;
    if (!grupos.has(k)) grupos.set(k, new Set());
    grupos.get(k).add(n.numero);
  }
  const out = [];
  for (const [k, nums] of grupos) {
    const [cnpj, modelo, serie] = k.split('|');
    const l = [...nums].sort((a, b) => a - b);
    const faltam = [];
    let total = 0;
    for (let i = 1; i < l.length; i++) {
      const buraco = l[i] - l[i - 1] - 1;
      if (buraco <= 0) continue;
      total += buraco;
      for (let n = l[i - 1] + 1; n < l[i] && faltam.length < maxPorSerie; n++) faltam.push(n);
    }
    if (total) out.push({ cnpj, modelo: Number(modelo), nome: MODELOS[modelo], serie: Number(serie), de: l[0], ate: l[l.length - 1], faltam, total });
  }
  return out.sort((a, b) => b.total - a.total);
}
function mesesAntes(aamm, n) {
  let a = Number(aamm.slice(0, 2)), m = Number(aamm.slice(2, 4)) - n;
  while (m < 1) { m += 12; a -= 1; }
  return `${String(Math.max(0, a)).padStart(2, '0')}${String(m).padStart(2, '0')}`;
}
/** Uma linha para o log: "NF-e série 1: faltam 3 número(s) entre 100 e 140 (101, 102, 120)". */
export function textoFuros(lista) {
  return lista.map((f) => `${f.nome} série ${f.serie}${f.cnpj ? ` (CNPJ ${f.cnpj})` : ''}: faltam ${f.total} número(s) entre ${f.de} e ${f.ate} (${f.faltam.join(', ')}${f.total > f.faltam.length ? '…' : ''})`).join('; ');
}

// ───────────────────────── o que veio da SEFAZ vai para a pasta ─────────────────────────
/** Um nome de arquivo seguro: "<chave>-<tipo>.xml". */
function nomeDoDocumento(d, nota) {
  const tipo = String(d.schema || '').replace(/_v[\d.]+\.xsd$/i, '').replace(/\.xsd$/i, '').replace(/[^\w-]+/g, '') || (nota?.tipo ?? 'documento');
  const id = nota?.chave || semPontos(d.chave) || `nsu-${Number(d.nsu) || 0}`;
  return `${id}-${tipo}.xml`;
}
/** O mês da nota para a subpasta: o dhEmi/dEmi do XML, senão o AAMM da chave, senão o mês de hoje. */
function mesDoDocumento(texto, nota, agora = new Date()) {
  const m = /<(?:\w+:)?(?:dhEmi|dEmi|dhEvento)>(\d{4})-(\d{2})/.exec(String(texto).slice(0, 100000));
  if (m) return `${m[1]}-${m[2]}`;
  if (nota?.aamm) return `20${nota.aamm.slice(0, 2)}-${nota.aamm.slice(2, 4)}`;
  return `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}`;
}
export const sha256 = (texto) => crypto.createHash('sha256').update(Buffer.from(String(texto), 'utf8')).digest('hex');

/**
 * Grava na pasta de baixados os documentos que vieram da SEFAZ e ainda não estão nas pastas: só o XML completo (o resumo
 * resNFe/resEvento não é o documento) e só a nota cuja chave não está no índice. O evento (cancelamento, carta de
 * correção) vai sempre, uma vez (pelo nome). → { salvos: [{ arquivo, hash, chave }], jaNaPasta }.
 */
export function salvarDocumentos(destino, documentos, chavesNaPasta = new Set(), { agora = new Date() } = {}) {
  const r = { salvos: [], jaNaPasta: 0 };
  if (!destino) return r;
  for (const d of documentos || []) {
    const xml = String(d?.xml ?? '');
    if (!xml || /^res/i.test(String(d.schema || '')) || /<\s*(?:\w+:)?res(?:NFe|Evento)\b/.test(xml.slice(0, 600))) continue;
    const nota = notaDoXml(xml);
    if (nota && chavesNaPasta.has(nota.chave)) { r.jaNaPasta++; continue; }
    const dir = path.join(destino, mesDoDocumento(xml, nota, agora));
    const arquivo = path.join(dir, nomeDoDocumento(d, nota));
    if (fs.existsSync(arquivo)) { r.jaNaPasta++; continue; }
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(arquivo, xml, 'utf8');
    if (nota) chavesNaPasta.add(nota.chave);
    r.salvos.push({ arquivo, hash: sha256(xml), chave: nota?.chave ?? null });
  }
  return r;
}

// ───────────────────────── descobrir as pastas da empresa neste computador ─────────────────────────
const PULAR = /^(windows|\$recycle\.bin|system volume information|programdata|recovery|perflogs|msocache|config\.msi|node_modules|\.git|appdata|temp|tmp|cache|caches|library|proc|sys|dev|snap|usr|bin|sbin|lib|lib64|etc|boot|run|var)$/i;

/** Onde procurar: a pasta do usuário e, no Windows, a raiz de cada disco (C:\, D:\…). */
export function raizesPadrao() {
  const r = [os.homedir()];
  if (process.platform === 'win32') for (const l of 'CDEFGHIJ') { const d = `${l}:\\`; try { if (fs.statSync(d).isDirectory()) r.push(d); } catch { /* sem o disco */ } }
  return r;
}

/**
 * Procura as pastas com XML de nota da empresa (o CNPJ-base em <CNPJ>), olhando até 12 XML por pasta e os primeiros 32 KB
 * de cada um, até a profundidade 7, com teto de pastas e de tempo. Junta as pastas irmãs no pai (Entradas e Saídas viram
 * a pasta de cima; 2026-01, 2026-02… viram a do ano), sem subir até a raiz do disco ou a pasta do usuário.
 * → [{ caminho, xml (quantos da empresa vistos), recente (ms) }].
 */
export async function descobrir(cnpjEmpresa, { raizes = raizesPadrao(), profundidade = 7, maxPastas = 40000, ms = 90000, ignorar = [] } = {}) {
  const base = semPontos(cnpjEmpresa).slice(0, 8);
  if (base.length !== 8) return [];
  const re = new RegExp(`<(?:\\w+:)?CNPJ>${base}\\d{6}</`);
  const fim = Date.now() + ms;
  const travas = raizes.map((r) => path.resolve(r));
  const achadas = new Map();
  let vistas = 0;
  async function andar(dir, nivel) {
    if (nivel > profundidade || vistas >= maxPastas || Date.now() > fim) return;
    if (ignorar.some((x) => igualOuDentro(dir, x))) return;
    vistas++;
    let itens;
    try { itens = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return; }
    let olhados = 0, daEmpresa = 0, recente = 0;
    for (const d of itens) {
      if (!d.isFile() || !/\.xml$/i.test(d.name) || olhados >= 12) continue;
      olhados++;
      const arq = path.join(dir, d.name);
      try {
        const fd = await fs.promises.open(arq, 'r');
        try {
          const { buffer, bytesRead } = await fd.read(Buffer.alloc(32768), 0, 32768, 0);
          if (re.test(buffer.subarray(0, bytesRead).toString('latin1'))) { daEmpresa++; recente = Math.max(recente, (await fd.stat()).mtimeMs); }
        } finally { await fd.close(); }
      } catch { /* sem acesso */ }
    }
    if (daEmpresa) achadas.set(dir, { caminho: dir, xml: daEmpresa, recente: Math.round(recente) });
    for (const d of itens) if (d.isDirectory() && !d.name.startsWith('.') && !d.name.startsWith('$') && !PULAR.test(d.name)) await andar(path.join(dir, d.name), nivel + 1);
  }
  for (const r of travas) await andar(r, 0);
  return juntar([...achadas.values()], travas);
}

/**
 * As pastas achadas que ainda não estão ligadas: tira a que é igual, está dentro ou contém uma das ligadas (o instalador,
 * na reinstalação, e a procura de uma vez por dia acrescentam só estas).
 */
export function pastasNovas(achadas, ligadas = []) {
  return achadas.map((a) => (typeof a === 'string' ? a : a.caminho))
    .filter((c) => c && !ligadas.some((p) => igualOuDentro(c, p) || igualOuDentro(p, c)));
}

/** Tira a subpasta de outra achada e sobe para o pai quando duas ou mais irmãs foram achadas (sem passar das raízes). */
export function juntar(achadas, travas = []) {
  let l = achadas.map((a) => ({ ...a }));
  const ehTrava = (c) => travas.some((t) => path.resolve(t).toLowerCase() === path.resolve(c).toLowerCase()) || path.dirname(c) === c || path.resolve(c).toLowerCase() === path.resolve(os.homedir()).toLowerCase();
  for (let mudou = true; mudou;) {
    mudou = false;
    l = l.filter((a) => !l.some((o) => o !== a && o.caminho !== a.caminho && igualOuDentro(a.caminho, o.caminho)));
    const porPai = new Map();
    for (const a of l) { const p = path.dirname(a.caminho); if (!porPai.has(p)) porPai.set(p, []); porPai.get(p).push(a); }
    for (const [pai, irmas] of porPai) {
      if (irmas.length < 2 || ehTrava(pai)) continue;
      l = l.filter((a) => !irmas.includes(a));
      l.push({ caminho: pai, xml: irmas.reduce((s, a) => s + a.xml, 0), recente: Math.max(...irmas.map((a) => a.recente)) });
      mudou = true;
    }
  }
  return l.sort((a, b) => b.recente - a.recente || b.xml - a.xml);
}

// ───────────────────────── o confronto das pastas com o Jarvis ─────────────────────────
/** O primeiro dia do mês, n meses atrás (o mês de hoje conta como 1): 'AAAA-MM-DD'. */
export function desdeMeses(meses = 3, agora = new Date()) {
  const d = new Date(Date.UTC(agora.getFullYear(), agora.getMonth() - Math.max(1, meses) + 1, 1));
  return d.toISOString().slice(0, 10);
}

/**
 * O confronto (Coletor 2.5.0): manda ao Jarvis as chaves das notas que estão nas pastas (as de 44 dígitos do período, pelo
 * AAMM da chave, e as da NFS-e) e grava na pasta de baixados o XML que o Jarvis tem e elas não (veio da SEFAZ, do ADN, de
 * um arquivo ou da API). Pede de novo enquanto faltar (no máximo `voltas` vezes). dep: { enviar(corpo) → { status, corpo },
 * log }. → { gravados, faltam, soResumo, parou, hashes: [hash dos gravados] }.
 */
export async function confrontar({ chavesNaPasta, destino, meses = 3, voltas = 5, agora = new Date() }, dep) {
  const desde = desdeMeses(meses, agora);
  const aamm = desde.slice(2, 4) + desde.slice(5, 7);
  const r = { gravados: 0, faltam: 0, soResumo: 0, parou: null, hashes: [] };
  for (let i = 0; i < voltas; i++) {
    const chaves = [...chavesNaPasta].filter((c) => c.length === 50 || (c.length === 44 && c.slice(2, 6) >= aamm));
    let res;
    try { res = await dep.enviar({ acao: 'pasta_confronto', chaves, desde }); } catch (e) { r.parou = `Sem rede com o Jarvis: ${e?.message || e}`; break; }
    if (res.status !== 200) { r.parou = res.corpo?.error || `O Jarvis respondeu ${res.status}`; break; }
    const c = res.corpo?.confronto || {};
    r.soResumo = Number(c.so_resumo) || 0;
    const lista = Array.isArray(c.xml) ? c.xml : [];
    r.faltam = Math.max(0, (Number(c.faltam) || 0) - lista.length);
    if (!lista.length) break;
    const s = salvarDocumentos(destino, lista.map((x) => ({ xml: x.xml, chave: x.chave, schema: '' })), chavesNaPasta, { agora });
    for (const x of lista) chavesNaPasta.add(String(x.chave)); // mesmo o que não foi gravado (já existia o arquivo) não volta
    r.gravados += s.salvos.length;
    r.hashes.push(...s.salvos.map((x) => x.hash));
    if (!r.faltam) break;
  }
  return r;
}

/**
 * O resumo para a tela do Jarvis (Coletor 2.5.1, ação pasta_resumo): as pastas, quantas notas há nelas, os furos e o
 * último confronto. Sem o XML e sem as chaves. pastas: [{ caminho, existe }]; confronto: { em, gravados, faltam,
 * so_resumo, erro } ou null.
 */
export function montarResumo({ pastas = [], chaves = new Set(), furos: lista = [], confronto = null, atualizacao = null } = {}) {
  return {
    pastas: pastas.slice(0, 20).map((p) => ({ caminho: String(p.caminho), existe: p.existe !== false })),
    notas: chaves.size ?? 0,
    furos: lista.slice(0, 30).map((f) => ({ nome: f.nome, serie: f.serie, cnpj: f.cnpj, de: f.de, ate: f.ate, total: f.total, faltam: f.faltam.slice(0, 20) })),
    confronto: confronto ? { em: confronto.em || null, gravados: confronto.gravados || 0, faltam: confronto.faltam || 0, so_resumo: confronto.so_resumo || 0, erro: confronto.erro || null } : null,
    // 2.6.0: a última atualização automática (de, para, quando) e o último erro dela (lib/atualizar.mjs › resumoDaAtualizacao)
    atualizacao: atualizacao || null,
  };
}
