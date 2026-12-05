# © 2026 GK Soluções Empresariais LTDA (CNPJ 60.180.675/0001-91) · Todos os direitos reservados. Veja LICENSE e AUTORIA.md.
"""Jarvis ERP Simples — o cliente da API REST em Python (3.8+, só a biblioteca padrão).

GERADO por node ops/api/sdk.mjs a partir da especificação OpenAPI (web/simples/motor/api.js). Não edite à mão.
API 1.0.0. Use de servidor para servidor: a chave e o client_secret dão acesso aos dados da empresa.

    from jarvis_erp import JarvisErp
    erp = JarvisErp("https://SEU-PROJETO.supabase.co/functions/v1/api-erp", chave=os.environ["JARVIS_CHAVE"])
    # ou o OAuth 2.0: JarvisErp(base, client_id="jvo_…", client_secret=os.environ["JARVIS_SEGREDO"])
    for c in erp.paginar("listar_clientes", {"ativo": True}):
        print(c["nome"])
    erp.criar_pedidos({"numero_externo": "LV-1001", "itens": [...]})  # a Idempotency-Key vai sozinha
"""
import base64
import json
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

__all__ = ["JarvisErp", "ErroJarvis", "nova_chave_idempotencia", "VERSAO_API"]

VERSAO_API = "1.0.0"
SDK = "jarvis-erp-py/" + VERSAO_API
_REPETE = {429, 500, 502, 503, 504}
_LISTAS = ("listar_clientes", "listar_produtos", "listar_estoque", "listar_reservas", "listar_pedidos", "listar_titulos", "listar_notas", "listar_ordens_producao", "listar_entregas",)


def nova_chave_idempotencia():
    """Uma Idempotency-Key nova (8 a 100 caracteres: letras, números, -, _, : e .)."""
    return "sdk-" + str(uuid.uuid4())


class ErroJarvis(Exception):
    """O erro da API (RFC 7807; no endpoint do token, RFC 6749 §5.2)."""

    def __init__(self, status, problema, request_id=None, retry_after=None):
        p = problema if isinstance(problema, dict) else {}
        detalhe = p.get("detail") or p.get("error_description") or ""
        super().__init__((p.get("title") or p.get("error") or "HTTP %s" % status) + (": " + detalhe if detalhe else ""))
        self.status = status
        self.tipo = str(p["type"]).rsplit("/", 1)[-1] if p.get("type") else p.get("error")
        self.problema = p
        self.request_id = request_id
        self.retry_after = retry_after


def _transporte_urllib(metodo, url, cabecalhos, corpo, tempo_limite):
    req = urllib.request.Request(url, data=corpo, headers=cabecalhos, method=metodo)
    try:
        with urllib.request.urlopen(req, timeout=tempo_limite) as r:
            return r.status, dict(r.headers.items()), r.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers.items()) if e.headers else {}, e.read()


def _cab(cabecalhos, nome):
    for k, v in (cabecalhos or {}).items():
        if k.lower() == nome.lower():
            return v
    return None


def _valor(v):
    if isinstance(v, bool):
        return "true" if v else "false"
    return str(v)


