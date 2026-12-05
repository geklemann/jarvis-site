// © 2026 GK Soluções Empresariais LTDA (CNPJ 60.180.675/0001-91) · Todos os direitos reservados. Veja LICENSE e AUTORIA.md.
// Jarvis ERP Simples — o cliente da API REST em JavaScript (ESM, sem dependências: Node 18+, Deno e Bun).
// GERADO por node ops/api/sdk.mjs a partir da especificação OpenAPI (web/simples/motor/api.js). Não edite à mão.
// API 1.0.0. Use de servidor para servidor: a chave e o client_secret dão acesso aos dados da empresa.
//
//   import { JarvisErp } from './jarvis_erp.mjs';
//   const erp = new JarvisErp({ base: 'https://SEU-PROJETO.supabase.co/functions/v1/api-erp', chave: process.env.JARVIS_CHAVE });
//   // ou o OAuth 2.0: new JarvisErp({ base, clientId: 'jvo_…', clientSecret: process.env.JARVIS_SEGREDO })
//   for await (const c of erp.paginar('listarClientes', { ativo: true })) console.log(c.nome);
//   await erp.criarPedidos({ numero_externo: 'LV-1001', itens: [/* … */] }); // a Idempotency-Key vai sozinha

export const VERSAO_API = "1.0.0";
const SDK = 'jarvis-erp-js/' + VERSAO_API;
const REPETE = new Set([429, 500, 502, 503, 504]);
const LISTAS = new Set(["listarClientes","listarProdutos","listarEstoque","listarReservas","listarPedidos","listarTitulos","listarNotas","listarOrdensProducao","listarEntregas"]);
const base64 = (s) => (typeof btoa === 'function' ? btoa(s) : Buffer.from(s, 'utf8').toString('base64'));
/** Uma Idempotency-Key nova (8 a 100 caracteres: letras, números, -, _, : e .). */
export function novaChaveIdempotencia() {
  const c = globalThis.crypto;
  return 'sdk-' + (c && typeof c.randomUUID === 'function' ? c.randomUUID() : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12));
}

/** O erro da API (RFC 7807; no endpoint do token, RFC 6749 §5.2): status, tipo (o final do type), problema e requestId. */
export class ErroJarvis extends Error {
  constructor(status, problema, requestId, retryAfter) {
    const p = problema && typeof problema === 'object' ? problema : {};
    const detalhe = p.detail || p.error_description || '';
    super((p.title || p.error || 'HTTP ' + status) + (detalhe ? ': ' + detalhe : ''));
    this.name = 'ErroJarvis';
    this.status = status;
    this.tipo = p.type ? String(p.type).split('/').pop() : p.error || null;
    this.problema = p;
    this.requestId = requestId || null;
    this.retryAfter = retryAfter || null;
  }
}

async function lerProblema(r) {
  const t = await r.text().catch(() => '');
  try { return JSON.parse(t); } catch { return { title: 'HTTP ' + r.status, detail: t.slice(0, 300) }; }
}

