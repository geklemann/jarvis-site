// © 2026 GK Soluções Empresariais LTDA (CNPJ 60.180.675/0001-91) · Todos os direitos reservados. Veja LICENSE e AUTORIA.md.
// Coletor Jarvis › o MODO CONTADOR (desde a 2.7.0, 16/12/2026): as notas de SAÍDA das empresas de Santa Catarina pelo serviço
// de download da SEF-SC, com o e-CPF do contador, que fica SÓ neste computador. O servidor do Jarvis não consegue (a SEF-SC
// pede o certificado no meio da conexão, por renegociação TLS, e deu "connection reset"); o Node daqui renegocia.
// O config.json do pacote baixado em Jarvis Reforma › Parâmetros › Certificado do contador traz "modo": "contador", o
// endereço da função reforma-sefsc e o token do Coletor do contador (jvs_…). A volta, de 5 em 5 minutos:
//   1. pede ao Jarvis as empresas de SC da conta cuja espera venceu (coletor_fila; o Jarvis as reserva por 20 minutos);
//   2. consulta a SEF-SC empresa a empresa (lib/sefaz_sc.mjs, a cópia do motor do servidor: o laço que nunca repete o mesmo
//      NSU), mandando cada lote ao Jarvis (coletor_notas), que confere com o motor do Jarvis Reforma e grava;
//   3. manda o resultado de cada empresa (coletor_registrar: o NSU e a espera que a SEF-SC pediu — 12 horas depois de
//      receber tudo; o Jarvis grava no mínimo a espera da regra, mesmo que o Coletor erre).
// Para numa volta depois de 3 respostas 8002 (o contador sem vínculo; a partir de 10/02/2027, 10 em uma hora bloqueiam) ou
// de 2 falhas de conexão seguidas. Nada do XML vai para o log; a senha do certificado nunca sai deste computador.
// A rede e o Jarvis entram por parâmetro (testes/coletor_contador.test.mjs, com a SEF-SC e o Jarvis de mentira).
import * as SC from './sefaz_sc.mjs';

export const TOKEN = /^jvs_[0-9a-f]{64}$/;
export const PADROES = Object.freeze({ intervaloMin: 5, lotesPorEmpresa: SC.LOTES_POR_EMPRESA, docsPorEnvio: 20, bytesPorEnvio: 4 * 1024 * 1024, limite8002: 3, conexaoSeguidas: 2, verAplic: 'Coletor Jarvis' });

/** Erro do Jarvis (não da SEF-SC): o lote não foi gravado, então o NSU não anda. */
export class ErroJarvis extends Error {
  constructor(mensagem, status = 0) { super(mensagem); this.status = status; }
}

/** O CPF (11 dígitos) do titular de um e-CPF, ou ''. */
export const cpfDoCertificado = (c) => { const d = String(c?.documento || '').replace(/\D/g, ''); return d.length === 11 ? d : ''; };

/** A falha de rede ou de TLS com a SEF-SC em português, com o que fazer. */
export function explicarFalhaSefsc(e) {
  const m = String(e?.message || e || '').slice(0, 250);
  const c = String(e?.code || '');
  if (/ECONNRESET|socket hang up/i.test(m + c)) return `A SEF-SC fechou a conexão (${m}). Confira se o certificado é o e-CPF A1 do contador, na validade, e se este computador tem a data e a hora certas.`;
  if (/ENOTFOUND|EAI_AGAIN/i.test(m + c)) return `Sem internet ou sem DNS neste computador (${m}).`;
  if (/ETIMEDOUT|sem resposta|timeout/i.test(m + c)) return `A SEF-SC não respondeu a tempo (${m}). Tente de novo mais tarde.`;
  if (/UNABLE_TO_GET_ISSUER|SELF_SIGNED|CERT_UNTRUSTED|unable to verify/i.test(m + c)) return `Este computador não reconheceu o certificado do servidor da SEF-SC (${m}). Atualize o Windows; se continuar, avise a equipe Jarvis.`;
  if (/handshake|alert|bad certificate|certificate required/i.test(m)) return `A SEF-SC não aceitou o certificado no TLS (${m}). Confira se é o e-CPF A1 do contador (ICP-Brasil), na validade.`;
  return m;
}