class JarvisErp:
    """O cliente: a chave (jva_…) ou o OAuth 2.0 client credentials (client_id jvo_… e client_secret jvs_…)."""

    def __init__(self, base, chave=None, client_id=None, client_secret=None, escopos=None, tentativas=4,
                 espera_max=30.0, tempo_limite=60.0, transporte=None, dormir=time.sleep, agora=time.time):
        if not str(base or "").startswith(("http://", "https://")):
            raise ValueError("Informe a base da API (ex.: https://SEU-PROJETO.supabase.co/functions/v1/api-erp).")
        if not chave and not (client_id and client_secret):
            raise ValueError("Informe a chave (jva_…) ou o client_id e o client_secret do OAuth 2.0.")
        self.base = str(base).rstrip("/")
        self._chave = chave
        self._oauth = None if chave else (client_id, client_secret)
        self._escopos = list(escopos) if escopos else None
        self.tentativas = max(1, int(tentativas or 4))
        self.espera_max = float(espera_max)
        self.tempo_limite = tempo_limite
        self._transporte = transporte or _transporte_urllib
        self._dormir = dormir
        self._agora = agora
        self._token = None

    def _espera(self, tentativa, retry_after):
        try:
            s = float(retry_after)
            if s < 0:
                raise ValueError
        except (TypeError, ValueError):
            s = 0.5 * (2 ** (tentativa - 1))
        return min(s, self.espera_max)

    def _p(self, nome, valor):
        if valor is None or valor == "":
            raise ValueError("Informe " + nome + ".")
        return urllib.parse.quote(str(valor), safe="")

    def _autorizacao(self):
        if self._chave:
            return "Bearer " + self._chave
        if not self._token or self._agora() >= self._token[1]:
            t = self.oauth_token()
            self._token = (t["access_token"], self._agora() + max(0, int(t.get("expires_in") or 0) - 60))
        return "Bearer " + self._token[0]

    def _chamar(self, metodo, caminho, query=None, corpo=None, idempotente=False, idempotency_key=None, texto=False, cabecalhos=None):
        url = self.base + caminho
        q = [(k, _valor(v)) for k, v in (query or {}).items() if v is not None and v != ""]
        if q:
            url += "?" + urllib.parse.urlencode(q)
        cab = {"Accept": "application/xml, application/problem+json" if texto else "application/json, application/problem+json", "X-Jarvis-Sdk": SDK}
        cab.update(cabecalhos or {})
        dados = None
        if corpo is not None:
            cab["Content-Type"] = "application/json"
            dados = json.dumps(corpo, ensure_ascii=False).encode("utf-8")
        if idempotente:
            cab["Idempotency-Key"] = idempotency_key or nova_chave_idempotencia()
        return self._enviar(metodo, url, cab, dados, idempotente=(metodo == "GET" or idempotente), texto=texto)

    def _enviar(self, metodo, url, cab, dados, idempotente=False, texto=False, sem_token=False):
        renovou = False
        tentativa = 1
        while True:
            if not sem_token:
                cab["Authorization"] = self._autorizacao()
            try:
                status, cabs, bruto = self._transporte(metodo, url, dict(cab), dados, self.tempo_limite)
            except (urllib.error.URLError, OSError):
                if not idempotente or tentativa >= self.tentativas:
                    raise
                self._dormir(self._espera(tentativa, None))
                tentativa += 1
                continue
            if 200 <= status < 300:
                if texto:
                    return bruto.decode("utf-8")
                return json.loads(bruto.decode("utf-8")) if bruto else None
            try:
                problema = json.loads(bruto.decode("utf-8"))
            except ValueError:
                problema = {"title": "HTTP %s" % status, "detail": bruto[:300].decode("utf-8", "replace")}
            tipo = str(problema.get("type")).rsplit("/", 1)[-1] if problema.get("type") else problema.get("error")
            retry_after = _cab(cabs, "Retry-After")
            if status == 401 and self._oauth and not sem_token and not renovou and tipo in ("token-expirado", "token-invalido"):
                renovou = True
                self._token = None
                continue
            repete = status in _REPETE or (status == 409 and tipo == "idempotencia-em-andamento")
            if repete and idempotente and tentativa < self.tentativas:
                self._dormir(self._espera(tentativa, retry_after))
                tentativa += 1
                continue
            raise ErroJarvis(status, problema, _cab(cabs, "X-Request-Id"), retry_after)

    def paginar(self, metodo, filtros=None, cabecalhos=None):
        """Todos os registros de uma lista, página a página (segue o proximo_cursor). Ex.: paginar("listar_pedidos", {"situacao": "faturado"})."""
        if metodo not in _LISTAS:
            raise ValueError("paginar só serve para as listas: " + ", ".join(_LISTAS) + ".")
        f = dict(filtros or {})
        while True:
            pagina = getattr(self, metodo)(f, cabecalhos=cabecalhos)
            for item in pagina["dados"]:
                yield item
            if not pagina.get("proximo_cursor"):
                return
            f["cursor"] = pagina["proximo_cursor"]

    def conta(self, cabecalhos=None):
        """A chave e a empresa — GET /v1."""
        return self._chamar("GET", "/v1", cabecalhos=cabecalhos)

    def oauth_token(self, cabecalhos=None):
        """Pedir um token OAuth 2.0 (client credentials) — POST /v1/oauth/token. O cliente já pede e renova o token sozinho; chame só para conferir as credenciais."""
        if not self._oauth:
            raise ValueError("Informe client_id e client_secret para pedir o token.")
        form = {"grant_type": "client_credentials"}
        if self._escopos:
            form["scope"] = " ".join(self._escopos)
        basico = base64.b64encode((self._oauth[0] + ":" + self._oauth[1]).encode("utf-8")).decode("ascii")
        cab = {"Authorization": "Basic " + basico, "Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json", "X-Jarvis-Sdk": SDK}
        cab.update(cabecalhos or {})
        return self._enviar("POST", self.base + "/v1/oauth/token", cab, urllib.parse.urlencode(form).encode("ascii"), idempotente=True, sem_token=True)

    def listar_clientes(self, filtros=None, cabecalhos=None):
        """Listar clientes — GET /v1/clientes (escopo clientes:ler). Filtros: limite, cursor, alterado_desde, documento, ativo."""
        return self._chamar("GET", "/v1/clientes", query=filtros, cabecalhos=cabecalhos)

    def criar_clientes(self, corpo, idempotency_key=None, cabecalhos=None):
        """Cadastrar um cliente — POST /v1/clientes (escopo clientes:gravar). Grava com a Idempotency-Key (gerada se não vier; a mesma nas novas tentativas)."""
        return self._chamar("POST", "/v1/clientes", corpo=corpo, idempotente=True, idempotency_key=idempotency_key, cabecalhos=cabecalhos)

    def ler_clientes(self, id, cabecalhos=None):
        """Ler cliente — GET /v1/clientes/{id} (escopo clientes:ler)."""
        return self._chamar("GET", "/v1/clientes/" + self._p("id", id), cabecalhos=cabecalhos)

    def alterar_clientes(self, id, corpo, idempotency_key=None, cabecalhos=None):
        """Alterar um cliente — PATCH /v1/clientes/{id} (escopo clientes:gravar). Grava com a Idempotency-Key (gerada se não vier; a mesma nas novas tentativas)."""
        return self._chamar("PATCH", "/v1/clientes/" + self._p("id", id), corpo=corpo, idempotente=True, idempotency_key=idempotency_key, cabecalhos=cabecalhos)

    def listar_produtos(self, filtros=None, cabecalhos=None):
        """Listar produtos — GET /v1/produtos (escopo produtos:ler). Filtros: limite, cursor, alterado_desde, codigo, tipo, ativo."""
        return self._chamar("GET", "/v1/produtos", query=filtros, cabecalhos=cabecalhos)

    def ler_produtos(self, id, cabecalhos=None):
        """Ler produto — GET /v1/produtos/{id} (escopo produtos:ler)."""
        return self._chamar("GET", "/v1/produtos/" + self._p("id", id), cabecalhos=cabecalhos)

    def listar_estoque(self, filtros=None, cabecalhos=None):
        """Listar estoque — GET /v1/estoque (escopo estoque:ler). Filtros: limite, cursor, alterado_desde, codigo, abaixo_minimo."""
        return self._chamar("GET", "/v1/estoque", query=filtros, cabecalhos=cabecalhos)

    def ler_estoque(self, produto_id, cabecalhos=None):
        """Ler saldo de estoque — GET /v1/estoque/{produto_id} (escopo estoque:ler)."""
        return self._chamar("GET", "/v1/estoque/" + self._p("produto_id", produto_id), cabecalhos=cabecalhos)

    def listar_reservas(self, filtros=None, cabecalhos=None):
        """Listar reservas de estoque — GET /v1/reservas (escopo estoque:ler). Filtros: limite, cursor, alterado_desde, situacao, produto_id, pedido_id."""
        return self._chamar("GET", "/v1/reservas", query=filtros, cabecalhos=cabecalhos)

    def criar_reservas(self, corpo, idempotency_key=None, cabecalhos=None):
        """Reservar estoque — POST /v1/reservas (escopo estoque:reservar). Grava com a Idempotency-Key (gerada se não vier; a mesma nas novas tentativas)."""
        return self._chamar("POST", "/v1/reservas", corpo=corpo, idempotente=True, idempotency_key=idempotency_key, cabecalhos=cabecalhos)

    def ler_reservas(self, id, cabecalhos=None):
        """Ler reserva de estoque — GET /v1/reservas/{id} (escopo estoque:ler)."""
        return self._chamar("GET", "/v1/reservas/" + self._p("id", id), cabecalhos=cabecalhos)

    def liberar_reservas(self, id, corpo, idempotency_key=None, cabecalhos=None):
        """Liberar a reserva — POST /v1/reservas/{id}/liberar (escopo estoque:reservar). Grava com a Idempotency-Key (gerada se não vier; a mesma nas novas tentativas)."""
        return self._chamar("POST", "/v1/reservas/" + self._p("id", id) + "/liberar", corpo=corpo, idempotente=True, idempotency_key=idempotency_key, cabecalhos=cabecalhos)

    def listar_pedidos(self, filtros=None, cabecalhos=None):
        """Listar pedidos de venda — GET /v1/pedidos (escopo vendas:ler). Filtros: limite, cursor, alterado_desde, situacao, numero_externo, cliente_id."""
        return self._chamar("GET", "/v1/pedidos", query=filtros, cabecalhos=cabecalhos)

    def criar_pedidos(self, corpo, idempotency_key=None, cabecalhos=None):
        """Criar um pedido de venda — POST /v1/pedidos (escopo vendas:criar). Grava com a Idempotency-Key (gerada se não vier; a mesma nas novas tentativas)."""
        return self._chamar("POST", "/v1/pedidos", corpo=corpo, idempotente=True, idempotency_key=idempotency_key, cabecalhos=cabecalhos)

    def ler_pedidos(self, id, cabecalhos=None):
        """Ler pedido de venda — GET /v1/pedidos/{id} (escopo vendas:ler)."""
        return self._chamar("GET", "/v1/pedidos/" + self._p("id", id), cabecalhos=cabecalhos)

    def listar_titulos(self, filtros=None, cabecalhos=None):
        """Listar títulos a receber e a pagar — GET /v1/titulos (escopo financeiro:ler). Filtros: limite, cursor, alterado_desde, tipo, situacao, vencimento_de, vencimento_ate."""
        return self._chamar("GET", "/v1/titulos", query=filtros, cabecalhos=cabecalhos)

    def ler_titulos(self, id, cabecalhos=None):
        """Ler título — GET /v1/titulos/{id} (escopo financeiro:ler)."""
        return self._chamar("GET", "/v1/titulos/" + self._p("id", id), cabecalhos=cabecalhos)

    def baixas_titulos(self, id, corpo, idempotency_key=None, cabecalhos=None):
        """Baixar o título (receber ou pagar) — POST /v1/titulos/{id}/baixas (escopo financeiro:baixar). Grava com a Idempotency-Key (gerada se não vier; a mesma nas novas tentativas)."""
        return self._chamar("POST", "/v1/titulos/" + self._p("id", id) + "/baixas", corpo=corpo, idempotente=True, idempotency_key=idempotency_key, cabecalhos=cabecalhos)

    def listar_notas(self, filtros=None, cabecalhos=None):
        """Listar notas fiscais — GET /v1/notas (escopo notas:ler). Filtros: limite, cursor, alterado_desde, situacao, modelo."""
        return self._chamar("GET", "/v1/notas", query=filtros, cabecalhos=cabecalhos)

    def ler_notas(self, id, cabecalhos=None):
        """Ler nota fiscal — GET /v1/notas/{id} (escopo notas:ler)."""
        return self._chamar("GET", "/v1/notas/" + self._p("id", id), cabecalhos=cabecalhos)

    def xml_notas(self, id, cabecalhos=None):
        """Baixar o XML autorizado — GET /v1/notas/{id}/xml (escopo notas:ler). Devolve o texto (XML)."""
        return self._chamar("GET", "/v1/notas/" + self._p("id", id) + "/xml", texto=True, cabecalhos=cabecalhos)

    def listar_ordens_producao(self, filtros=None, cabecalhos=None):
        """Listar ordens de produção — GET /v1/ordens-producao (escopo producao:ler). Filtros: limite, cursor, alterado_desde, situacao."""
        return self._chamar("GET", "/v1/ordens-producao", query=filtros, cabecalhos=cabecalhos)

    def ler_ordens_producao(self, id, cabecalhos=None):
        """Ler ordem de produção — GET /v1/ordens-producao/{id} (escopo producao:ler)."""
        return self._chamar("GET", "/v1/ordens-producao/" + self._p("id", id), cabecalhos=cabecalhos)

    def listar_entregas(self, filtros=None, cabecalhos=None):
        """Listar entregas — GET /v1/entregas (escopo logistica:ler). Filtros: limite, cursor, alterado_desde, situacao, pedido_id."""
        return self._chamar("GET", "/v1/entregas", query=filtros, cabecalhos=cabecalhos)

    def ler_entregas(self, id, cabecalhos=None):
        """Ler entrega — GET /v1/entregas/{id} (escopo logistica:ler)."""
        return self._chamar("GET", "/v1/entregas/" + self._p("id", id), cabecalhos=cabecalhos)

    def rastreio_entregas(self, id, cabecalhos=None):
        """O rastreio da entrega — GET /v1/entregas/{id}/rastreio (escopo logistica:ler)."""
        return self._chamar("GET", "/v1/entregas/" + self._p("id", id) + "/rastreio", cabecalhos=cabecalhos)
