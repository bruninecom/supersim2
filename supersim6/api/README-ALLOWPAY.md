# Integração AllowPay (PIX) — SuperSim funil

Integra a API PIX da AllowPay ao checkout **sem alterar o front**. O `js/checkout-shared.js`
já chama `POST /api/pix` e faz polling em `GET /api/status?id=` — estas funções implementam
exatamente esse contrato.

## Arquivos

| Arquivo | Papel |
|---|---|
| `api/_lib/allowpay.js` | Lib server-side: chave, tabela de preços, validação de CPF, chamadas à AllowPay, codificação do `txnId` (carrega `route`+`txid`). |
| `api/pix.js` | `POST /api/pix` → cria a cobrança e devolve `{ success, qrcode, txnId, amount }`. |
| `api/status.js` | `GET /api/status?id=` → decodifica `route`+`txid` e consulta o status → `{ paid, status }`. |
| `api/webhook-allowpay.js` | `POST /api/webhook-allowpay` → recebe a confirmação, valida HMAC-SHA256. Opcional. |
| `api/_lib/utmify.js` | Lib do UTMify (Orders API): monta e envia o pedido. Token só no servidor. |
| `api/utmify-paid.js` | `POST /api/utmify-paid` → marca a venda como `paid` no UTMify (disparado pelo checkout na confirmação). |

## Rastreamento UTMify (server-side)

Além do **pixel** UTMify (já no front), a venda PIX é registrada na **Orders API** do UTMify:

- **`waiting_payment`** → enviado no `/api/pix` (tem cliente + produto + UTMs).
- **`paid`** → enviado no `/api/utmify-paid`, disparado pelo checkout (`_pixFirePurchase`) no
  instante da confirmação. Usa o **mesmo `orderId`** (o `txid` da AllowPay) → o UTMify faz upsert.
- **Por que o front dispara o `paid`?** O UTMify exige o payload COMPLETO em toda chamada (cliente +
  UTMs). Sem banco de dados, quem tem esses dados na confirmação é o navegador (localStorage). O
  token do UTMify continua **só no servidor** — o navegador só reenvia os dados que já são dele.
- `createdAt` real viaja dentro do `txnId` (base64 de `{route, txid, createdAt}`), então o `paid`
  mantém a data de criação correta sem storage.

Env: `UTMIFY_API_TOKEN` (obrigatório) · `UTMIFY_TEST=1` p/ enviar como teste (deixe vazio em produção).

## Como funciona (decisões-chave)

- **A `api_key` fica SÓ no servidor** (env `ALLOWPAY_API_KEY`). Nunca vai pro navegador.
- **Preço vem do servidor** (`PRODUCTS` em `_lib/allowpay.js`, espelho do `PIX_PRODUCTS`). O cliente
  manda só o `upKey`; o valor nunca é confiado ao cliente.
- **Sem `route` fixo** no create-pix → a AllowPay escolhe a adquirente (preferida + fallback).
- **`route` guardado junto do `txid`**: como o site é estático (sem banco), o `txnId` devolvido ao
  front é `base64url({route, txid})`. O `/api/status` decodifica e chama a AllowPay com os dois.
- **CPF/telefone**: sanitizados; se inválidos/vazios, geramos um CPF válido / telefone padrão pra
  não tomar rejeição (a AllowPay rejeita CPF com dígito inválido).
- **Confirmação**: o front confirma via **polling** do `/api/status` (a cada 3s). O **webhook** é
  reconciliação/opcional — ative com `ALLOWPAY_WEBHOOK_SECRET` (só é enviado em HTTPS público).

## Deploy na Vercel

1. Coloque a pasta `api/` na **raiz do deploy** (a mesma raiz que serve `1.html`, `up1/`, etc.).
2. Em **Settings → Environment Variables**, defina:
   - `ALLOWPAY_API_KEY` = sua chave
   - `ALLOWPAY_WEBHOOK_SECRET` = (opcional) um segredo forte
3. Deploy. A Vercel detecta `api/*.js` como funções automaticamente (Node 18+, `fetch` global).
4. (Recomendado) remova o fallback hardcoded da chave em `api/_lib/allowpay.js` depois de setar a env.

## Teste local (sem Vercel)

`npx serve` é estático e NÃO roda `/api`. Use o dev-server incluído na raiz do projeto:

```bash
node dev-server.js   # http://localhost:4321  (serve o site + executa /api/*)
```