export class JarvisErp {
  /**
   * @param {{ base: string, chave?: string, clientId?: string, clientSecret?: string, escopos?: string[], fetch?: Function,
   *   tentativas?: number, esperaMaxMs?: number, dormir?: (ms: number) => Promise<void>, agora?: () => number }} o
   */
  constructor(o) {
    const c = o || {};
    if (!/^https?:\/\//.test(String(c.base || ''))) throw new Error('Informe a base da API (ex.: https://SEU-PROJETO.supabase.co/functions/v1/api-erp).');
    if (!c.chave && !(c.clientId && c.clientSecret)) throw new Error('Informe a chave (jva_…) ou o clientId e o clientSecret do OAuth 2.0.');
    this.base = String(c.base).replace(/\/+$/, '');
    this._chave = c.chave || null;
    this._oauth = c.chave ? null : { id: c.clientId, segredo: c.clientSecret };
    this._escopos = c.escopos && c.escopos.length ? [...c.escopos] : null;
    this._fetch = c.fetch || globalThis.fetch.bind(globalThis);
    this.tentativas = Math.max(1, Number(c.tentativas) || 4);
    this.esperaMaxMs = Number(c.esperaMaxMs) || 30000;
    this._dormir = c.dormir || ((ms) => new Promise((ok) => setTimeout(ok, ms)));
    this._agora = c.agora || Date.now;
    this._token = null;
    this._pedindo = null;
  }

  /** Quanto esperar antes da nova tentativa: o Retry-After (segundos) ou 0,5 s, 1 s, 2 s… até esperaMaxMs. */
  _espera(tentativa, retryAfter) {
    const s = retryAfter == null || String(retryAfter).trim() === '' ? NaN : Number(retryAfter);
    const ms = Number.isFinite(s) && s >= 0 ? s * 1000 : 500 * Math.pow(2, tentativa - 1);
    return Math.min(ms, this.esperaMaxMs);
  }
  _p(nome, valor) {
    if (valor === undefined || valor === null || valor === '') throw new Error('Informe ' + nome + '.');
    return encodeURIComponent(String(valor));
  }
  /** O cabeçalho Authorization: a chave ou o token do OAuth (pedido uma vez e renovado 60 s antes de vencer). */
  async _autorizacao() {
    if (this._chave) return 'Bearer ' + this._chave;
    if (!this._token || this._agora() >= this._token.renovarEm) {
      if (!this._pedindo) {
        this._pedindo = this.oauthToken().then((t) => {
          this._token = { valor: t.access_token, renovarEm: this._agora() + Math.max(0, (Number(t.expires_in) || 0) - 60) * 1000 };
        }).finally(() => { this._pedindo = null; });
      }
      await this._pedindo;
    }
    return 'Bearer ' + this._token.valor;
  }
  async _chamar(metodo, caminho, o) {
    const opcoes = o.opcoes || {};
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(o.query || {})) if (v !== undefined && v !== null && v !== '') qs.append(k, String(v));
    const url = this.base + caminho + (qs.toString() ? '?' + qs.toString() : '');
    const cab = Object.assign({ Accept: o.texto ? 'application/xml, application/problem+json' : 'application/json, application/problem+json', 'X-Jarvis-Sdk': SDK }, opcoes.cabecalhos || {});
    let corpo;
    if (o.corpo !== undefined) { cab['Content-Type'] = 'application/json'; corpo = JSON.stringify(o.corpo); }
    if (o.idempotente) cab['Idempotency-Key'] = opcoes.idempotencyKey || novaChaveIdempotencia();
    return this._enviar(metodo, url, cab, corpo, { idempotente: metodo === 'GET' || !!o.idempotente, texto: !!o.texto, opcoes });
  }
  async _enviar(metodo, url, cab, corpo, o) {
    let renovou = false;
    for (let tentativa = 1; ; tentativa++) {
      if (!o.semToken) cab.Authorization = await this._autorizacao();
      let r;
      try {
        r = await this._fetch(url, { method: metodo, headers: cab, body: corpo, signal: o.opcoes.sinal });
      } catch (e) {
        if (!o.idempotente || tentativa >= this.tentativas || (o.opcoes.sinal && o.opcoes.sinal.aborted)) throw e;
        await this._dormir(this._espera(tentativa, null));
        continue;
      }
      if (r.ok) return o.texto ? r.text() : r.status === 204 ? null : r.json();
      const problema = await lerProblema(r);
      const tipo = problema.type ? String(problema.type).split('/').pop() : problema.error || null;
      const retryAfter = r.headers.get('Retry-After');
      // o token venceu ou foi trocado: pede outro uma vez e repete
      if (r.status === 401 && this._oauth && !o.semToken && !renovou && (tipo === 'token-expirado' || tipo === 'token-invalido')) {
        renovou = true; this._token = null; tentativa--;
        continue;
      }
      const repete = REPETE.has(r.status) || (r.status === 409 && tipo === 'idempotencia-em-andamento');
      if (repete && o.idempotente && tentativa < this.tentativas) {
        await this._dormir(this._espera(tentativa, retryAfter));
        continue;
      }
      throw new ErroJarvis(r.status, problema, r.headers.get('X-Request-Id'), retryAfter);
    }
  }
  /** Todos os registros de uma lista, página a página (segue o proximo_cursor). Ex.: paginar('listarPedidos', { situacao: 'faturado' }). */
  async *paginar(metodo, filtros, opcoes) {
    if (!LISTAS.has(metodo)) throw new Error('paginar só serve para as listas: ' + [...LISTAS].join(', ') + '.');
    let cursor = filtros && filtros.cursor;
    do {
      const pagina = await this[metodo](Object.assign({}, filtros || {}, cursor ? { cursor } : {}), opcoes);
      for (const item of pagina.dados) yield item;
      cursor = pagina.proximo_cursor;
    } while (cursor);
  }