/** Parte os documentos em envios ao Jarvis (até `docs` por envio e `bytes` de XML). */
export function partir(docs, { docs: max = PADROES.docsPorEnvio, bytes = PADROES.bytesPorEnvio } = {}) {
  const partes = [];
  let atual = [], tam = 0;
  for (const d of docs) {
    const t = Buffer.byteLength(d.xml || '', 'utf8');
    if (atual.length && (atual.length >= max || tam + t > bytes)) { partes.push(atual); atual = []; tam = 0; }
    atual.push(d); tam += t;
  }
  if (atual.length) partes.push(atual);
  return partes;
}

/** A chamada à SEF-SC pela rede com o certificado (rede.post): responde o texto (o retDistNFeSC vem dentro). */
export function pedirPor(rede) {
  return async (envelope) => {
    const r = await rede.post(SC.ENDERECO, envelope, { 'Content-Type': SC.tipoConteudo() });
    if (!(r.status >= 200 && r.status < 300) && !/Envelope/i.test(r.texto || '')) {
      throw new Error(`A SEF-SC respondeu ${r.status}: ${String(r.texto || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200)}`);
    }
    return r.texto;
  };
}

/** Uma chamada ao Jarvis que precisa dar certo: senão ErroJarvis com a mensagem dele. */
async function jarvis(enviar, corpo) {
  let r;
  try { r = await enviar(corpo); } catch (e) { throw new ErroJarvis(`Sem conexão com o Jarvis: ${e?.message || e}`); }
  if (r.status !== 200) throw new ErroJarvis(`O Jarvis respondeu ${r.status}: ${r.corpo?.error || r.corpo?.message || 'erro'}`, r.status);
  return r.corpo || {};
}

/**
 * Uma empresa: o laço da SEF-SC (SC.buscarEmpresa), cada lote ao Jarvis, e o resultado registrado. Se o Jarvis recusar um
 * lote, o NSU registrado é o do último lote gravado (o resto vem de novo na próxima volta).
 * → { empresa_id, razao, situacao, cstat, texto, conferidas, canceladas, notas, eventos, lotes, ult_nsu }
 */
export async function buscarEmpresa(emp, { enviar, pedir }, op = {}) {
  const inicio = Number(emp.ult_nsu) || 0;
  let gravado = inicio, conferidas = 0, canceladas = 0;
  const receber = async (docs) => {
    const uteis = docs.filter((d) => d.tipo === 'nfe' || d.tipo === 'evento').map((d) => ({ chave: d.chave, tipo: d.tipo, xml: d.xml, evento: d.evento ?? null }));
    for (const parte of partir(uteis, op)) {
      const r = await jarvis(enviar, { acao: 'coletor_notas', empresa_id: emp.empresa_id, docs: parte });
      conferidas += Number(r.conferidas) || 0;
      canceladas += Number(r.canceladas) || 0;
    }
    gravado = Math.max(gravado, ...docs.map((d) => Number(d.nsu) || 0));
  };
  let r;
  try {
    r = await SC.buscarEmpresa({ cnpj: emp.cnpj, ultNSU: inicio, maxLotes: op.lotesPorEmpresa ?? PADROES.lotesPorEmpresa, verAplic: op.verAplic ?? PADROES.verAplic }, { pedir, receber });
  } catch (e) {
    const doJarvis = e instanceof ErroJarvis;
    r = { ultNSU: gravado, cStat: null, situacao: doJarvis ? 'falha' : 'conexao', esperaMs: SC.HORA, zerarNsu: false, lotes: 0, notas: 0, eventos: 0, texto: doJarvis ? e.message : explicarFalhaSefsc(e) };
  }
  const ret = { ult_nsu: r.zerarNsu ? 0 : Number(r.ultNSU) || 0, espera_ms: Number(r.esperaMs) || 0, zerar_nsu: !!r.zerarNsu, cstat: r.cStat ?? null, situacao: r.situacao, texto: String(r.texto || '').slice(0, 600), notas: conferidas, eventos: Number(r.eventos) || 0 };
  await jarvis(enviar, { acao: 'coletor_registrar', empresa_id: emp.empresa_id, ret });
  return { empresa_id: emp.empresa_id, razao: emp.razao || emp.cnpj, situacao: ret.situacao, cstat: ret.cstat, texto: ret.texto, conferidas, canceladas, notas: Number(r.notas) || 0, eventos: ret.eventos, lotes: Number(r.lotes) || 0, ult_nsu: ret.ult_nsu };
}

