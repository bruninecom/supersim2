'use strict';
/*
 * POST /api/recuperar-pix
 * Gera um novo PIX para um pedido que estava pendente/expirado.
 * Request : { txnId }   — id do pedido original em ss_orders
 * Response: { success, qrcode, txnId, amount, createdAt }
 *
 * Busca dados do cliente na VoguePay, cria novo PIX com mesmo valor/produto.
 */
var gw         = require('./_lib/voguepay');
var db         = require('./_lib/dash-db');
var dashTrack  = require('./_lib/dash-track');

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  var b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  b = b || {};

  var txnId = String(b.txnId || '').trim();
  if (!txnId) return res.status(400).json({ success: false, error: 'txnId obrigatório.' });

  if (!db.enabled()) return res.status(503).json({ success: false, error: 'Banco não configurado.' });

  try {
    // 1. Busca pedido original no Supabase
    var rows = await db.select('ss_orders',
      'id=eq.' + encodeURIComponent(txnId) + '&select=id,up_key,amount,status,test');
    var order = rows && rows[0];
    if (!order) return res.status(404).json({ success: false, error: 'Pedido não encontrado.' });

    // Não recuperar pedidos já pagos ou de teste
    if (order.status === 'paid')   return res.status(409).json({ success: false, error: 'Pedido já foi pago.' });
    if (order.test)                return res.status(400).json({ success: false, error: 'Pedido de teste.' });

    // 2. Busca dados do cliente na VoguePay
    var r = await gw.getTransaction(txnId);
    var raw      = r.raw || {};
    var customer = raw.customer || {};
    var email    = customer.email || (Array.isArray(customer.emails) && customer.emails[0] && customer.emails[0].email) || 'cliente@email.com';
    var phone    = customer.phone || '11999999999';
    var name     = customer.name  || 'Cliente';

    // 3. Produto e valor — usa o que está no Supabase (fonte segura)
    var upKey   = String(order.up_key || 'seguro');
    var product = gw.PRODUCTS[upKey] || { price: Number(order.amount) || 28.63, name: 'Recarga Virtual' };
    var amountReais = product.price;
    var amountCents = Math.round(amountReais * 100);

    // 4. Cria novo PIX
    var out = await gw.createPix({
      amountCents: amountCents,
      description: product.name,
      upKey: upKey,
      customer: { name: name, email: email, phone: phone, document: gw.generateCPF() },
    });

    var d = out.data || {};
    var pixCode = d.pix && d.pix.pix_qrcode_text;
    if ((out.httpStatus !== 200 && out.httpStatus !== 201) || !d.payment_code || !pixCode) {
      console.error('[api/recuperar-pix] VoguePay falhou', out.httpStatus, JSON.stringify(d));
      return res.status(502).json({ success: false, error: 'Falha ao gerar novo PIX.' });
    }

    var createdAtMs = Date.now();

    // 5. Registra novo pedido no Supabase (origem: recovery)
    await dashTrack.safe(dashTrack.recordPixCreated(req, {
      id: d.payment_code, upKey: upKey, product: product.name, amount: amountReais,
      name: name, email: email, utms: { utm_source: 'recovery', utm_medium: 'pix', utm_campaign: 'pendentes' },
    }), 2000, 'recovery pix criado');

    return res.status(200).json({
      success: true,
      qrcode: pixCode,
      txnId: d.payment_code,
      amount: amountReais,
      createdAt: createdAtMs,
      originalTxnId: txnId,
    });

  } catch (e) {
    console.error('[api/recuperar-pix] erro', e && e.message);
    return res.status(500).json({ success: false, error: 'Erro interno ao recuperar PIX.' });
  }
};