  /** A chave e a empresa — GET /v1. */
  async conta(opcoes) {
    return this._chamar("GET", "/v1", { opcoes: opcoes });
  }
  /** Pedir um token OAuth 2.0 (client credentials) — POST /v1/oauth/token. O cliente já pede e renova o token sozinho; chame só para conferir as credenciais. */
  async oauthToken(opcoes) {
    if (!this._oauth) throw new Error('Informe clientId e clientSecret para pedir o token.');
    const form = new URLSearchParams({ grant_type: 'client_credentials' });
    if (this._escopos) form.set('scope', this._escopos.join(' '));
    const cab = { Authorization: 'Basic ' + base64(this._oauth.id + ':' + this._oauth.segredo), 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json', 'X-Jarvis-Sdk': SDK };
    return this._enviar('POST', this.base + "/v1/oauth/token", cab, form.toString(), { idempotente: true, semToken: true, opcoes: opcoes || {} });
  }
  /** Listar clientes — GET /v1/clientes (escopo clientes:ler). Filtros: limite, cursor, alterado_desde, documento, ativo. */
  async listarClientes(filtros, opcoes) {
    return this._chamar("GET", "/v1/clientes", { query: filtros, opcoes: opcoes });
  }
  /** Cadastrar um cliente — POST /v1/clientes (escopo clientes:gravar). Grava com a Idempotency-Key (gerada se não vier em opcoes.idempotencyKey; a mesma nas novas tentativas). */
  async criarClientes(corpo, opcoes) {
    return this._chamar("POST", "/v1/clientes", { corpo: corpo, idempotente: true, opcoes: opcoes });
  }
  /** Ler cliente — GET /v1/clientes/{id} (escopo clientes:ler). */
  async lerClientes(id, opcoes) {
    return this._chamar("GET", "/v1/clientes/" + this._p("id", id), { opcoes: opcoes });
  }
  /** Alterar um cliente — PATCH /v1/clientes/{id} (escopo clientes:gravar). Grava com a Idempotency-Key (gerada se não vier em opcoes.idempotencyKey; a mesma nas novas tentativas). */
  async alterarClientes(id, corpo, opcoes) {
    return this._chamar("PATCH", "/v1/clientes/" + this._p("id", id), { corpo: corpo, idempotente: true, opcoes: opcoes });
  }
  /** Listar produtos — GET /v1/produtos (escopo produtos:ler). Filtros: limite, cursor, alterado_desde, codigo, tipo, ativo. */
  async listarProdutos(filtros, opcoes) {
    return this._chamar("GET", "/v1/produtos", { query: filtros, opcoes: opcoes });
  }
  /** Ler produto — GET /v1/produtos/{id} (escopo produtos:ler). */
  async lerProdutos(id, opcoes) {
    return this._chamar("GET", "/v1/produtos/" + this._p("id", id), { opcoes: opcoes });
  }
  /** Listar estoque — GET /v1/estoque (escopo estoque:ler). Filtros: limite, cursor, alterado_desde, codigo, abaixo_minimo. */
  async listarEstoque(filtros, opcoes) {
    return this._chamar("GET", "/v1/estoque", { query: filtros, opcoes: opcoes });
  }
  /** Ler saldo de estoque — GET /v1/estoque/{produto_id} (escopo estoque:ler). */
  async lerEstoque(produto_id, opcoes) {
    return this._chamar("GET", "/v1/estoque/" + this._p("produto_id", produto_id), { opcoes: opcoes });
  }
  /** Listar reservas de estoque — GET /v1/reservas (escopo estoque:ler). Filtros: limite, cursor, alterado_desde, situacao, produto_id, pedido_id. */
  async listarReservas(filtros, opcoes) {
    return this._chamar("GET", "/v1/reservas", { query: filtros, opcoes: opcoes });
  }
  /** Reservar estoque — POST /v1/reservas (escopo estoque:reservar). Grava com a Idempotency-Key (gerada se não vier em opcoes.idempotencyKey; a mesma nas novas tentativas). */
  async criarReservas(corpo, opcoes) {
    return this._chamar("POST", "/v1/reservas", { corpo: corpo, idempotente: true, opcoes: opcoes });
  }
  /** Ler reserva de estoque — GET /v1/reservas/{id} (escopo estoque:ler). */
  async lerReservas(id, opcoes) {
    return this._chamar("GET", "/v1/reservas/" + this._p("id", id), { opcoes: opcoes });
  }
  /** Liberar a reserva — POST /v1/reservas/{id}/liberar (escopo estoque:reservar). Grava com a Idempotency-Key (gerada se não vier em opcoes.idempotencyKey; a mesma nas novas tentativas). */
  async liberarReservas(id, corpo, opcoes) {
    return this._chamar("POST", "/v1/reservas/" + this._p("id", id) + "/liberar", { corpo: corpo, idempotente: true, opcoes: opcoes });
  }
  /** Listar pedidos de venda — GET /v1/pedidos (escopo vendas:ler). Filtros: limite, cursor, alterado_desde, situacao, numero_externo, cliente_id. */
  async listarPedidos(filtros, opcoes) {
    return this._chamar("GET", "/v1/pedidos", { query: filtros, opcoes: opcoes });
  }
  /** Criar um pedido de venda — POST /v1/pedidos (escopo vendas:criar). Grava com a Idempotency-Key (gerada se não vier em opcoes.idempotencyKey; a mesma nas novas tentativas). */
  async criarPedidos(corpo, opcoes) {
    return this._chamar("POST", "/v1/pedidos", { corpo: corpo, idempotente: true, opcoes: opcoes });
  }
  /** Ler pedido de venda — GET /v1/pedidos/{id} (escopo vendas:ler). */
  async lerPedidos(id, opcoes) {
    return this._chamar("GET", "/v1/pedidos/" + this._p("id", id), { opcoes: opcoes });
  }
  /** Listar títulos a receber e a pagar — GET /v1/titulos (escopo financeiro:ler). Filtros: limite, cursor, alterado_desde, tipo, situacao, vencimento_de, vencimento_ate. */
  async listarTitulos(filtros, opcoes) {
    return this._chamar("GET", "/v1/titulos", { query: filtros, opcoes: opcoes });
  }
  /** Ler título — GET /v1/titulos/{id} (escopo financeiro:ler). */
  async lerTitulos(id, opcoes) {
    return this._chamar("GET", "/v1/titulos/" + this._p("id", id), { opcoes: opcoes });
  }
  /** Baixar o título (receber ou pagar) — POST /v1/titulos/{id}/baixas (escopo financeiro:baixar). Grava com a Idempotency-Key (gerada se não vier em opcoes.idempotencyKey; a mesma nas novas tentativas). */
  async baixasTitulos(id, corpo, opcoes) {
    return this._chamar("POST", "/v1/titulos/" + this._p("id", id) + "/baixas", { corpo: corpo, idempotente: true, opcoes: opcoes });
  }
  /** Listar notas fiscais — GET /v1/notas (escopo notas:ler). Filtros: limite, cursor, alterado_desde, situacao, modelo. */
  async listarNotas(filtros, opcoes) {
    return this._chamar("GET", "/v1/notas", { query: filtros, opcoes: opcoes });
  }
  /** Ler nota fiscal — GET /v1/notas/{id} (escopo notas:ler). */
  async lerNotas(id, opcoes) {
    return this._chamar("GET", "/v1/notas/" + this._p("id", id), { opcoes: opcoes });
  }
  /** Baixar o XML autorizado — GET /v1/notas/{id}/xml (escopo notas:ler). Devolve o texto (XML). */
  async xmlNotas(id, opcoes) {
    return this._chamar("GET", "/v1/notas/" + this._p("id", id) + "/xml", { texto: true, opcoes: opcoes });
  }
  /** Listar ordens de produção — GET /v1/ordens-producao (escopo producao:ler). Filtros: limite, cursor, alterado_desde, situacao. */
  async listarOrdensProducao(filtros, opcoes) {
    return this._chamar("GET", "/v1/ordens-producao", { query: filtros, opcoes: opcoes });
  }
  /** Ler ordem de produção — GET /v1/ordens-producao/{id} (escopo producao:ler). */
  async lerOrdensProducao(id, opcoes) {
    return this._chamar("GET", "/v1/ordens-producao/" + this._p("id", id), { opcoes: opcoes });
  }
  /** Listar entregas — GET /v1/entregas (escopo logistica:ler). Filtros: limite, cursor, alterado_desde, situacao, pedido_id. */
  async listarEntregas(filtros, opcoes) {
    return this._chamar("GET", "/v1/entregas", { query: filtros, opcoes: opcoes });
  }
  /** Ler entrega — GET /v1/entregas/{id} (escopo logistica:ler). */
  async lerEntregas(id, opcoes) {
    return this._chamar("GET", "/v1/entregas/" + this._p("id", id), { opcoes: opcoes });
  }
  /** O rastreio da entrega — GET /v1/entregas/{id}/rastreio (escopo logistica:ler). */
  async rastreioEntregas(id, opcoes) {
    return this._chamar("GET", "/v1/entregas/" + this._p("id", id) + "/rastreio", { opcoes: opcoes });
  }
}
