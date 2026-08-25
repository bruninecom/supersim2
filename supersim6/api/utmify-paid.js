'use strict';
/*
 * POST /api/utmify-paid
 * Chamado pelo checkout no instante em que o pagamento confirma (_pixFirePurchase).
 * Envia ao UTMify o mesmo pedido com status "paid" (upsert pelo orderId = txid da AllowPay).
 *
 * O token do UTMify fica SÓ aqui no servidor. O navegador só manda os dados que já possui
 * (nome/cpf/email/telefone/UTMs + o txnId opaco). Nenhum dado novo é exposto.
 *
 * Body: { txnId, upKey, nome, cpf, email, phone, utms }
 */
var ap = require('./_lib/allowpay');
var utmify = require('./_lib/utmify');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false });
  }

  var b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  b = b || {};

  var product = ap.PRODUCTS[String(b.upKey || '').trim()];
  var dec = ap.decodeTxnId(b.txnId);
  if (!product || !dec) {
    return res.status(400).json({ ok: false, error: 'dados invalidos' });
  }

  // Confirma na AllowPay que o pagamento existe MESMO antes de reportar venda ao UTMify.
  // Sem isto, qualquer um poderia POSTar um txnId aqui e injetar faturamento falso no painel.
  // O checkout só chega neste ponto depois do /api/status devolver paid, entao a consulta
  // concorda com o fluxo legitimo. Em erro transitorio o front ainda retenta 3x.
  try {
    var chk = await ap.paymentStatus(dec.route, dec.txid);
    var chkStatus = (chk.data && chk.data.status) || 'unknown';
    if (chkStatus !== 'approved') {
      console.error('[utmify-paid] recusado: AllowPay diz', chkStatus, 'para', dec.txid);
      return res.status(409).json({ ok: false, error: 'pagamento nao aprovado' });
    }
  } catch (e) {
    console.error('[utmify-paid] erro ao consultar AllowPay', e && e.message);
    return res.status(502).json({ ok: false, error: 'falha ao verificar pagamento' });
  }
  // reconstrói os mesmos dados do pedido (preço vem do servidor)
  var name = String(b.nome || '').trim() || 'Cliente SuperSim';
  var email = String(b.email || '').trim();
  if (!email || email.indexOf('@') === -1) email = 'cliente@supersim-pay.com';
  var phone = ap.normalizeCellphone(b.phone);
  var cpf = ap.onlyDigits(b.cpf);
  if (!ap.isValidCPF(cpf)) cpf = ap.generateCPF();

  try {
    var order = utmify.buildOrder({
      orderId: dec.txid,                       // MESMO id do waiting_payment → upsert
      status: 'paid',
      createdAtMs: dec.createdAt || Date.now(),
      approvedAtMs: Date.now(),
      product: { id: String(b.upKey).trim(), name: product.name, priceCents: Math.round(product.price * 100) },
      customer: { name: name, email: email, phone: phone, document: cpf },
      utms: b.utms,
      ip: (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || null,
    });
    var r = await utmify.sendOrder(order);
    if (r.httpStatus < 200 || r.httpStatus >= 300) {
      console.error('[utmify-paid] falhou', r.httpStatus, JSON.stringify(r.data));
      return res.status(502).json({ ok: false });
    }
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[utmify-paid] erro', err && err.message);
    return res.status(500).json({ ok: false });
  }
};