/**
 * Uma volta do modo contador. dep: { enviar(corpo) → { status, corpo }, certificado() → o certificado aberto (lib/certificado.mjs),
 * abrirRede(cert) → { post, fechar } (lib/sefaz.mjs › redeSefaz), log, agora }.
 * → { resumo, empresas: [...], parou: null | { acao: 'parar' | 'esperar', texto } }
 */
export async function umaVoltaContador(dep, op = {}) {
  const log = dep.log ?? (() => {});
  const agora = dep.agora ?? (() => new Date());
  const falha = async (texto) => { try { await dep.enviar({ acao: 'coletor_falha', texto: String(texto).slice(0, 600) }); } catch { /* sem rede: fica no log */ } return { resumo: `SEF-SC: ${texto}`, empresas: [], parou: { acao: 'esperar', texto } }; };
  let cert;
  try { cert = dep.certificado(); } catch (e) { return falha(`O certificado do contador não abriu: ${e?.message || e}`); }
  if (cert.validade && cert.validade.getTime() < agora().getTime()) return falha(`O certificado de ${cert.titular} venceu em ${cert.validade.toLocaleDateString('pt-BR')}: aponte o novo (Iniciar › Coletor Jarvis, ou reinstale o pacote).`);
  let fila;
  try { fila = await jarvis(dep.enviar, { acao: 'coletor_fila' }); } catch (e) {
    const parar = e.status === 401 || e.status === 403;
    return { resumo: `SEF-SC: ${e.message}`, empresas: [], parou: { acao: parar ? 'parar' : 'esperar', texto: e.message } };
  }
  const empresas = Array.isArray(fila.empresas) ? fila.empresas : [];
  if (!empresas.length) {
    const prox = fila.proxima_em ? ` A próxima empresa vence em ${new Date(fila.proxima_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}.` : '';
    return { resumo: `SEF-SC: nenhuma empresa para consultar agora (${Number(fila.total) || 0} empresa(s) de SC na conta; a SEF-SC pede 12 horas entre as consultas).${prox}`, empresas: [], parou: null };
  }
  const rede = dep.abrirRede(cert);
  const saida = [];
  let semVinculo = 0, conexao = 0, parou = null;
  try {
    const pedir = pedirPor(rede);
    for (const emp of empresas) {
      if (semVinculo >= (op.limite8002 ?? PADROES.limite8002)) { log(`SEF-SC: ${semVinculo} empresas sem o vínculo do contador nesta volta: as outras ficam para a próxima (a SEF-SC bloqueia quem insiste).`); break; }
      if (conexao >= (op.conexaoSeguidas ?? PADROES.conexaoSeguidas)) { log('SEF-SC: a conexão falhou seguidas vezes: as outras empresas ficam para a próxima volta.'); break; }
      let r;
      try { r = await buscarEmpresa(emp, { enviar: dep.enviar, pedir }, op); } catch (e) {
        // o registro no Jarvis falhou: para a volta (as empresas reservadas voltam em 20 minutos)
        parou = { acao: e.status === 401 || e.status === 403 ? 'parar' : 'esperar', texto: e.message };
        log(`SEF-SC: ${emp.razao || emp.cnpj}: ${e.message}`);
        break;
      }
      saida.push(r);
      semVinculo += r.situacao === 'sem_vinculo' ? 1 : 0;
      conexao = r.situacao === 'conexao' ? conexao + 1 : 0;
      log(`SEF-SC: ${r.razao}: ${r.conferidas} nota(s) de saída conferida(s)${r.canceladas ? `, ${r.canceladas} cancelada(s)` : ''}. ${r.texto}`);
    }
  } finally {
    try { rede.fechar?.(); } catch { /* já fechada */ }
  }
  const notas = saida.reduce((s, r) => s + r.conferidas, 0);
  return { resumo: `SEF-SC: ${saida.length} empresa(s) consultada(s), ${notas} nota(s) de saída conferida(s).`, empresas: saida, parou };
}

/** O certificado que vai para o Jarvis (coletor_estado): só o que a tela mostra; o Jarvis mascara o CPF antes de guardar. */
export const resumoCertificado = (c) => (c ? { titular: String(c.titular || '').slice(0, 200), documento: String(c.documento || ''), validade: c.validade instanceof Date ? c.validade.toISOString() : null } : null);
