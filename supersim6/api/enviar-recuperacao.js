'use strict';
/*
 * POST /api/enviar-recuperacao
 * Envia email de recuperação de Pix para um pedido pendente.
 * Requer autenticação de painel.
 *
 * Request : { txnId }
 *           Opcional: { email, nome, valor } — sobreescreve o que vem da VoguePay
 * Response: { success, emailId?, to? }
 */
var auth    = require('./_lib/dash-auth');
var db      = require('./_lib/dash-db');
var gw      = require('./_lib/voguepay');
var resend  = require('./_lib/resend');
var tmpl    = require('./_lib/email-recuperacao');

function origin(req) {
  var proto = (req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  var host  = req.headers['x-forwarded-host'] || req.headers.host || 'supersim6-nine.vercel.app';
  return proto + '://' + host;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  if (!auth.currentUser(req)) {
    return res.status(401).json({ success: false, error: 'Não autorizado.' });
  }

  if (!resend.enabled()) {
    return res.status(503).json({ success: false, error: 'Serviço de email não configurado. Adicione RESEND_API_KEY nas variáveis de ambiente da Vercel.' });
  }

  if (!db.enabled()) {
    return res.status(503).json({ success: false, error: 'Banco não configurado.' });
  }

  var b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  b = b || {};

  var txnId = String(b.txnId || '').trim();
  if (!txnId) return res.status(400).json({ success: false, error: 'txnId obrigatório.' });

  try {
    // 1. Verifica pedido no Supabase
    var rows = await db.select('ss_orders',
      'id=eq.' + encodeURIComponent(txnId) + '&select=id,up_key,amount,status,test,first_name');
    var order = rows && rows[0];
    if (!order) return res.status(404).json({ success: false, error: 'Pedido não encontrado.' });
    if (order.status === 'paid')   return res.status(409).json({ success: false, error: 'Pedido já foi pago.' });
    if (order.test)                return res.status(400).json({ success: false, error: 'Pedido de teste.' });

    // 2. Dados do cliente — usa override do body ou busca na VoguePay
    var email = String(b.email || '').trim();
    var nome  = String(b.nome  || order.first_name || '').trim();
    var valor = Number(b.valor || order.amount) || 0;

    if (!email) {
      var r = await gw.getTransaction(txnId);
      var customer = (r.raw && r.raw.customer) || {};
      email = customer.email || (Array.isArray(customer.emails) && customer.emails[0] && customer.emails[0].email) || '';
      if (!nome) nome = customer.name || '';
    }

    if (!email || !email.includes('@')) {
      return res.status(422).json({ success: false, error: 'Email do cliente não encontrado na VoguePay para este pedido.' });
    }

    // 3. Gera link de recuperação
    var link = origin(req) + '/recuperar?id=' + encodeURIComponent(txnId);

    // 4. Monta e envia o email
    var html = tmpl.buildHtml({ nome: nome, valor: valor, link: link });
    var result = await resend.send({
      to: email,
      subject: '⏳ Seu pagamento Pix ainda está pendente — conclua agora',
      html: html,
    });

    if (result.httpStatus !== 200 && result.httpStatus !== 201) {
      console.error('[enviar-recuperacao] Resend falhou', result.httpStatus, result.error);
      return res.status(502).json({ success: false, error: 'Falha ao enviar email: ' + (result.error || result.httpStatus) });
    }

    // 5. Marca no Supabase que email foi enviado (best-effort, campo extra)
    try {
      await db.upsert('ss_orders', { id: txnId, recovery_email_sent_at: new Date().toISOString() }, 'id');
    } catch (e) { /* coluna pode não existir ainda — ignora */ }

    return res.status(200).json({ success: true, emailId: result.id, to: email });

  } catch (e) {
    console.error('[enviar-recuperacao] erro', e && e.message);
    return res.status(500).json({ success: false, error: 'Erro interno: ' + (e.message || '') });
  }
};
